// Spaces S1 (T-0209, R-0026 §3): the one access rule knows a caller's role in the space that owns a page. Nothing creates a space yet, so the rows of `spaces` and
// `space_members` are put in by hand, and a page is moved into a space by setting its `owner` to the space's id. For each role (Viewer, Contributor, Admin) and a
// person who is not a member the same calls are made over HTTP and over MCP with a key, and through the app's routes with a session: the allowed ones answer, every
// other is the unknown-page answer, byte for byte what a stranger gets. Then the points of the threat model: archived and founder-taken-down pages, the viewer's
// answer, suspension by the space's creator, limits counted against the space, the refusal's words, "Shared with me", the better of a role and a grant, and a removed row.
import { readSession, setDisplayName, signIn, viewArtifact, viewPage } from "@spectral/core";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import worker from "../src/index";
import { artifactStore } from "../src/store";
import { call, env, headers, httpPublish, KEY, META, migrate } from "./helpers";

const APP = "https://app.speck.page";
const FOUNDER = "founder-test-key";
const PNG = btoa(String.fromCharCode(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...new Array(40).fill(7)));
const store = () => artifactStore(env);

beforeAll(migrate);
beforeEach(async () => {
  await env.DB.batch(
    ["space_members", "spaces", "page_grants", "comment_changes", "comments", "comment_threads", "state_changes", "state_slots", "page_pins", "images", "takedowns", "links", "versions", "artifacts", "sessions", "account_keys", "identities", "accounts"].map((t) =>
      env.DB.prepare(`DELETE FROM ${t}`),
    ),
  );
});

interface Person { accountId: string; key: string; token: string; csrf: string; name: string }
let next = 8100;
async function person(name: string): Promise<Person> {
  const subject = String(next++);
  const made = await (await call("/v1/accounts", { method: "POST", headers: headers(FOUNDER, { "Content-Type": "application/json" }), body: "{}" })).json<{ accountId: string; key: string }>();
  await env.DB.prepare("UPDATE accounts SET github_id = ?, github_login = ? WHERE id = ?").bind(Number(subject), `login-of-${name.toLowerCase()}`, made.accountId).run();
  const ctx = { principal: null, store: store(), now: new Date() };
  const signed = await signIn({ provider: "github", subject, name }, ctx);
  if (!signed.ok) throw new Error("sign-in");
  const read = await readSession({ token: signed.value.token }, ctx);
  if (!read.ok) throw new Error("session");
  const named = await setDisplayName({ token: signed.value.token, csrf: read.value.csrf, name }, { store: store(), now: new Date(), viewBase: new URL(env.VIEW_BASE), houseGithubId: undefined });
  if (!named.ok) throw new Error("name");
  return { accountId: made.accountId, key: made.key, token: signed.value.token, csrf: read.value.csrf, name };
}

const HTML = (text: string) => `<!doctype html>${META}<h1 id="head">A page</h1><p id="body">${text}</p>`;
async function publish(owner: Person, text = "first") {
  const response = await httpPublish({ title: "Plan", html: HTML(text) }, owner.key);
  expect(response.status).toBe(201);
  return (await response.json<{ artifactId: string }>()).artifactId;
}

type Role = "viewer" | "contributor" | "admin";
const newId = () => crypto.randomUUID();
async function makeSpace(createdBy: Person, publicPages = 1) {
  const id = newId();
  await env.DB.prepare("INSERT INTO spaces (id, name, created_by, created_at, public_pages) VALUES (?, 'Team', ?, ?, ?)").bind(id, createdBy.accountId, new Date().toISOString(), publicPages).run();
  return id;
}
const member = (spaceId: string, who: Person, role: string) =>
  env.DB.prepare("INSERT OR REPLACE INTO space_members (space_id, account_id, role, added_at) VALUES (?, ?, ?, ?)").bind(spaceId, who.accountId, role, new Date().toISOString()).run();
const unmember = (spaceId: string, who: Person) => env.DB.prepare("DELETE FROM space_members WHERE space_id = ? AND account_id = ?").bind(spaceId, who.accountId).run();
const moveInto = (artifactId: string, spaceId: string) => env.DB.prepare("UPDATE artifacts SET owner = ? WHERE id = ?").bind(spaceId, artifactId).run();
const grant = (id: string, to: Person, role: "view" | "edit", by: Person) =>
  env.DB.prepare("INSERT OR REPLACE INTO page_grants (artifact_id, grantee_kind, grantee_id, role, granted_by, created_at) VALUES (?, 'account', ?, ?, ?, ?)").bind(id, to.accountId, role, by.accountId, new Date().toISOString()).run();
const makePublic = (id: string) => env.DB.prepare("UPDATE artifacts SET visibility = NULL WHERE id = ?").bind(id).run();
const suspend = (who: Person, on: boolean) => env.DB.prepare("UPDATE accounts SET suspended_at = ? WHERE id = ?").bind(on ? new Date().toISOString() : null, who.accountId).run();

