// One rule for who may do what on a page, and the grants table (T-0166, R-0024 I1, R-0020 §5.3 and §5.4). Nothing makes a grant yet except these tests,
// which put a row in `page_grants` by hand. For each caller (a second account's key over HTTP and over MCP, an OAuth connection, an app session) the same
// calls are made on a page it holds a view grant on, then an edit grant: the allowed ones answer, every other is the unknown-page answer, byte for byte
// the answer a stranger gets. Then: archived and suspended pages, the grant row deleted, limits counted against the owner, no account id in what a grantee
// reads (the founder key excepted), and the account join carrying grants.
import { readSession, setDisplayName, sha256Hex, signIn } from "@spectral/core";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import worker from "../src/index";
import { authorizationServer } from "../src/oauth";
import { artifactStore } from "../src/store";
import { call, env, headers, httpPublish, KEY, META, migrate } from "./helpers";

const APP = "https://app.speck.page";
const FOUNDER = "founder-test-key";
const PNG = btoa(String.fromCharCode(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...new Array(40).fill(7)));
const store = () => artifactStore(env);

beforeAll(migrate);
beforeEach(async () => {
  await env.DB.batch(
    ["page_grants", "comment_changes", "comments", "comment_threads", "state_changes", "state_slots", "page_pins", "images", "takedowns", "links", "versions", "artifacts", "sessions", "account_keys", "identities", "accounts"].map((t) =>
      env.DB.prepare(`DELETE FROM ${t}`),
    ),
  );
});