// --- who is calling, and how ---------------------------------------------------------------------------------------------------------------------------
interface Said { ok: boolean; body: any }
const viaHttp = async (key: string, method: string, path: string, body?: unknown): Promise<Said> => {
  const r = await call(path, { method, headers: headers(key, body === undefined ? {} : { "Content-Type": "application/json" }), ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  return { ok: r.status < 400, body: await r.json() };
};
async function viaMcp(key: string, name: string, args: unknown): Promise<Said> {
  const request = new Request("https://spectral-api.example.workers.dev/mcp", {
    method: "POST",
    headers: headers(key, { "Content-Type": "application/json", Accept: "application/json, text/event-stream" }),
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
  });
  const r = await worker.fetch(request as never, env);
  const text = await r.text();
  const result = JSON.parse(text.startsWith("{") ? text : /^data: ([^\r\n]*)/m.exec(text)![1]!).result;
  return { ok: result.isError === false, body: result.structuredContent };
}

let counter = 0;
/** Every call a caller can make on a page, over HTTP and MCP. `reader` is whose key reads the page's current version (a member who may). */
function calls(reader: Person, id: string, threadId: string) {
  const current = async () => (await viaHttp(reader.key, "GET", `/v1/artifacts/${id}`)).body.version as number;
  const http = (key: string, op: string): Promise<Said> => {
    const n = ++counter;
    switch (op) {
      case "get": return viaHttp(key, "GET", `/v1/artifacts/${id}`);
      case "read-shown": return current().then((v) => viaHttp(key, "GET", `/v1/artifacts/${id}/versions/${v}`));
      case "read-old": return viaHttp(key, "GET", `/v1/artifacts/${id}/versions/1`);
      case "preview": return viaHttp(key, "GET", `/v1/artifacts/${id}/preview`);
      case "list-comments": return viaHttp(key, "GET", `/v1/artifacts/${id}/comments?include=all`);
      case "read-state": return viaHttp(key, "POST", `/v1/artifacts/${id}/state/read`, {});
      case "add-comment": return current().then((v) => viaHttp(key, "POST", `/v1/artifacts/${id}/comments`, { version: v, text: `note ${n}` }));
      case "resolve": return viaHttp(key, "POST", `/v1/artifacts/${id}/comments/${threadId}/resolve`, {});
      case "set-state": return viaHttp(key, "POST", `/v1/artifacts/${id}/state`, { key: `k${n}`, baseSeq: 0, value: n });
      case "revise": return current().then((v) => viaHttp(key, "POST", `/v1/artifacts/${id}/versions`, { baseVersion: v, html: HTML(`edit ${n}`) }));
      case "image": return viaHttp(key, "POST", `/v1/artifacts/${id}/images`, { imageBase64: PNG });
      case "take-down": return viaHttp(key, "POST", `/v1/artifacts/${id}/take-down`, {});
      case "put-back": return viaHttp(key, "POST", `/v1/artifacts/${id}/put-back`, { takedownId: 1 });
    }
    throw new Error(op);
  };
  const mcp = (key: string, op: string): Promise<Said> => {
    const n = ++counter;
    switch (op) {
      case "get": return viaMcp(key, "get_artifact", { artifactId: id });
      case "read-shown": return current().then((v) => viaMcp(key, "read_artifact", { artifactId: id, version: v }));
      case "read-old": return viaMcp(key, "read_artifact", { artifactId: id, version: 1 });
      case "preview": return viaMcp(key, "preview_page", { artifactId: id });
      case "list-comments": return viaMcp(key, "list_comments", { artifactId: id, include: "all" });
      case "read-state": return viaMcp(key, "read_state", { artifactId: id });
      case "add-comment": return current().then((v) => viaMcp(key, "add_comment", { artifactId: id, version: v, text: `note ${n}` }));
      case "resolve": return viaMcp(key, "set_comment_resolved", { artifactId: id, threadId, resolved: true });
      case "set-state": return viaMcp(key, "set_state", { artifactId: id, key: `k${n}`, baseSeq: 0, value: n });
      case "revise": return current().then((v) => viaMcp(key, "revise_artifact", { artifactId: id, baseVersion: v, html: HTML(`edit ${n}`) }));
      case "image": return viaMcp(key, "add_image", { artifactId: id, imageBase64: PNG });
      case "take-down": return viaMcp(key, "take_down_artifact", { artifactId: id });
      case "put-back": return viaMcp(key, "put_back_artifact", { artifactId: id, takedownId: 1 });
    }
    throw new Error(op);
  };
  return { http, mcp };
}

/** R-0026 §3's table for the calls above: true where the role may do it. Take-down and put-back are the admin's, tried separately with a real number. */
const OPS = ["get", "read-shown", "read-old", "preview", "list-comments", "read-state", "add-comment", "resolve", "set-state", "revise", "image", "take-down", "put-back"];
const VIEWER: Record<string, boolean> = { get: true, "read-shown": true, "read-old": true, preview: true, "list-comments": true, "read-state": true, "add-comment": true, resolve: false, "set-state": false, revise: false, image: false, "take-down": false, "put-back": false };
const CONTRIBUTOR: Record<string, boolean> = { ...VIEWER, resolve: true, "set-state": true, revise: true, image: true };
const ADMIN_WRITES: Record<string, boolean> = { ...CONTRIBUTOR };
const NOBODY: Record<string, boolean> = Object.fromEntries(OPS.map((op) => [op, false]));
const NONE = "0194f1a2-0000-7000-8000-000000000000";

/**
 * A shared space with its creator and admin Ada, a contributor Cy, a viewer Vic and Nia, who is not a member; Pat wrote the page before it moved in and is a
 * member of nothing, and Sam is a stranger. The page has two versions, a thread, a slot and a picture, all written before it moved.
 */
async function setup(opts: { publicPage?: boolean; publicPages?: number } = {}) {
  const [ada, cy, vic, nia, pat, sam] = [await person("Ada"), await person("Cy"), await person("Vic"), await person("Nia"), await person("Pat"), await person("Sam")];
  const spaceId = await makeSpace(ada, opts.publicPages ?? 1);
  await member(spaceId, ada, "admin");
  await member(spaceId, cy, "contributor");
  await member(spaceId, vic, "viewer");
  const id = await publish(pat, "first");
  expect((await viaHttp(pat.key, "POST", `/v1/artifacts/${id}/versions`, { baseVersion: 1, html: HTML("second") })).ok).toBe(true);
  const thread = await viaHttp(pat.key, "POST", `/v1/artifacts/${id}/comments`, { version: 2, text: "Pat's note" });
  expect(thread.ok).toBe(true);
  expect((await viaHttp(pat.key, "POST", `/v1/artifacts/${id}/state`, { key: "a", baseSeq: 0, value: 1 })).ok).toBe(true);
  expect((await viaHttp(pat.key, "POST", `/v1/artifacts/${id}/images`, { imageBase64: PNG })).ok).toBe(true);
  await moveInto(id, spaceId);
  if (opts.publicPage) await makePublic(id);
  const threadId = thread.body.threadId as string;
  return { ada, cy, vic, nia, pat, sam, spaceId, id, threadId, ...calls(ada, id, threadId) };
}
type T = Awaited<ReturnType<typeof setup>>;

/** The answers of one caller to every op, over both transports, against the table; a refusal must be what a stranger gets, and what a page that does not exist gets. */
async function expectRole(t: T, who: Person, may: Record<string, boolean>, label: string, ops = OPS) {
  for (const [via, ask, strangerAsk] of [
    ["HTTP", (op: string) => t.http(who.key, op), (op: string) => t.http(t.sam.key, op)],
    ["MCP", (op: string) => t.mcp(who.key, op), (op: string) => t.mcp(t.sam.key, op)],
  ] as const) {
    for (const op of ops) {
      const answered = await ask(op);
      const where = `${label} ${via} ${op}: ${JSON.stringify(answered.body)}`;
      if (may[op]) {
        expect(answered.ok, where).toBe(true);
      } else {
        expect(answered.ok, where).toBe(false);
        expect(answered.body, where).toEqual((await strangerAsk(op)).body);
      }
    }
  }
}

describe("the role table of R-0026 §3, with a key over HTTP and over MCP", () => {
  for (const [shape, opts] of [["restricted", {}], ["public", { publicPage: true }]] as const) {
    it(`gives Viewer, Contributor, Admin and a non-member exactly their column on a ${shape} page`, async () => {
      const t = await setup(opts);
      await expectRole(t, t.vic, VIEWER, "viewer");
      await expectRole(t, t.cy, CONTRIBUTOR, "contributor");
      // An admin may do all of it; archiving and putting back are tried next, with the real number.
      await expectRole(t, t.ada, ADMIN_WRITES, "admin", OPS.filter((op) => op !== "take-down" && op !== "put-back"));
      // A non-member, and the page's own author who is in no space, have nothing: not even on a public page (public gives no role).
      await expectRole(t, t.nia, NOBODY, "non-member");
      await expectRole(t, t.pat, NOBODY, "author");
    });
  }

  it("lets an Admin archive and put the page back, and nobody else below Admin", async () => {
    const t = await setup();
    for (const [who, label] of [[t.vic, "viewer"], [t.cy, "contributor"], [t.nia, "non-member"]] as const) {
      expect((await t.http(who.key, "take-down")).ok, label).toBe(false);
      expect((await t.mcp(who.key, "take-down")).ok, `${label} mcp`).toBe(false);
    }
    expect((await viaHttp(t.ada.key, "GET", `/v1/artifacts/${t.id}`)).body.link.revokedAt).toBeNull();
    const down = await t.http(t.ada.key, "take-down");
    expect(down.ok, JSON.stringify(down.body)).toBe(true);
    for (const [who, label] of [[t.vic, "viewer"], [t.cy, "contributor"], [t.nia, "non-member"]] as const) {
      const put = await viaHttp(who.key, "POST", `/v1/artifacts/${t.id}/put-back`, { takedownId: down.body.takedownId });
      expect(put.ok, label).toBe(false);
      expect(put.body, label).toEqual({ error: { code: "not_found", message: "no such artifact" } });
      expect((await viaMcp(who.key, "put_back_artifact", { artifactId: t.id, takedownId: down.body.takedownId })).body, `${label} mcp`).toEqual(put.body);
    }
    expect((await viaHttp(t.ada.key, "POST", `/v1/artifacts/${t.id}/put-back`, { takedownId: down.body.takedownId })).ok).toBe(true);
    // And over MCP.
    const again = await viaMcp(t.ada.key, "take_down_artifact", { artifactId: t.id });
    expect(again.ok).toBe(true);
    expect((await viaMcp(t.ada.key, "put_back_artifact", { artifactId: t.id, takedownId: again.body.takedownId })).ok).toBe(true);
  });

  it("answers Viewers and Contributors as for an unknown page while the page is archived; an Admin and the founder key still reach it", async () => {
    const t = await setup();
    const down = await t.http(t.ada.key, "take-down");
    expect(down.ok).toBe(true);
    const reads = ["get", "list-comments", "read-state", "preview", "add-comment", "revise", "set-state", "read-shown", "read-old", "image", "resolve"];
    for (const who of [t.vic, t.cy, t.nia]) {
      for (const op of reads) {
        const got = await t.http(who.key, op);
        expect(got.ok, `${who.name} ${op}`).toBe(false);
        expect(got.body, `${who.name} ${op}`).toEqual((await t.http(t.sam.key, op)).body);
        expect((await t.mcp(who.key, op)).body, `${who.name} ${op} mcp`).toEqual(got.body);
      }
    }
    // The Admin still manages it: reads it, with the take-down record, and may put it back.
    const seen = await t.http(t.ada.key, "get");
    expect(seen.ok).toBe(true);
    expect(seen.body).toMatchObject({ role: "manage", takedown: { id: down.body.takedownId } });
    expect((await t.http(t.ada.key, "list-comments")).ok).toBe(true);
    expect((await viaHttp(FOUNDER, "GET", `/v1/artifacts/${t.id}`)).ok).toBe(true);
    expect((await viaHttp(t.ada.key, "POST", `/v1/artifacts/${t.id}/put-back`, { takedownId: down.body.takedownId })).ok).toBe(true);
    expect((await t.http(t.vic.key, "get")).ok).toBe(true);
  });

  it("does not let an Admin undo the founder's take-down; only the founder does, and nobody below Admin sees it", async () => {
    const t = await setup();
    const founderDown = await viaHttp(FOUNDER, "POST", `/v1/artifacts/${t.id}/take-down`, {});
    expect(founderDown.ok).toBe(true);
    for (const who of [t.vic, t.cy]) expect((await t.http(who.key, "get")).ok).toBe(false);
    const refused = await viaHttp(t.ada.key, "POST", `/v1/artifacts/${t.id}/put-back`, { takedownId: founderDown.body.takedownId });
    expect([refused.ok, refused.body.error?.code]).toEqual([false, "taken_down_by_founder"]);
    expect((await viaMcp(t.ada.key, "put_back_artifact", { artifactId: t.id, takedownId: founderDown.body.takedownId })).body.error?.code).toBe("taken_down_by_founder");
    expect((await t.http(t.vic.key, "get")).ok).toBe(false);
    expect((await viaHttp(FOUNDER, "POST", `/v1/artifacts/${t.id}/put-back`, { takedownId: founderDown.body.takedownId })).ok).toBe(true);
    expect((await t.http(t.vic.key, "get")).ok).toBe(true);
  });

  it("gives a Viewer no take-down record: the page's answer carries role view and takedown null", async () => {
    const t = await setup();
    const seen = (await t.http(t.vic.key, "get")).body;
    expect(seen).toMatchObject({ artifactId: t.id, role: "view", takedown: null });
    expect((await t.mcp(t.vic.key, "get")).body).toEqual(seen);
    expect((await t.http(t.cy.key, "get")).body.role).toBe("edit");
    expect((await t.http(t.ada.key, "get")).body.role).toBe("manage");
  });

  it("shows nobody an account id or a name of another person: no reader of the page, its comments or its state sees one", async () => {
    const t = await setup();
    expect((await t.http(t.ada.key, "add-comment")).ok).toBe(true);
    expect((await t.http(t.cy.key, "set-state")).ok).toBe(true);
    for (const who of [t.vic, t.cy]) {
      for (const op of ["get", "list-comments", "read-state", "read-old"]) {
        for (const said of [await t.http(who.key, op), await t.mcp(who.key, op)]) {
          const text = JSON.stringify(said.body);
          for (const other of [t.pat, t.nia, t.sam, ...(who === t.vic ? [t.ada, t.cy] : [t.ada, t.vic])]) expect(text, `${who.name} ${op}`).not.toContain(other.accountId);
          expect(text, `${who.name} ${op}`).not.toContain(t.spaceId);
        }
      }
    }
  });
});

describe("what a key gains by itself", () => {
  it("acts as its person: a Viewer's key is refused every write, and a key of a person in no space has nothing", async () => {
    const t = await setup();
    for (const op of ["revise", "set-state", "image", "resolve", "take-down", "put-back"]) {
      expect((await t.http(t.vic.key, op)).ok, op).toBe(false);
      expect((await t.mcp(t.vic.key, op)).ok, `${op} mcp`).toBe(false);
    }
    expect((await viaHttp(t.ada.key, "GET", `/v1/artifacts/${t.id}`)).body).toMatchObject({ version: 2, link: { revokedAt: null } });
    // A house key and the founder key have no role on a space's page either: the founder reads and takes down, as for any page, and changes nothing else.
    expect((await viaHttp(KEY, "GET", `/v1/artifacts/${t.id}`)).ok).toBe(false);
    expect((await viaHttp(FOUNDER, "POST", `/v1/artifacts/${t.id}/versions`, { baseVersion: 2, html: HTML("by founder") })).ok).toBe(false);
    expect((await viaHttp(FOUNDER, "POST", `/v1/artifacts/${t.id}/state/read`, {})).ok).toBe(false);
  });

  it("does not let membership of one space give anything in another, and reads a role for the page's own space only", async () => {
    const t = await setup();
    const other = await makeSpace(t.cy);
    await member(other, t.vic, "admin");
    await member(other, t.cy, "viewer");
    // Vic is an Admin of the other space and a Viewer here: here he only views. Cy is a Viewer there and a Contributor here: here he still edits.
    expect((await t.http(t.vic.key, "revise")).ok).toBe(false);
    expect((await t.http(t.vic.key, "take-down")).ok).toBe(false);
    expect((await t.http(t.cy.key, "revise")).ok).toBe(true);
    // A page of the other space: Nia, in neither, has nothing; Ada, an Admin here, has nothing there.
    const there = await publish(t.pat, "there");
    await moveInto(there, other);
    for (const who of [t.nia, t.ada]) expect((await viaHttp(who.key, "GET", `/v1/artifacts/${there}`)).body, who.name).toEqual({ error: { code: "not_found", message: "no such artifact" } });
    expect((await viaHttp(t.vic.key, "GET", `/v1/artifacts/${there}`)).body.role).toBe("manage");
    expect((await viaHttp(t.cy.key, "GET", `/v1/artifacts/${there}`)).body.role).toBe("view");
  });

  it("gives a role this code does not know, in a row, no access at all", async () => {
    const t = await setup();
    await member(t.spaceId, t.nia, "owner");
    await member(t.spaceId, t.sam, "Admin");
    for (const who of [t.nia, t.sam]) expect((await t.http(who.key, "get")).ok, who.name).toBe(false);
  });

  it("changes nothing for a personal page: its owner manages it, with no space row anywhere", async () => {
    const t = await setup();
    const mine = await publish(t.nia, "mine");
    expect((await viaHttp(t.nia.key, "GET", `/v1/artifacts/${mine}`)).body.role).toBe("manage");
    for (const who of [t.ada, t.cy, t.vic]) expect((await viaHttp(who.key, "GET", `/v1/artifacts/${mine}`)).ok, who.name).toBe(false);
  });
});

describe("what a session may do", () => {
  const get = (who: Person, path: string) => worker.fetch(new Request(`${APP}${path}`, { headers: { Cookie: `__Host-session=${who.token}` } }) as never, env);
  const post = (who: Person, path: string, body: Record<string, unknown>) =>
    worker.fetch(new Request(`${APP}${path}`, { method: "POST", headers: { Cookie: `__Host-session=${who.token}`, Origin: APP, "Content-Type": "application/json" }, body: JSON.stringify({ csrf: who.csrf, ...body }) }) as never, env);
  const answer = async (r: Response) => ({ status: r.status, text: await r.text() });

  it("gives Viewer, Contributor and Admin their columns through the app's routes; every other call is the stranger's answer, byte for byte", async () => {
    for (const [who, label] of [["vic", "viewer"], ["cy", "contributor"], ["ada", "admin"]] as const) {
      const t = await setup();
      const me = t[who];
      const editing = label !== "viewer";
      const calls: [string, (p: Person) => Promise<Response>, boolean][] = [
        ["preview", (p) => get(p, `/_api/pages/${t.id}/preview`), true],
        ["comments", (p) => get(p, `/_api/pages/${t.id}/comments`), true],
        ["state read", (p) => get(p, `/_api/pages/${t.id}/state`), true],
        ["add a comment", (p) => post(p, "/_api/pages/comments", { artifactId: t.id, version: 2, text: "from the app" }), true],
        ["resolve", (p) => post(p, "/_api/pages/comments/resolve", { artifactId: t.id, threadId: t.threadId, resolved: true }), editing],
        ["state write", (p) => post(p, "/_api/pages/state", { artifactId: t.id, key: "w", baseSeq: 0, valueJson: "1" }), editing],
        ["invite a person to the page", (p) => post(p, "/_api/pages/access/invite", { artifactId: t.id, role: "view" }), false],
        ["take down", (p) => post(p, "/_api/pages/take-down", { artifactId: t.id }), label === "admin"],
      ];
      for (const [name, ask, may] of calls) {
        const got = await answer(await ask(me));
        if (may) {
          expect(got.status, `${label} ${name} ${got.text}`).toBe(200);
        } else if (!(label === "admin" && name === "invite a person to the page")) {
          // (An Admin sharing a page with a person is S2's: the session capability still tests `owner = account`, so it answers as for a stranger for now.)
          expect(got.status, `${label} ${name}`).toBeGreaterThanOrEqual(400);
          expect(got, `${label} ${name}`).toEqual(await answer(await ask(t.sam)));
        }
      }
    }
  });

  it("gives a non-member's session the unknown answer to the preview, comments and state of a space's page", async () => {
    const t = await setup({ publicPage: true });
    for (const tail of ["/preview", "/comments", "/state"]) {
      const theirs = await answer(await get(t.nia, `/_api/pages/${t.id}${tail}`));
      expect(theirs.status, tail).toBe(404);
      expect(theirs, tail).toEqual(await answer(await get(t.nia, `/_api/pages/${NONE}${tail}`)));
    }
  });
});

describe("visibility of a space's page", () => {
  const post = (who: Person, body: Record<string, unknown>) =>
    worker.fetch(new Request(`${APP}/_api/pages/visibility`, { method: "POST", headers: { Cookie: `__Host-session=${who.token}`, Origin: APP, "Content-Type": "application/json" }, body: JSON.stringify({ csrf: who.csrf, ...body }) }) as never, env);
  const visibilityOf = async (id: string) => (await viaHttp(FOUNDER, "GET", `/v1/artifacts/${id}`)).body.visibility as string;

  it("lets a Contributor and an Admin change it where the space allows public pages, and never a Viewer or a non-member", async () => {
    const t = await setup();
    for (const who of [t.vic, t.nia, t.sam]) {
      const refused = await post(who, { artifactId: t.id, visibility: "public" });
      expect(refused.status, who.name).toBe(404);
      expect(await refused.text()).toBe(await (await post(t.sam, { artifactId: NONE, visibility: "public" })).text());
    }
    expect(await visibilityOf(t.id)).toBe("restricted");
    expect((await post(t.cy, { artifactId: t.id, visibility: "public" })).status).toBe(200);
    expect(await visibilityOf(t.id)).toBe("public");
    for (const who of [t.vic, t.nia]) expect((await post(who, { artifactId: t.id, visibility: "restricted" })).status, who.name).toBe(404);
    expect((await post(t.ada, { artifactId: t.id, visibility: "restricted" })).status).toBe(200);
    expect(await visibilityOf(t.id)).toBe("restricted");
  });

  it("refuses to make it public when the space does not allow public pages, for a Contributor and an Admin alike; making it private still works", async () => {
    const t = await setup({ publicPage: true, publicPages: 0 });
    for (const who of [t.cy, t.ada]) {
      const refused = await post(who, { artifactId: t.id, visibility: "public" });
      expect(refused.status, who.name).toBe(409);
      expect(await refused.text()).toContain("does not allow public pages");
    }
    expect(await visibilityOf(t.id)).toBe("public");
    expect((await post(t.cy, { artifactId: t.id, visibility: "restricted" })).status).toBe(200);
    expect(await visibilityOf(t.id)).toBe("restricted");
    // The store asks the space again as it writes: a stale answer cannot make the page public.
    expect(await store().setVisibility({ artifactId: t.id, owner: t.spaceId, house: false, visibility: null })).toBe(false);
    expect(await visibilityOf(t.id)).toBe("restricted");
    await env.DB.prepare("UPDATE spaces SET public_pages = 1 WHERE id = ?").bind(t.spaceId).run();
    expect((await post(t.cy, { artifactId: t.id, visibility: "public" })).status).toBe(200);
  });
});

describe("what the viewer (speck.page) serves", () => {
  const linkOf = async (id: string) => (await env.DB.prepare("SELECT link_id FROM links WHERE artifact_id = ?").bind(id).first<{ link_id: string }>())!.link_id;
  const served = async (linkId: string) => [(await viewArtifact({ linkId }, { store: store() })).ok, (await viewPage({ linkId }, { store: store() })).ok];

  it("serves a space's public page like any public page, not a restricted one, and not an archived one", async () => {
    const t = await setup({ publicPage: true });
    const link = await linkOf(t.id);
    expect(await served(link)).toEqual([true, true]);
    await env.DB.prepare("UPDATE artifacts SET visibility = 'restricted' WHERE id = ?").bind(t.id).run();
    expect(await served(link)).toEqual([false, false]);
    await makePublic(t.id);
    const down = await t.http(t.ada.key, "take-down");
    expect(await served(link)).toEqual([false, false]);
    await viaHttp(t.ada.key, "POST", `/v1/artifacts/${t.id}/put-back`, { takedownId: down.body.takedownId });
    expect(await served(link)).toEqual([true, true]);
  });

  it("stops serving a space whose creator is suspended, and shows its pages to no member but an Admin who is not the creator; restoring brings it back", async () => {
    const t = await setup({ publicPage: true });
    const link = await linkOf(t.id);
    const second = await person("Bea");
    await member(t.spaceId, second, "admin");
    expect(await served(link)).toEqual([true, true]);
    await suspend(t.ada, true);
    expect(await served(link)).toEqual([false, false]);
    for (const who of [t.vic, t.cy]) {
      for (const op of ["get", "list-comments", "read-state", "preview", "add-comment", "revise", "read-shown"]) {
        const got = await t.http(who.key, op);
        expect(got.ok, `${who.name} ${op}`).toBe(false);
        expect(got.body, `${who.name} ${op}`).toEqual((await t.http(t.sam.key, op)).body);
      }
    }
    // The creator's own key is refused (a suspended account has no key). Another Admin still manages the space's pages, as an Admin manages an archived one.
    expect((await t.http(t.ada.key, "get")).ok).toBe(false);
    expect((await viaHttp(second.key, "GET", `/v1/artifacts/${t.id}`)).body.role).toBe("manage");
    await suspend(t.ada, false);
    expect(await served(link)).toEqual([true, true]);
    expect((await t.http(t.vic.key, "get")).ok).toBe(true);
  });

  it("keeps serving a space's page while one of its members, not its creator, is suspended; that member's own key is refused", async () => {
    const t = await setup({ publicPage: true });
    const link = await linkOf(t.id);
    await suspend(t.cy, true);
    expect(await served(link)).toEqual([true, true]);
    expect((await t.http(t.vic.key, "get")).ok).toBe(true);
    expect((await t.http(t.ada.key, "revise")).ok).toBe(true);
    expect((await t.http(t.cy.key, "get")).ok).toBe(false);
    // A suspended person who owns pages of their own still loses them, as before.
    const mine = await publish(t.nia, "mine");
    await makePublic(mine);
    const mineLink = await linkOf(mine);
    expect(await served(mineLink)).toEqual([true, true]);
    await suspend(t.nia, true);
    expect(await served(mineLink)).toEqual([false, false]);
  });
});

describe("limits count against the space", () => {
  const spaceLimit = (spaceId: string, column: "limit_bytes" | "limit_per_day" | "limit_pages", value: number | null) =>
    env.DB.prepare(`UPDATE spaces SET ${column} = ? WHERE id = ?`).bind(value, spaceId).run();

  it("counts a Contributor's revise against the space's own allowance on its row, not the member's, and the Admin's too", async () => {
    const t = await setup();
    // Two versions today. A limit of 3 a day on the space's row: one revise passes, the next is refused, whoever asks. Each member's own row says 1 and does not matter.
    await spaceLimit(t.spaceId, "limit_per_day", 3);
    await env.DB.prepare("UPDATE accounts SET limit_per_day = 1 WHERE id IN (?, ?)").bind(t.cy.accountId, t.ada.accountId).run();
    const first = await t.http(t.cy.key, "revise");
    expect(first.ok, JSON.stringify(first.body)).toBe(true);
    for (const who of [t.cy, t.ada]) {
      const refused = await t.http(who.key, "revise");
      expect([refused.ok, refused.body.error?.code], who.name).toEqual([false, "limit_reached"]);
    }
    expect((await t.mcp(t.cy.key, "revise")).body.error?.code).toBe("limit_reached");
    // The member's own allowance is a different one: they publish a page of their own.
    await env.DB.prepare("UPDATE accounts SET limit_per_day = NULL WHERE id = ?").bind(t.cy.accountId).run();
    expect((await httpPublish({ title: "Mine", html: HTML("mine") }, t.cy.key)).status).toBe(201);
    // Raising the row raises the space's allowance at once.
    await spaceLimit(t.spaceId, "limit_per_day", 50);
    expect((await t.http(t.cy.key, "revise")).ok).toBe(true);
  });

  it("falls back to the default numbers when the row has none, still counted against the space", async () => {
    const t = await setup();
    const guard = (maxWrites: number) => ({ owner: t.spaceId, addBytes: 1, newPage: false, newVersion: true, since: "2000-01-01T00:00:00.000Z", maxBytes: 1_000_000_000, maxPages: 5, maxWrites });
    // The row holds nothing: the guard's own default applies. The space has two versions, so a default of 2 is reached and 3 is not.
    expect(await store().breach(guard(2))).toBe("writes");
    expect(await store().breach(guard(3))).toBeNull();
    expect(await store().limitsOf(t.spaceId)).toEqual({ bytes: null, pages: null, perDay: null });
    await spaceLimit(t.spaceId, "limit_per_day", 2);
    await spaceLimit(t.spaceId, "limit_bytes", 5_000_000);
    expect(await store().limitsOf(t.spaceId)).toEqual({ bytes: 5_000_000, pages: null, perDay: 2 });
    expect(await store().breach(guard(100))).toBe("writes");
    // A new page counts the space's pages, not the caller's.
    await spaceLimit(t.spaceId, "limit_pages", 1);
    expect(await store().breach({ ...guard(100), newPage: true, newVersion: false })).toBe("pages");
    await spaceLimit(t.spaceId, "limit_pages", 2);
    expect(await store().breach({ ...guard(100), newPage: true, newVersion: false })).toBeNull();
  });

  it("counts a Viewer's comment and a picture against the space's storage", async () => {
    const t = await setup();
    await spaceLimit(t.spaceId, "limit_bytes", 1);
    await env.DB.prepare("UPDATE accounts SET limit_bytes = 1000000000 WHERE id IN (?, ?)").bind(t.vic.accountId, t.cy.accountId).run();
    for (const [who, op] of [[t.vic, "add-comment"], [t.cy, "image"], [t.cy, "revise"], [t.ada, "revise"]] as const) {
      const refused = await t.http(who.key, op);
      expect([refused.ok, refused.body.error?.code], `${who.name} ${op}`).toEqual([false, "limit_reached"]);
    }
    await spaceLimit(t.spaceId, "limit_bytes", null);
    expect((await t.http(t.vic.key, "add-comment")).ok).toBe(true);
  });

  it("says it is the space's limit, with no account, name, key, space id or number of anyone's", async () => {
    const t = await setup();
    await spaceLimit(t.spaceId, "limit_per_day", 2);
    const secrets = [t.ada.accountId, t.cy.accountId, t.vic.accountId, t.pat.accountId, t.ada.name, t.cy.name, t.pat.name, t.cy.key, t.ada.key, t.spaceId, "Team", "this account", "owner of this page"];
    const said = async (got: Said) => {
      expect([got.ok, got.body.error?.code]).toEqual([false, "limit_reached"]);
      const message: string = got.body.error.message;
      for (const secret of secrets) expect(message, secret).not.toContain(secret);
      expect(message).not.toMatch(/\d/);
      expect(message).toContain("this space");
      return message;
    };
    expect(await said(await t.http(t.cy.key, "revise"))).toBe("this space has reached its limit of publishes and updates in a day (UTC), so nothing was saved. Try again tomorrow.");
    await said(await t.mcp(t.cy.key, "revise"));
    await said(await t.http(t.ada.key, "revise"));
    await spaceLimit(t.spaceId, "limit_per_day", null);
    await spaceLimit(t.spaceId, "limit_bytes", 1);
    expect((await t.http(t.cy.key, "revise")).body.error.message).toBe("this space has reached its limit of stored pages and images, so nothing was saved. Ask an admin of the space to free space.");
    for (const got of [await t.http(t.cy.key, "image"), await t.http(t.vic.key, "add-comment")]) {
      const message: string = got.body.error.message;
      expect(message).toContain("this space");
      for (const secret of secrets) expect(message, secret).not.toContain(secret);
      expect(message).not.toMatch(/\d/);
    }
  });

  it("leaves the words of a person's own limit, and of a grantee on a personal page, as they were", async () => {
    const owner = await person("Dana");
    const grantee = await person("Eli");
    const id = await publish(owner);
    await grant(id, grantee, "edit", owner);
    await env.DB.prepare("UPDATE accounts SET limit_per_day = 1 WHERE id = ?").bind(owner.accountId).run();
    const read = (key: string) => viaHttp(key, "POST", `/v1/artifacts/${id}/versions`, { baseVersion: 1, html: HTML("x") });
    expect((await read(owner.key)).body.error.message).toBe("this account has reached its limit of 200 publishes and updates in a day (UTC), so nothing was saved. Try again tomorrow.");
    expect((await read(grantee.key)).body.error.message).toContain("the owner of this page has reached their limit");
  });
});

describe("Shared with me", () => {
  const shared = async (who: Person) => (await viaHttp(who.key, "GET", "/v1/artifacts?scope=shared")).body.artifacts as any[];

  it("does not list a page of a space the caller belongs to, even with a grant on it; lists a granted page of a space the caller is not in", async () => {
    const t = await setup();
    await grant(t.id, t.vic, "edit", t.pat);
    await grant(t.id, t.nia, "view", t.pat);
    expect(await shared(t.vic)).toEqual([]);
    const listed = await shared(t.nia);
    expect(listed.map((a) => [a.artifactId, a.role])).toEqual([[t.id, "view"]]);
    // Nothing of the space or its people is named: no space id, no account id; the owner is a space, so no name.
    const text = JSON.stringify(listed);
    for (const secret of [t.spaceId, t.ada.accountId, t.pat.accountId, t.cy.accountId]) expect(text).not.toContain(secret);
    expect((await viaMcp(t.nia.key, "list_artifacts", { scope: "shared" })).body.artifacts.map((a: any) => a.artifactId)).toEqual([t.id]);
    // A granted page of a personal space is listed as before, beside it.
    const personal = await publish(t.sam, "personal");
    await grant(personal, t.nia, "edit", t.sam);
    expect((await shared(t.nia)).map((a) => a.artifactId).sort()).toEqual([t.id, personal].sort());
    // Joining the space takes the page off the list; leaving puts it back.
    await member(t.spaceId, t.nia, "viewer");
    expect((await shared(t.nia)).map((a) => a.artifactId)).toEqual([personal]);
    await unmember(t.spaceId, t.nia);
    expect((await shared(t.nia)).map((a) => a.artifactId).sort()).toEqual([t.id, personal].sort());
    // Not while the page is archived, or its space's creator is suspended.
    await suspend(t.ada, true);
    expect((await shared(t.nia)).map((a) => a.artifactId)).toEqual([personal]);
    await suspend(t.ada, false);
    expect((await t.http(t.ada.key, "take-down")).ok).toBe(true);
    expect((await shared(t.nia)).map((a) => a.artifactId)).toEqual([personal]);
  });
});

describe("a role and a grant together", () => {
  it("gives a member the better of the two: a Viewer with an edit grant edits, a Contributor with a view grant still edits, a Viewer with a view grant views", async () => {
    const t = await setup();
    await grant(t.id, t.vic, "view", t.pat);
    expect((await t.http(t.vic.key, "get")).body.role).toBe("view");
    expect((await t.http(t.vic.key, "revise")).ok).toBe(false);
    await grant(t.id, t.vic, "edit", t.pat);
    expect((await t.http(t.vic.key, "get")).body.role).toBe("edit");
    expect((await t.http(t.vic.key, "revise")).ok).toBe(true);
    expect((await t.mcp(t.vic.key, "set-state")).ok).toBe(true);
    expect((await t.http(t.vic.key, "take-down")).ok, "a grant is never more than edit").toBe(false);
    await grant(t.id, t.cy, "view", t.pat);
    expect((await t.http(t.cy.key, "get")).body.role).toBe("edit");
    expect((await t.http(t.cy.key, "revise")).ok).toBe(true);
    // A grant alone, without membership, is what it was: an edit grant edits, and still only while the page is shown.
    await grant(t.id, t.nia, "edit", t.pat);
    expect((await t.http(t.nia.key, "get")).body.role).toBe("edit");
    expect((await t.http(t.nia.key, "take-down")).ok).toBe(false);
    expect((await t.http(t.ada.key, "take-down")).ok).toBe(true);
    for (const who of [t.vic, t.nia]) expect((await t.http(who.key, "get")).ok, who.name).toBe(false);
  });
});

describe("removing a member", () => {
  it("removes every role at once: the next request of a key and of a session is the stranger's answer", async () => {
    const t = await setup();
    const sessionStatus = async (who: Person) => (await worker.fetch(new Request(`${APP}/_api/pages/${t.id}/comments`, { headers: { Cookie: `__Host-session=${who.token}` } }) as never, env)).status;
    const probe = async (who: Person) => [(await t.http(who.key, "get")).ok, (await t.mcp(who.key, "revise")).ok, await sessionStatus(who)];
    for (const [who, expected] of [[t.vic, [true, false, 200]], [t.cy, [true, true, 200]], [t.ada, [true, true, 200]]] as const) {
      expect(await probe(who), who.name).toEqual(expected);
      await unmember(t.spaceId, who);
      expect(await probe(who), `${who.name} removed`).toEqual([false, false, 404]);
      expect((await t.http(who.key, "get")).body).toEqual((await t.http(t.sam.key, "get")).body);
      expect((await t.http(who.key, "take-down")).ok).toBe(false);
    }
    // The page and the space are untouched.
    expect((await viaHttp(FOUNDER, "GET", `/v1/artifacts/${t.id}`)).body).toMatchObject({ version: 4, link: { revokedAt: null } });
  });

  it("does not touch a member's own pages or other spaces when one membership ends", async () => {
    const t = await setup();
    const own = await publish(t.cy, "mine");
    const other = await makeSpace(t.ada);
    await member(other, t.cy, "contributor");
    const there = await publish(t.pat, "there");
    await moveInto(there, other);
    await unmember(t.spaceId, t.cy);
    expect((await viaHttp(t.cy.key, "GET", `/v1/artifacts/${own}`)).body.role).toBe("manage");
    expect((await viaHttp(t.cy.key, "GET", `/v1/artifacts/${there}`)).body.role).toBe("edit");
  });
});

describe("a page that is not shown gives a Contributor nothing, for visibility too (T-0209 round 2, B1)", () => {
  const post = (who: Person, path: string, body: Record<string, unknown>) =>
    worker.fetch(new Request(`${APP}${path}`, { method: "POST", headers: { Cookie: `__Host-session=${who.token}`, Origin: APP, "Content-Type": "application/json" }, body: JSON.stringify({ csrf: who.csrf, ...body }) }) as never, env);
  const answer = async (r: Response) => ({ status: r.status, text: await r.text() });
  const visibilityOf = async (id: string) => (await viaHttp(FOUNDER, "GET", `/v1/artifacts/${id}`)).body.visibility as string;
  const asks = (who: Person, id: string) => [
    () => post(who, "/_api/pages/visibility", { artifactId: id, visibility: "public" }),
    () => post(who, "/_api/pages/bulk", { action: "public", items: [{ artifactId: id }] }),
  ];

  for (const reason of ["archived", "taken down by the founder", "the creator suspended"] as const) {
    it(`answers a Contributor as a stranger, single and bulk, and writes nothing: ${reason}`, async () => {
      const t = await setup();
      if (reason === "archived") expect((await t.http(t.ada.key, "take-down")).ok).toBe(true);
      else if (reason === "taken down by the founder") expect((await viaHttp(FOUNDER, "POST", `/v1/artifacts/${t.id}/take-down`, {})).ok).toBe(true);
      else await suspend(t.ada, true);
      for (const [i, ask] of asks(t.cy, t.id).entries()) {
        const got = await answer(await ask());
        expect(got, `ask ${i}`).toEqual(await answer(await asks(t.sam, t.id)[i]!()));
      }
      expect(await visibilityOf(t.id)).toBe("restricted");
    });
  }

  it("lets an Admin change an archived page, as an owner does today", async () => {
    const t = await setup();
    expect((await t.http(t.ada.key, "take-down")).ok).toBe(true);
    expect((await asks(t.ada, t.id)[0]!()).status).toBe(200);
    expect(await visibilityOf(t.id)).toBe("public");
    const owner = await person("Olga");
    const own = await publish(owner, "own");
    expect((await viaHttp(owner.key, "POST", `/v1/artifacts/${own}/take-down`, {})).ok).toBe(true);
    expect((await asks(owner, own)[0]!()).status).toBe(200);
  });
});

describe("a space row whose id is an account id counts for nothing (T-0209 round 2, S-1)", () => {
  it("leaves the account's personal pages, limits and serving to the account, and gives the colliding space's Admin nothing", async () => {
    const t = await setup();
    const bob = await person("Bob");
    const page = await publish(bob, "bob's");
    await makePublic(page);
    await env.DB.prepare("INSERT INTO spaces (id, name, created_by, created_at, public_pages, limit_per_day, limit_bytes) VALUES (?, 'Clash', ?, ?, 0, 1, 1)").bind(bob.accountId, t.ada.accountId, new Date().toISOString()).run();
    await member(bob.accountId, t.ada, "admin");
    await member(bob.accountId, t.vic, "viewer");
    expect((await viaHttp(t.ada.key, "GET", `/v1/artifacts/${page}`)).body).toEqual({ error: { code: "not_found", message: "no such artifact" } });
    expect((await viaHttp(t.ada.key, "POST", `/v1/artifacts/${page}/take-down`, {})).ok).toBe(false);
    expect((await viaHttp(t.vic.key, "GET", `/v1/artifacts/${page}`)).ok).toBe(false);
    // Bob keeps everything: manage, the default limits (the row's 1 a day and 1 byte do not apply), the public setting, and being served when the "creator" is suspended.
    expect((await viaHttp(bob.key, "GET", `/v1/artifacts/${page}`)).body.role).toBe("manage");
    expect((await viaHttp(bob.key, "POST", `/v1/artifacts/${page}/versions`, { baseVersion: 1, html: HTML("two") })).ok).toBe(true);
    expect((await viaHttp(bob.key, "POST", `/v1/artifacts/${page}/versions`, { baseVersion: 2, html: HTML("three") })).ok).toBe(true);
    expect(await store().limitsOf(bob.accountId)).toEqual({ bytes: null, pages: null, perDay: null });
    const link = (await env.DB.prepare("SELECT link_id FROM links WHERE artifact_id = ?").bind(page).first<{ link_id: string }>())!.link_id;
    await suspend(t.ada, true);
    expect((await viewArtifact({ linkId: link }, { store: store() })).ok).toBe(true);
    const visible = await worker.fetch(new Request(`${APP}/_api/pages/visibility`, { method: "POST", headers: { Cookie: `__Host-session=${bob.token}`, Origin: APP, "Content-Type": "application/json" }, body: JSON.stringify({ csrf: bob.csrf, artifactId: page, visibility: "restricted" }) }) as never, env);
    expect(visible.status).toBe(200);
    expect(await store().setVisibility({ artifactId: page, owner: bob.accountId, house: false, visibility: null })).toBe(true);
  });
});