interface Person { accountId: string; key: string; token: string; csrf: string; name: string }
let next = 7100;
async function person(name: string): Promise<Person> {
  const subject = String(next++);
  const made = await (await call("/v1/accounts", { method: "POST", headers: headers(FOUNDER, { "Content-Type": "application/json" }), body: "{}" })).json<{ accountId: string; key: string }>();
  await env.DB.prepare("UPDATE accounts SET github_id = ?, github_login = ? WHERE id = ?").bind(Number(subject), name, made.accountId).run();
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
const grant = (id: string, to: Person, role: "view" | "edit", by: Person) =>
  env.DB.prepare("INSERT OR REPLACE INTO page_grants (artifact_id, grantee_kind, grantee_id, role, granted_by, created_at) VALUES (?, 'account', ?, ?, ?, ?)").bind(id, to.accountId, role, by.accountId, new Date().toISOString()).run();
const ungrant = (id: string, to: Person) => env.DB.prepare("DELETE FROM page_grants WHERE artifact_id = ? AND grantee_id = ?").bind(id, to.accountId).run();

// --- who is calling, and how ---------------------------------------------------------------------------------------------------------------------------
const b64url = (bytes: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
/** The access token of an OAuth connection of the account, made as the Allow page makes it. */
async function connection(accountId: string): Promise<string> {
  const REDIRECT = "http://127.0.0.1:8123/callback";
  const api = authorizationServer(env).getOAuthApi(env);
  const { clientId } = await api.createClient({ redirectUris: [REDIRECT], clientName: "Test client", tokenEndpointAuthMethod: "none" });
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(32)).buffer);
  const challenge = b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
  const authorize = new URL(`${APP}/authorize`);
  for (const [k, v] of Object.entries({ response_type: "code", client_id: clientId, redirect_uri: REDIRECT, state: "s1", code_challenge: challenge, code_challenge_method: "S256", resource: `${APP}/mcp` })) authorize.searchParams.set(k, v);
  const request = await api.parseAuthRequest(new Request(authorize));
  const { redirectTo } = await api.completeAuthorization({ request, userId: accountId, metadata: {}, scope: [], props: { clientName: "Claude" } });
  const code = new URL(redirectTo).searchParams.get("code")!;
  const token = await worker.fetch(
    new Request(`${APP}/oauth/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: REDIRECT, client_id: clientId, code_verifier: verifier, resource: `${APP}/mcp` }).toString(),
    }) as never,
    env,
  );
  expect(token.status).toBe(200);
  return ((await token.json()) as { access_token: string }).access_token;
}

/** What a call answered: whether it worked, and the JSON it carried. */
interface Said { ok: boolean; body: any }
type Caller = { http?: string; mcp: { key: string; at: "key" | "app" } };
const viaHttp = async (key: string, method: string, path: string, body?: unknown): Promise<Said> => {
  const r = await call(path, { method, headers: headers(key, body === undefined ? {} : { "Content-Type": "application/json" }), ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  return { ok: r.status < 400, body: await r.json() };
};
async function viaMcp(auth: Caller["mcp"], name: string, args: unknown): Promise<Said> {
  const request = new Request(`${auth.at === "app" ? APP : "https://spectral-api.example.workers.dev"}/mcp`, {
    method: "POST",
    headers: headers(auth.key, { "Content-Type": "application/json", Accept: "application/json, text/event-stream" }),
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
  });
  const r = await worker.fetch(request as never, env);
  const text = await r.text();
  const result = JSON.parse(text.startsWith("{") ? text : /^data: ([^\r\n]*)/m.exec(text)![1]!).result;
  return { ok: result.isError === false, body: result.structuredContent };
}

let counter = 0;
/** The page's current version, as its owner reads it. */
const current = async (owner: Person, id: string) => (await viaHttp(owner.key, "GET", `/v1/artifacts/${id}`)).body.version as number;

/** Every call a caller can make on a page, over HTTP (for a key) and over MCP, with what a view role and an edit role allow of each. */
function calls(owner: Person, id: string, threadId: string) {
  const sendHttp = (key: string, op: string) => {
    const n = ++counter;
    switch (op) {
      case "get": return viaHttp(key, "GET", `/v1/artifacts/${id}`);
      case "read-shown": return current(owner, id).then((v) => viaHttp(key, "GET", `/v1/artifacts/${id}/versions/${v}`));
      case "read-old": return viaHttp(key, "GET", `/v1/artifacts/${id}/versions/1`);
      case "preview": return viaHttp(key, "GET", `/v1/artifacts/${id}/preview`);
      case "list-comments": return viaHttp(key, "GET", `/v1/artifacts/${id}/comments?include=all`);
      case "read-state": return viaHttp(key, "POST", `/v1/artifacts/${id}/state/read`, {});
      case "add-comment": return current(owner, id).then((v) => viaHttp(key, "POST", `/v1/artifacts/${id}/comments`, { version: v, text: `note ${n}` }));
      case "resolve": return viaHttp(key, "POST", `/v1/artifacts/${id}/comments/${threadId}/resolve`, {});
      case "set-state": return viaHttp(key, "POST", `/v1/artifacts/${id}/state`, { key: `k${n}`, baseSeq: 0, value: n });
      case "revise": return current(owner, id).then((v) => viaHttp(key, "POST", `/v1/artifacts/${id}/versions`, { baseVersion: v, html: HTML(`edit ${n}`) }));
      case "image": return viaHttp(key, "POST", `/v1/artifacts/${id}/images`, { imageBase64: PNG });
      case "take-down": return viaHttp(key, "POST", `/v1/artifacts/${id}/take-down`, {});
      case "put-back": return viaHttp(key, "POST", `/v1/artifacts/${id}/put-back`, { takedownId: 1 });
    }
    throw new Error(op);
  };
  const sendMcp = (auth: Caller["mcp"], op: string) => {
    const n = ++counter;
    switch (op) {
      case "get": return viaMcp(auth, "get_artifact", { artifactId: id });
      case "read-shown": return current(owner, id).then((v) => viaMcp(auth, "read_artifact", { artifactId: id, version: v }));
      case "read-old": return viaMcp(auth, "read_artifact", { artifactId: id, version: 1 });
      case "preview": return viaMcp(auth, "preview_page", { artifactId: id });
      case "list-comments": return viaMcp(auth, "list_comments", { artifactId: id, include: "all" });
      case "read-state": return viaMcp(auth, "read_state", { artifactId: id });
      case "add-comment": return current(owner, id).then((v) => viaMcp(auth, "add_comment", { artifactId: id, version: v, text: `note ${n}` }));
      case "resolve": return viaMcp(auth, "set_comment_resolved", { artifactId: id, threadId, resolved: true });
      case "set-state": return viaMcp(auth, "set_state", { artifactId: id, key: `k${n}`, baseSeq: 0, value: n });
      case "revise": return current(owner, id).then((v) => viaMcp(auth, "revise_artifact", { artifactId: id, baseVersion: v, html: HTML(`edit ${n}`) }));
      case "image": return viaMcp(auth, "add_image", { artifactId: id, imageBase64: PNG });
      case "take-down": return viaMcp(auth, "take_down_artifact", { artifactId: id });
      case "put-back": return viaMcp(auth, "put_back_artifact", { artifactId: id, takedownId: 1 });
    }
    throw new Error(op);
  };
  return { sendHttp, sendMcp };
}

/** The roles' columns of R-0020 §5.4 for the calls above: true where the role may do it.  */
const VIEW: Record<string, boolean> = { get: true, "read-shown": true, "read-old": true, preview: true, "list-comments": true, "read-state": true, "add-comment": true, resolve: false, "set-state": false, revise: false, image: false, "take-down": false, "put-back": false };
const EDIT: Record<string, boolean> = { ...VIEW, "read-old": true, resolve: true, "set-state": true, revise: true, image: true };

/** A page with two versions, a comment thread, a slot and a picture, all by its owner; and the second account, the stranger, and the unknown-page answer. */
async function setup() {
  const owner = await person("Dana");
  const second = await person("Eli");
  const stranger = await person("Sam");
  const id = await publish(owner, "first");
  expect((await viaHttp(owner.key, "POST", `/v1/artifacts/${id}/versions`, { baseVersion: 1, html: HTML("second") })).ok).toBe(true);
  const thread = await viaHttp(owner.key, "POST", `/v1/artifacts/${id}/comments`, { version: 2, text: "owner note" });
  expect(thread.ok).toBe(true);
  expect((await viaHttp(owner.key, "POST", `/v1/artifacts/${id}/state`, { key: "a", baseSeq: 0, value: 1 })).ok).toBe(true);
  return { owner, second, stranger, id, threadId: thread.body.threadId as string, ...calls(owner, id, thread.body.threadId as string) };
}

describe("what a second account's key and connection may do with a grant", () => {
  for (const [label, role, may] of [["a view grant", "view", VIEW], ["an edit grant", "edit", EDIT]] as const) {
    it(`does exactly what ${label} allows over HTTP, over MCP and with an OAuth connection; every other call is the stranger's unknown answer`, async () => {
      const t = await setup();
      const oauth = await connection(t.second.accountId);
      await grant(t.id, t.second, role, t.owner);
      const callers: [string, (op: string) => Promise<Said>, (op: string) => Promise<Said>][] = [
        ["key over HTTP", (op) => t.sendHttp(t.second.key, op), (op) => t.sendHttp(t.stranger.key, op)],
        ["key over MCP", (op) => t.sendMcp({ key: t.second.key, at: "key" }, op), (op) => t.sendMcp({ key: t.stranger.key, at: "key" }, op)],
        ["connection over MCP", (op) => t.sendMcp({ key: oauth, at: "app" }, op), (op) => t.sendMcp({ key: t.stranger.key, at: "key" }, op)],
      ];
      for (const [who, ask, strangerAsks] of callers) {
        for (const op of Object.keys(may)) {
          const answered = await ask(op);
          const label = `${who}: ${op}`;
          if (may[op]) {
            expect(answered.ok, `${label} ${JSON.stringify(answered.body)}`).toBe(true);
          } else {
            expect(answered.ok, label).toBe(false);
            // The answer a stranger gets for the same call, and for a page that does not exist: the same words.
            const stranger = await strangerAsks(op);
            expect(answered.body, label).toEqual(stranger.body);
          }
        }
      }
      // A grantee's own take-down and put-back left the page as it was.
      expect((await viaHttp(t.owner.key, "GET", `/v1/artifacts/${t.id}`)).body.link.revokedAt).toBeNull();
    });
  }

  it("answers a stranger, and a page that does not exist, with one and the same unknown-page answer, over HTTP and MCP", async () => {
    const t = await setup();
    const none = "0194f1a2-0000-7000-8000-000000000000";
    const http = await viaHttp(t.stranger.key, "GET", `/v1/artifacts/${t.id}`);
    expect(http.body).toEqual({ error: { code: "not_found", message: "no such artifact" } });
    expect((await viaHttp(t.stranger.key, "GET", `/v1/artifacts/${none}`)).body).toEqual(http.body);
    expect((await viaMcp({ key: t.stranger.key, at: "key" }, "get_artifact", { artifactId: t.id })).body).toEqual(http.body);
  });

  it("gives a viewer title, version, live and role, and the list of versions (no take-down); an editor the whole record; the owner theirs with role manage", async () => {
    const t = await setup();
    await grant(t.id, t.second, "view", t.owner);
    const seen = (await viaHttp(t.second.key, "GET", `/v1/artifacts/${t.id}`)).body;
    expect(seen).toMatchObject({ artifactId: t.id, title: "Plan", version: 2, role: "view", takedown: null, link: { revokedAt: null } });
    expect((await viaMcp({ key: t.second.key, at: "key" }, "get_artifact", { artifactId: t.id })).body).toEqual(seen);
    expect((await viaMcp({ key: t.second.key, at: "key" }, "show_page", { artifactId: t.id })).body).toMatchObject({ artifactId: t.id, title: "Plan", version: 2, live: true });
    await grant(t.id, t.second, "edit", t.owner);
    const editor = (await viaHttp(t.second.key, "GET", `/v1/artifacts/${t.id}`)).body;
    expect(editor).toMatchObject({ role: "edit" });
    expect(editor.versions.map((v: any) => v.version)).toEqual([2, 1]);
    expect((await viaHttp(t.owner.key, "GET", `/v1/artifacts/${t.id}`)).body.role).toBe("manage");
  });

  it("gives a viewer every version that exists (T-0190, FDN-089), and no version that does not", async () => {
    const t = await setup();
    await grant(t.id, t.second, "view", t.owner);
    expect((await t.sendHttp(t.second.key, "read-old")).ok).toBe(true);
    expect((await viaHttp(t.second.key, "GET", `/v1/artifacts/${t.id}/versions/2`)).ok).toBe(true);
    expect((await viaHttp(t.second.key, "GET", `/v1/artifacts/${t.id}/versions/9`)).body).toEqual({ error: { code: "not_found", message: "no such version" } });
  });

  it("gives a stranger nothing, with a grant on another page, and a grant to one account is not one to another", async () => {
    const t = await setup();
    const other = await publish(t.owner, "other");
    await grant(other, t.second, "edit", t.owner);
    for (const op of ["get", "list-comments", "read-state", "preview"]) expect((await t.sendHttp(t.second.key, op)).ok, op).toBe(false);
    await grant(t.id, t.second, "view", t.owner);
    for (const op of ["get", "list-comments"]) expect((await t.sendHttp(t.stranger.key, op)).ok, op).toBe(false);
  });
});

describe("what a second account's session may do with a grant", () => {
  const read = (who: Person, path: string) => worker.fetch(new Request(`${APP}${path}`, { headers: { Cookie: `__Host-session=${who.token}` } }) as never, env);
  const write = (who: Person, path: string, body: Record<string, unknown>) =>
    worker.fetch(new Request(`${APP}${path}`, { method: "POST", headers: { Cookie: `__Host-session=${who.token}`, Origin: APP, "Content-Type": "application/json" }, body: JSON.stringify({ csrf: who.csrf, ...body }) }) as never, env);
  const answer = async (r: Response) => ({ status: r.status, text: await r.text() });

  for (const [label, role] of [["a view grant", "view"], ["an edit grant", "edit"]] as const) {
    it(`does what ${label} allows through the app's routes; every other call is the stranger's answer, byte for byte`, async () => {
      const t = await setup();
      await grant(t.id, t.second, role, t.owner);
      const editing = role === "edit";
      const page = await answer(await read(t.second, `/_api/pages/${t.id}`));
      expect(page.status).toBe(200);
      // Their role and the owner's name, and none of the owner's own handles: no public address, no put-back number, no account id.
      expect(JSON.parse(page.text)).toMatchObject({ id: t.id, title: "Plan", role, ownerName: "Dana", openUrl: null, putBackId: null, visitorsCanChange: false });
      expect(page.text).not.toContain(t.owner.accountId);
      const calls: [string, (who: Person) => Promise<Response>, boolean][] = [
        ["preview", (who) => read(who, `/_api/pages/${t.id}/preview`), true],
        ["comments", (who) => read(who, `/_api/pages/${t.id}/comments`), true],
        ["state read", (who) => read(who, `/_api/pages/${t.id}/state`), true],
        ["add a comment", (who) => write(who, "/_api/pages/comments", { artifactId: t.id, version: 2, text: "from the app" }), true],
        ["resolve", (who) => write(who, "/_api/pages/comments/resolve", { artifactId: t.id, threadId: t.threadId, resolved: true }), editing],
        ["state write", (who) => write(who, "/_api/pages/state", { artifactId: t.id, key: "w", baseSeq: 0, valueJson: "1" }), editing],
        ["take down", (who) => write(who, "/_api/pages/take-down", { artifactId: t.id }), false],
        ["visibility", (who) => write(who, "/_api/pages/visibility", { artifactId: t.id, visibility: "public" }), false],
        ["pin", (who) => write(who, "/_api/pages/pin", { artifactId: t.id, pinned: true }), false],
      ];
      for (const [name, ask, may] of calls) {
        const got = await answer(await ask(t.second));
        if (may) {
          expect(got.status, `${name} ${got.text}`).toBe(200);
        } else {
          // The answer the stranger's session gets for the same call, word for word.
          expect(got.status, name).toBeGreaterThanOrEqual(400);
          expect(got, name).toEqual(await answer(await ask(t.stranger)));
        }
      }
      // The page is still the owner's: still private, not pinned for the grantee, not taken down.
      expect((await viaHttp(t.owner.key, "GET", `/v1/artifacts/${t.id}`)).body).toMatchObject({ visibility: "restricted", link: { revokedAt: null } });
      expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM page_pins").first<{ n: number }>())!.n).toBe(0);
    });
  }

  it("gives a stranger's session the unknown answer to the page, its preview, its comments and its state", async () => {
    const t = await setup();
    const none = "0194f1a2-0000-7000-8000-000000000000";
    for (const tail of ["", "/preview", "/comments", "/state"]) {
      const theirs = await answer(await read(t.stranger, `/_api/pages/${t.id}${tail}`));
      expect(theirs.status, tail).toBe(404);
      expect(theirs, tail).toEqual(await answer(await read(t.stranger, `/_api/pages/${none}${tail}`)));
    }
  });
});

describe("a grant gives nothing once its reason is gone", () => {
  it("ends on the next request when the grant row is deleted, for a key, a connection and a session", async () => {
    const t = await setup();
    const oauth = await connection(t.second.accountId);
    await grant(t.id, t.second, "edit", t.owner);
    const probe = async () => [
      (await t.sendHttp(t.second.key, "get")).ok,
      (await t.sendMcp({ key: oauth, at: "app" }, "list-comments")).ok,
      (await worker.fetch(new Request(`${APP}/_api/pages/${t.id}`, { headers: { Cookie: `__Host-session=${t.second.token}` } }) as never, env)).status,
    ];
    expect(await probe()).toEqual([true, true, 200]);
    await ungrant(t.id, t.second);
    expect(await probe()).toEqual([false, false, 404]);
  });

  it("answers a grantee as for an unknown page while the page is archived, and again when it is put back; the owner still reads it", async () => {
    const t = await setup();
    await grant(t.id, t.second, "edit", t.owner);
    const down = await viaHttp(t.owner.key, "POST", `/v1/artifacts/${t.id}/take-down`, {});
    expect(down.ok).toBe(true);
    for (const op of ["get", "list-comments", "read-state", "preview", "add-comment", "revise", "set-state", "read-shown"]) {
      const got = await t.sendHttp(t.second.key, op);
      expect(got, op).toEqual(await t.sendHttp(t.stranger.key, op));
      expect(got.ok, op).toBe(false);
    }
    expect((await worker.fetch(new Request(`${APP}/_api/pages/${t.id}`, { headers: { Cookie: `__Host-session=${t.second.token}` } }) as never, env)).status).toBe(404);
    expect((await t.sendHttp(t.owner.key, "list-comments")).ok).toBe(true);
    expect((await viaHttp(t.owner.key, "POST", `/v1/artifacts/${t.id}/put-back`, { takedownId: down.body.takedownId })).ok).toBe(true);
    expect((await t.sendHttp(t.second.key, "get")).ok).toBe(true);
  });

  it("answers a grantee as for an unknown page while the owner is suspended, and again when restored", async () => {
    const t = await setup();
    await grant(t.id, t.second, "edit", t.owner);
    await env.DB.prepare("UPDATE accounts SET suspended_at = ? WHERE id = ?").bind(new Date().toISOString(), t.owner.accountId).run();
    for (const op of ["get", "list-comments", "read-state", "preview", "add-comment", "revise"]) {
      const got = await t.sendHttp(t.second.key, op);
      expect(got.ok, op).toBe(false);
      expect(got, op).toEqual(await t.sendHttp(t.stranger.key, op));
    }
    expect((await worker.fetch(new Request(`${APP}/_api/pages/${t.id}`, { headers: { Cookie: `__Host-session=${t.second.token}` } }) as never, env)).status).toBe(404);
    await env.DB.prepare("UPDATE accounts SET suspended_at = NULL WHERE id = ?").bind(t.owner.accountId).run();
    expect((await t.sendHttp(t.second.key, "get")).ok).toBe(true);
  });

  it("lets a viewer of a shown page read version 1 at version 3 and list the versions, over HTTP and MCP, as an editor's list is labelled (T-0190)", async () => {
    const t = await setup();
    expect((await viaHttp(t.owner.key, "POST", `/v1/artifacts/${t.id}/versions`, { baseVersion: 2, html: HTML("third") })).ok).toBe(true);
    await grant(t.id, t.second, "view", t.owner);
    const mcp = { key: t.second.key, at: "key" } as const;
    const http = await viaHttp(t.second.key, "GET", `/v1/artifacts/${t.id}/versions/1`);
    expect(http.ok).toBe(true);
    expect(http.body.html).toContain("first");
    const over = await viaMcp(mcp, "read_artifact", { artifactId: t.id, version: 1 });
    expect(over.ok).toBe(true);
    expect(over.body).toEqual(http.body);
    for (const got of [(await viaHttp(t.second.key, "GET", `/v1/artifacts/${t.id}`)).body, (await viaMcp(mcp, "get_artifact", { artifactId: t.id })).body]) {
      expect(got.role).toBe("view");
      expect(got.takedown).toBeNull();
      expect(got.versions.map((v: any) => v.version)).toEqual([3, 2, 1]);
    }
    // The list is the editor's list, labelled the same way: no account id (the owner's or anyone's) anywhere in what a viewer reads.
    const asViewer = (await viaHttp(t.second.key, "GET", `/v1/artifacts/${t.id}`)).body;
    await grant(t.id, t.second, "edit", t.owner);
    const asEditor = (await viaHttp(t.second.key, "GET", `/v1/artifacts/${t.id}`)).body;
    expect(asViewer.versions).toEqual(asEditor.versions);
    expect(asViewer.createdBy).toBe(asEditor.createdBy);
    expect(JSON.stringify(asViewer)).not.toContain(t.owner.accountId);
    expect(JSON.stringify(asViewer)).not.toContain(t.second.accountId);
  });

  it("answers a stranger and a person whose grant was removed with the unknown-page answer for every version, old or current (T-0190)", async () => {
    const t = await setup();
    await grant(t.id, t.second, "view", t.owner);
    expect((await viaHttp(t.second.key, "GET", `/v1/artifacts/${t.id}/versions/1`)).ok).toBe(true);
    await ungrant(t.id, t.second);
    const none = "0194f1a2-0000-7000-8000-000000000000";
    for (const version of [1, 2, 9]) {
      const unknown = await viaHttp(t.stranger.key, "GET", `/v1/artifacts/${none}/versions/${version}`);
      expect(unknown.body).toEqual({ error: { code: "not_found", message: "no such artifact" } });
      for (const who of [t.stranger, t.second]) {
        expect(await viaHttp(who.key, "GET", `/v1/artifacts/${t.id}/versions/${version}`), `${who.name} ${version}`).toEqual(unknown);
        const over = await viaMcp({ key: who.key, at: "key" }, "read_artifact", { artifactId: t.id, version });
        expect(over.body, `${who.name} ${version} mcp`).toEqual(unknown.body);
      }
    }
  });

  it("gives a viewer no version and no list while the page is archived, taken down by the founder, or its owner is suspended, and again when put back (T-0190)", async () => {
    const t = await setup();
    await grant(t.id, t.second, "view", t.owner);
    const reads = async () => {
      const out = [];
      for (const version of [1, 2]) out.push(await viaHttp(t.second.key, "GET", `/v1/artifacts/${t.id}/versions/${version}`), (await viaMcp({ key: t.second.key, at: "key" }, "read_artifact", { artifactId: t.id, version })));
      out.push(await viaHttp(t.second.key, "GET", `/v1/artifacts/${t.id}`));
      return out;
    };
    const unknownFor = async () => (await Promise.all([1, 2].flatMap((v) => [viaHttp(t.stranger.key, "GET", `/v1/artifacts/${t.id}/versions/${v}`), viaMcp({ key: t.stranger.key, at: "key" }, "read_artifact", { artifactId: t.id, version: v })]))).concat(await viaHttp(t.stranger.key, "GET", `/v1/artifacts/${t.id}`));
    const expected = await unknownFor();
    // Archived by the owner.
    const down = await viaHttp(t.owner.key, "POST", `/v1/artifacts/${t.id}/take-down`, {});
    expect(down.ok).toBe(true);
    expect(await reads()).toEqual(expected);
    expect((await reads()).every((r) => !r.ok)).toBe(true);
    expect((await viaHttp(t.owner.key, "POST", `/v1/artifacts/${t.id}/put-back`, { takedownId: down.body.takedownId })).ok).toBe(true);
    expect((await viaHttp(t.second.key, "GET", `/v1/artifacts/${t.id}/versions/1`)).ok).toBe(true);
    // Taken down by the founder.
    const founderDown = await viaHttp(FOUNDER, "POST", `/v1/artifacts/${t.id}/take-down`, {});
    expect(founderDown.ok).toBe(true);
    expect(await reads()).toEqual(expected);
    expect((await viaHttp(FOUNDER, "POST", `/v1/artifacts/${t.id}/put-back`, { takedownId: founderDown.body.takedownId })).ok).toBe(true);
    // Owner suspended.
    await env.DB.prepare("UPDATE accounts SET suspended_at = ? WHERE id = ?").bind(new Date().toISOString(), t.owner.accountId).run();
    expect(await reads()).toEqual(expected);
    await env.DB.prepare("UPDATE accounts SET suspended_at = NULL WHERE id = ?").bind(t.owner.accountId).run();
    expect((await viaHttp(t.second.key, "GET", `/v1/artifacts/${t.id}/versions/1`)).ok).toBe(true);
  });

  it("keeps an erased version 'no such version' for a viewer and an editor, and a viewer still cannot write or read the take-down record (T-0190)", async () => {
    const t = await setup();
    await grant(t.id, t.second, "view", t.owner);
    const row = await env.DB.prepare("SELECT r2_key AS k FROM versions WHERE artifact_id = ? AND version = 1").bind(t.id).first<{ k: string }>();
    await env.ARTIFACTS.delete(row!.k);
    const gone = { error: { code: "not_found", message: "no such version" } };
    expect((await viaHttp(t.second.key, "GET", `/v1/artifacts/${t.id}/versions/1`)).body).toEqual(gone);
    expect((await viaMcp({ key: t.second.key, at: "key" }, "read_artifact", { artifactId: t.id, version: 1 })).body).toEqual(gone);
    expect((await viaHttp(t.owner.key, "GET", `/v1/artifacts/${t.id}/versions/1`)).body).toEqual(gone);
    for (const op of ["revise", "take-down", "put-back", "set-state", "image", "resolve"]) {
      expect((await t.sendHttp(t.second.key, op)).ok, op).toBe(false);
      expect((await t.sendMcp({ key: t.second.key, at: "key" }, op)).ok, `${op} mcp`).toBe(false);
    }
    expect((await viaHttp(t.owner.key, "GET", `/v1/artifacts/${t.id}`)).body).toMatchObject({ version: 2, link: { revokedAt: null } });
  });

  it("gives a grant to a house page or a page `e2e` made nothing", async () => {
    const t = await setup();
    const house = await httpPublish({ title: "House", html: HTML("house") }, KEY);
    const houseId = (await house.json<{ artifactId: string }>()).artifactId;
    await grant(houseId, t.second, "edit", t.owner);
    expect((await viaHttp(t.second.key, "GET", `/v1/artifacts/${houseId}`)).ok).toBe(false);
    expect((await viaHttp(t.second.key, "POST", `/v1/artifacts/${houseId}/versions`, { baseVersion: 1, html: HTML("x") })).ok).toBe(false);
  });
});

describe("limits count against the page's owner", () => {
  it("counts an editor's revise and a viewer's comment against the owner's allowance, not the grantee's", async () => {
    const t = await setup();
    await grant(t.id, t.second, "edit", t.owner);
    const viewer = await person("Vic");
    await grant(t.id, viewer, "view", t.owner);
    // The owner has 2 versions today. Allow 3 a day: one revise by the editor passes, the next is the owner's limit, whoever asks.
    await env.DB.prepare("UPDATE accounts SET limit_per_day = 3 WHERE id = ?").bind(t.owner.accountId).run();
    const first = await t.sendHttp(t.second.key, "revise");
    expect(first.ok, JSON.stringify(first.body)).toBe(true);
    const second = await t.sendHttp(t.second.key, "revise");
    expect([second.ok, second.body.error?.code]).toEqual([false, "limit_reached"]);
    // The editor's own allowance is untouched: a page of their own publishes.
    expect((await httpPublish({ title: "Mine", html: HTML("mine") }, t.second.key)).status).toBe(201);
    // Storage: with the owner at the limit a viewer's comment is refused; with the viewer at a limit of their own it is not.
    await env.DB.prepare("UPDATE accounts SET limit_per_day = NULL, limit_bytes = 1 WHERE id = ?").bind(t.owner.accountId).run();
    const refused = await t.sendHttp(viewer.key, "add-comment");
    expect([refused.ok, refused.body.error?.code]).toEqual([false, "limit_reached"]);
    await env.DB.prepare("UPDATE accounts SET limit_bytes = NULL WHERE id = ?").bind(t.owner.accountId).run();
    await env.DB.prepare("UPDATE accounts SET limit_bytes = 1 WHERE id = ?").bind(viewer.accountId).run();
    expect((await t.sendHttp(viewer.key, "add-comment")).ok).toBe(true);
  });

  it("tells a grantee it is the owner's limit, with no account, login or number; the owner's own message is unchanged (T-0176)", async () => {
    const t = await setup();
    await grant(t.id, t.second, "edit", t.owner);
    await env.DB.prepare("UPDATE accounts SET limit_per_day = 2 WHERE id = ?").bind(t.owner.accountId).run();
    const grantee = await t.sendHttp(t.second.key, "revise");
    const ownerOwn = await t.sendHttp(t.owner.key, "revise");
    expect([grantee.ok, grantee.body.error?.code, ownerOwn.ok, ownerOwn.body.error?.code]).toEqual([false, "limit_reached", false, "limit_reached"]);
    const said: string = grantee.body.error.message;
    expect(said).toContain("the owner of this page has reached their limit");
    for (const secret of [t.owner.accountId, t.owner.name, t.owner.key, "this account", "2"]) expect(said, secret).not.toContain(secret);
    expect(said).not.toMatch(/\d/);
    expect(ownerOwn.body.error.message).toBe("this account has reached its limit of 200 publishes and updates in a day (UTC), so nothing was saved. Try again tomorrow.");
    // Storage: the owner's custom byte limit is not shown to the grantee either.
    await env.DB.prepare("UPDATE accounts SET limit_per_day = NULL, limit_bytes = 1 WHERE id = ?").bind(t.owner.accountId).run();
    const bytes = await t.sendHttp(t.second.key, "revise");
    expect(bytes.body.error.message).toContain("the owner of this page");
    expect(bytes.body.error.message).not.toMatch(/\d/);
  });
});

describe("what a grantee reads holds no account id but their own", () => {
  it("shows the owner's account id to nobody who is not the owner or the founder key, through every read, over HTTP, MCP and a session", async () => {
    const t = await setup();
    const oauth = await connection(t.owner.accountId);
    // The owner writes through a key, a connection and a session, so that every kind of label is on the page.
    expect((await viaMcp({ key: oauth, at: "app" }, "add_comment", { artifactId: t.id, version: 2, text: "from a connection" })).ok).toBe(true);
    const own = await worker.fetch(new Request(`${APP}/_api/pages/comments`, { method: "POST", headers: { Cookie: `__Host-session=${t.owner.token}`, Origin: APP, "Content-Type": "application/json" }, body: JSON.stringify({ csrf: t.owner.csrf, artifactId: t.id, version: 2, text: "from the app" }) }) as never, env);
    expect(own.status).toBe(200);
    await viaHttp(t.owner.key, "POST", `/v1/artifacts/${t.id}/versions`, { baseVersion: 2, html: HTML("third") });
    await grant(t.id, t.second, "edit", t.owner);
    const sessionReads = ["", "/preview", "/comments", "/state"].map((tail) => read(t.second, `/_api/pages/${t.id}${tail}`));
    const reads = [
      ...(await Promise.all(["get", "list-comments", "read-state", "preview", "read-shown"].map((op) => t.sendHttp(t.second.key, op)))),
      ...(await Promise.all(["get", "list-comments", "read-state"].map((op) => t.sendMcp({ key: t.second.key, at: "key" }, op)))),
    ].map((said) => JSON.stringify(said.body));
    for (const r of await Promise.all(sessionReads)) reads.push(await r.text());
    for (const text of reads) {
      expect(text).not.toContain(t.owner.accountId);
      expect(text).not.toContain("user:");
    }
    // They are not hidden from the people who may see them.
    const forOwner = JSON.stringify((await t.sendHttp(t.owner.key, "list-comments")).body);
    expect(forOwner).toContain(`user:${t.owner.accountId}`);
    const forFounder = JSON.stringify((await viaHttp(FOUNDER, "GET", `/v1/artifacts/${t.id}/comments?include=all`)).body);
    expect(forFounder).toContain(`user:${t.owner.accountId}`);
    expect(JSON.stringify((await viaHttp(FOUNDER, "GET", `/v1/artifacts/${t.id}`)).body)).toContain(`user:${t.owner.accountId}`);
    // The founder key never read a page's state (R-0010 S2: reaching is not acting), and still does not.
    expect((await viaHttp(FOUNDER, "POST", `/v1/artifacts/${t.id}/state/read`, {})).ok).toBe(false);
  });

  it("names the grantee's own writes as their own to them, and as an opaque person to the owner", async () => {
    const t = await setup();
    await grant(t.id, t.second, "edit", t.owner);
    expect((await t.sendHttp(t.second.key, "add-comment")).ok).toBe(true);
    expect((await t.sendHttp(t.second.key, "set-state")).ok).toBe(true);
    expect((await t.sendHttp(t.second.key, "revise")).ok).toBe(true);
    const mine = JSON.stringify([(await t.sendHttp(t.second.key, "list-comments")).body, (await t.sendHttp(t.second.key, "read-state")).body, (await t.sendHttp(t.second.key, "get")).body]);
    expect(mine).toContain(`user:${t.second.accountId}`);
    const theirs = JSON.stringify([(await t.sendHttp(t.owner.key, "list-comments")).body, (await t.sendHttp(t.owner.key, "read-state")).body, (await t.sendHttp(t.owner.key, "get")).body]);
    expect(theirs).not.toContain(t.second.accountId);
    expect(theirs).toMatch(/person:[0-9a-f]{32}/);
    // The stored rows are untouched: only what is read is changed.
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM comments WHERE label = ?").bind(`user:${t.second.accountId}`).first<{ n: number }>())!.n).toBe(1);
  });
});

describe("the account join carries grants to the survivor", () => {
  it("moves the absorbed account's grants, keeps the survivor's own where both hold one, and leaves none on the absorbed account", async () => {
    const owner = await person("Dana");
    const survivor = await person("Eli");
    const [p1, p2, p3] = [await publish(owner, "a"), await publish(owner, "b"), await publish(owner, "c")];
    // The account to absorb: it signs in with a second way and holds nothing (no page, no key).
    const ctx = { principal: null, store: store(), now: new Date() };
    const signed = await signIn({ provider: "google", subject: "g-7777", name: "empty" }, ctx);
    if (!signed.ok) throw new Error("sign-in");
    const absorbedId = (await readSession({ token: signed.value.token }, ctx).then((r) => (r.ok ? r.value.accountId : "")))!;
    expect(absorbedId).not.toBe("");
    const absorbed = { accountId: absorbedId } as Person;
    await grant(p1, absorbed, "edit", owner);
    await grant(p2, absorbed, "edit", owner);
    await grant(p2, survivor, "view", owner);
    // A grant the absorbed account made names it as the granter.
    await env.DB.prepare("INSERT INTO page_grants (artifact_id, grantee_kind, grantee_id, role, granted_by, created_at) VALUES (?, 'account', ?, 'view', ?, ?)").bind(p3, owner.accountId, absorbedId, "2026-12-17T00:00:00.000Z").run();
    const done = await store().addIdentity({
      accountId: survivor.accountId,
      provider: "google",
      subject: "g-7777",
      name: "empty",
      emailHash: null,
      emailHosted: false,
      houseIdentity: null,
      absorb: { survivor: survivor.accountId, absorbed: absorbedId },
      session: null,
      at: new Date().toISOString(),
      sessionFingerprint: await sha256Hex(survivor.token),
    });
    expect(done).toBe("absorbed");
    const rows = (await env.DB.prepare("SELECT artifact_id, grantee_id, role, granted_by FROM page_grants ORDER BY artifact_id, grantee_id").all<{ artifact_id: string; grantee_id: string; role: string; granted_by: string }>()).results;
    expect(rows.filter((r) => r.artifact_id === p1)).toEqual([{ artifact_id: p1, grantee_id: survivor.accountId, role: "edit", granted_by: owner.accountId }]);
    expect(rows.filter((r) => r.artifact_id === p2)).toEqual([{ artifact_id: p2, grantee_id: survivor.accountId, role: "view", granted_by: owner.accountId }]);
    expect(rows.filter((r) => r.artifact_id === p3)).toEqual([{ artifact_id: p3, grantee_id: owner.accountId, role: "view", granted_by: survivor.accountId }]);
    expect(rows.some((r) => r.grantee_id === absorbedId || r.granted_by === absorbedId)).toBe(false);
    // The survivor now reads the page that was shared with the absorbed account.
    expect((await viaHttp(survivor.key, "GET", `/v1/artifacts/${p1}`)).body.role).toBe("edit");
  });
});

describe("the account join carries spaces to the survivor (T-0210)", () => {
  it("moves memberships and the spaces the absorbed account made, keeps the higher role where both belonged, and gives no role the two did not hold", async () => {
    await env.DB.batch(["space_members", "spaces"].map((t) => env.DB.prepare(`DELETE FROM ${t}`)));
    const other = await person("Dana");
    const survivor = await person("Eli");
    const ctx = { principal: null, store: store(), now: new Date() };
    const signed = await signIn({ provider: "google", subject: "g-8888", name: "empty" }, ctx);
    if (!signed.ok) throw new Error("sign-in");
    const absorbedId = (await readSession({ token: signed.value.token }, ctx).then((r) => (r.ok ? r.value.accountId : "")))!;
    expect(absorbedId).not.toBe("");
    const at = new Date().toISOString();
    const space = async (id: string, createdBy: string, ...members: Array<[string, string]>) => {
      await env.DB.prepare("INSERT INTO spaces (id, name, created_by, created_at) VALUES (?, ?, ?, ?)").bind(id, id, createdBy, at).run();
      for (const [account, role] of members) await env.DB.prepare("INSERT INTO space_members (space_id, account_id, role, added_at) VALUES (?, ?, ?, ?)").bind(id, account, role, at).run();
    };
    // The absorbed account made `made` (it is its only admin), and belongs to the others with the roles shown; the survivor already belongs to some of them.
    await space("made", absorbedId, [absorbedId, "admin"], [survivor.accountId, "viewer"]);
    await space("both-lower", other.accountId, [other.accountId, "admin"], [absorbedId, "contributor"], [survivor.accountId, "admin"]);
    await space("only-absorbed", other.accountId, [other.accountId, "admin"], [absorbedId, "viewer"]);
    await space("both-higher-survivor", other.accountId, [other.accountId, "admin"], [absorbedId, "viewer"], [survivor.accountId, "contributor"]);
    await space("unknown-role", other.accountId, [other.accountId, "admin"], [absorbedId, "mystery"], [survivor.accountId, "viewer"]);
    await space("elsewhere", other.accountId, [other.accountId, "admin"]);
    const done = await store().addIdentity({
      accountId: survivor.accountId,
      provider: "google",
      subject: "g-8888",
      name: "empty",
      emailHash: null,
      emailHosted: false,
      houseIdentity: null,
      absorb: { survivor: survivor.accountId, absorbed: absorbedId },
      session: null,
      at: new Date().toISOString(),
      sessionFingerprint: await sha256Hex(survivor.token),
    });
    expect(done).toBe("absorbed");
    const roles = Object.fromEntries((await env.DB.prepare("SELECT space_id, role FROM space_members WHERE account_id = ?").bind(survivor.accountId).all<{ space_id: string; role: string }>()).results.map((r) => [r.space_id, r.role]));
    expect(roles).toEqual({ made: "admin", "both-lower": "admin", "only-absorbed": "viewer", "both-higher-survivor": "contributor", "unknown-role": "viewer" });
    // Nothing names the absorbed account any more, and no one holds a space twice.
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM space_members WHERE account_id = ?").bind(absorbedId).first<{ n: number }>())!.n).toBe(0);
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM spaces WHERE created_by = ?").bind(absorbedId).first<{ n: number }>())!.n).toBe(0);
    expect((await env.DB.prepare("SELECT created_by FROM spaces WHERE id = 'made'").first<{ created_by: string }>())!.created_by).toBe(survivor.accountId);
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM (SELECT 1 FROM space_members GROUP BY space_id, account_id HAVING COUNT(*) > 1)").first<{ n: number }>())!.n).toBe(0);
    // Other people's rows are as they were, and the survivor gains nothing in a space neither belonged to.
    expect((await env.DB.prepare("SELECT role FROM space_members WHERE space_id = 'elsewhere' AND account_id = ?").bind(survivor.accountId).first())).toBeNull();
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM space_members WHERE account_id = ?").bind(other.accountId).first<{ n: number }>())!.n).toBe(5);
    // The survivor's own app lists them, with the roles above.
    const listed = (await (await read(survivor, "/_api/spaces")).json<{ spaces: Array<{ id: string; role: string }> }>()).spaces;
    expect(Object.fromEntries(listed.map((x) => [x.id, x.role]))).toEqual(roles);
    await env.DB.batch(["space_members", "spaces"].map((t) => env.DB.prepare(`DELETE FROM ${t}`)));
  });
});

/** A GET from a session, as the app's own screens send it. */
function read(who: Person, path: string) {
  return worker.fetch(new Request(`${APP}${path}`, { headers: { Cookie: `__Host-session=${who.token}` } }) as never, env);
}
