// Spaces S5 (T-0213, R-0026 §3): an agent, with a person's key, works in a shared space of that person. A key publishes into a space (`space` on publish_artifact / POST /v1/artifacts) only where
// its person is a Contributor or Admin; the page is the space's, restricted whatever is asked, and counts against the space. The tools that name a page work on a space's page by the person's role
// (the rule of T-0209); `list_artifacts` takes `space`; `whoami` lists the person's spaces. Nothing invites, moves, changes visibility or makes a space. Nothing makes a space yet, so rows of `spaces`
// and `space_members` are put in by hand. Every call is made over HTTP and over MCP, and a refusal for a space or page the caller has no role in must be byte for byte the answer for one that does not exist.
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import worker from "../src/index";
import { artifactStore } from "../src/store";
import { call, env, headers, httpPublish, KEY, META, migrate } from "./helpers";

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

interface Person { accountId: string; key: string; name: string }
async function person(name: string): Promise<Person> {
  const made = await (await call("/v1/accounts", { method: "POST", headers: headers(FOUNDER, { "Content-Type": "application/json" }), body: "{}" })).json<{ accountId: string; key: string }>();
  return { accountId: made.accountId, key: made.key, name };
}
const newId = () => crypto.randomUUID();
async function makeSpace(createdBy: Person, name = "Team", over: { publicPages?: number; limitPages?: number | null } = {}) {
  const id = newId();
  await env.DB.prepare("INSERT INTO spaces (id, name, created_by, created_at, public_pages, limit_pages) VALUES (?, ?, ?, ?, ?, ?)").bind(id, name, createdBy.accountId, new Date().toISOString(), over.publicPages ?? 1, over.limitPages ?? null).run();
  return id;
}
const member = (spaceId: string, who: Person, role: string) =>
  env.DB.prepare("INSERT OR REPLACE INTO space_members (space_id, account_id, role, added_at) VALUES (?, ?, ?, ?)").bind(spaceId, who.accountId, role, new Date().toISOString()).run();
const unmember = (spaceId: string, who: Person) => env.DB.prepare("DELETE FROM space_members WHERE space_id = ? AND account_id = ?").bind(spaceId, who.accountId).run();
const suspend = (who: Person, on: boolean) => env.DB.prepare("UPDATE accounts SET suspended_at = ? WHERE id = ?").bind(on ? new Date().toISOString() : null, who.accountId).run();
const rowOf = (id: string) => env.DB.prepare("SELECT owner, visibility, created_by FROM artifacts WHERE id = ?").bind(id).first<{ owner: string; visibility: string | null; created_by: string }>();
const artifactCount = async () => (await env.DB.prepare("SELECT COUNT(*) AS n FROM artifacts").first<{ n: number }>())!.n;
const countOwned = async (owner: string) => (await env.DB.prepare("SELECT COUNT(*) AS n FROM artifacts WHERE owner = ?").bind(owner).first<{ n: number }>())!.n;

// --- one caller, two transports -------------------------------------------------------------------------------------------------------------------------
interface Said { ok: boolean; status: number; body: any }
const viaHttp = async (key: string, method: string, path: string, body?: unknown): Promise<Said> => {
  const r = await call(path, { method, headers: headers(key, body === undefined ? {} : { "Content-Type": "application/json" }), ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  return { ok: r.status < 400, status: r.status, body: await r.json() };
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
  return { ok: result.isError === false, status: r.status, body: result.structuredContent };
}
const HTML = (text: string) => `<!doctype html>${META}<h1 id="head">A page</h1><p id="body">${text}</p>`;
const publishHttp = (key: string, extra: Record<string, unknown> = {}, text = "first") => viaHttp(key, "POST", "/v1/artifacts", { title: "Plan", html: HTML(text), ...extra });
const publishMcp = (key: string, extra: Record<string, unknown> = {}, text = "first") => viaMcp(key, "publish_artifact", { title: "Plan", html: HTML(text), ...extra });
const listHttp = (key: string, query = "") => viaHttp(key, "GET", `/v1/artifacts${query}`);
const listMcp = (key: string, args: Record<string, unknown> = {}) => viaMcp(key, "list_artifacts", args);
const whoHttp = (key: string) => viaHttp(key, "GET", "/v1/whoami");
const whoMcp = (key: string) => viaMcp(key, "whoami", {});

/** The answer for something that does not exist, as each transport gives it. */
const UNKNOWN_SPACE = { error: { code: "not_found", message: "no such space" } };
/** A publish's (T-0233): the same one answer, with the way to the person's own pages. */
const UNKNOWN_PUBLISH_SPACE = { error: { code: "not_found", message: 'no such space. For the person\'s own pages pass space "personal"; whoami lists the spaces.' } };
const UNKNOWN_PAGE = { error: { code: "not_found", message: "no such artifact" } };

/** Ada (Admin and creator), Cy (Contributor), Vic (Viewer), Nia (member of another space only), Sam (member of nothing). */
async function world() {
  const [ada, cy, vic, nia, sam] = [await person("Ada"), await person("Cy"), await person("Vic"), await person("Nia"), await person("Sam")];
  const spaceId = await makeSpace(ada);
  await member(spaceId, ada, "admin");
  await member(spaceId, cy, "contributor");
  await member(spaceId, vic, "viewer");
  const otherSpace = await makeSpace(nia, "Other");
  await member(otherSpace, nia, "admin");
  return { ada, cy, vic, nia, sam, spaceId, otherSpace };
}
type W = Awaited<ReturnType<typeof world>>;

/** Everything every answer of a test said, to look for another person's id in. */
const said: string[] = [];
const keep = async (s: Promise<Said>): Promise<Said> => {
  const r = await s;
  said.push(JSON.stringify(r.body));
  return r;
};

describe("publishing into a space with a Contributor's key (criterion 1)", () => {
  for (const [via, publish, list, who] of [["HTTP", publishHttp, listHttp, whoHttp], ["MCP", publishMcp, listMcp, whoMcp]] as const) {
    it(`${via}: the page is the space's, restricted, counted against the space; it can be revised, read, listed with space and not without`, async () => {
      const w = await world();
      const personalBefore = await countOwned(w.cy.accountId);
      const made = await publish(w.cy.key, { space: w.spaceId });
      expect(made.ok, JSON.stringify(made.body)).toBe(true);
      const id = made.body.artifactId as string;
      expect(made.body).toMatchObject({ version: 1, visibility: "restricted" });
      expect(made.body.viewUrl).toBe(`https://app.speck.page/pages/${id}`);
      // Owned by the space, restricted, made by the person's key; nothing counted against the person.
      expect(await rowOf(id)).toEqual({ owner: w.spaceId, visibility: "restricted", created_by: `user:${w.cy.accountId}` });
      expect(await countOwned(w.spaceId)).toBe(1);
      expect(await countOwned(w.cy.accountId)).toBe(personalBefore);
      // Revise, read.
      const revised = via === "HTTP" ? await viaHttp(w.cy.key, "POST", `/v1/artifacts/${id}/versions`, { baseVersion: 1, html: HTML("second") }) : await viaMcp(w.cy.key, "revise_artifact", { artifactId: id, baseVersion: 1, html: HTML("second") });
      expect(revised.ok, JSON.stringify(revised.body)).toBe(true);
      const read = via === "HTTP" ? await viaHttp(w.cy.key, "GET", `/v1/artifacts/${id}/versions/2`) : await viaMcp(w.cy.key, "read_artifact", { artifactId: id, version: 2 });
      expect(read.body.html).toContain("second");
      // Listed by space, and not in the personal list.
      const inSpace = via === "HTTP" ? await list(w.cy.key, `?space=${w.spaceId}`) : await listMcp(w.cy.key, { space: w.spaceId });
      expect(inSpace.body.artifacts.map((a: any) => a.artifactId)).toEqual([id]);
      expect(inSpace.body.artifacts[0]).toMatchObject({ title: "Plan", live: true, currentVersion: 2 });
      const personal = via === "HTTP" ? await list(w.cy.key) : await listMcp(w.cy.key);
      expect(personal.body.artifacts).toEqual([]);
      // whoami shows the space and the role, nothing else.
      const me = await who(w.cy.key);
      expect(me.body.spaces).toEqual([{ id: w.spaceId, name: "Team", role: "contributor" }]);
    });
  }

  it("an Admin's key publishes into the space as well, and a call without space is exactly what it was (a personal page, the person's own setting)", async () => {
    const w = await world();
    const inSpace = await publishHttp(w.ada.key, { space: w.spaceId });
    expect(inSpace.ok).toBe(true);
    expect((await rowOf(inSpace.body.artifactId))!.owner).toBe(w.spaceId);
    for (const publish of [publishHttp, publishMcp]) {
      const own = await publish(w.ada.key);
      expect(own.ok).toBe(true);
      expect(await rowOf(own.body.artifactId)).toMatchObject({ owner: w.ada.accountId, visibility: "restricted" });
    }
  });
});

describe("who may publish into a space, over HTTP and MCP (criterion 2, threat model)", () => {
  it("refuses a Viewer, a person who is no member, a person in no space, a house key and every id that is not a space with the one unknown answer, and publishes nothing", async () => {
    const w = await world();
    const accountOfOther = w.nia.accountId;
    const before = await artifactCount();
    const stranger: [string, string][] = [
      ["viewer", w.vic.key],
      ["member of another space", w.nia.key],
      ["member of nothing", w.sam.key],
    ];
    for (const publish of [publishHttp, publishMcp]) {
      const unknown = await publish(w.cy.key, { space: newId() });
      expect(unknown.ok).toBe(false);
      expect(unknown.body).toEqual(UNKNOWN_PUBLISH_SPACE);
      for (const [label, key] of stranger) {
        expect((await keep(publish(key, { space: w.spaceId }))).body, label).toEqual(UNKNOWN_PUBLISH_SPACE);
      }
      // Naming an account id, the caller's own or another's, or something that is not an id at all, is the unknown answer too.
      for (const named of [w.cy.accountId, accountOfOther, w.ada.accountId, "", "not-an-id", 7, null, [w.spaceId], { id: w.spaceId }]) {
        const got = await publish(w.cy.key, { space: named });
        expect(got.ok, JSON.stringify(named)).toBe(false);
        expect(got.body, JSON.stringify(named)).toEqual(UNKNOWN_PUBLISH_SPACE);
      }
      // A house key and the founder key have no person: no space is theirs.
      for (const key of [KEY, FOUNDER]) expect((await publish(key, { space: w.spaceId })).body, key).toEqual(UNKNOWN_PUBLISH_SPACE);
    }
    expect(await artifactCount()).toBe(before);
  });

  it("answers a Viewer's, a stranger's and a made-up space's publish with the same status and bytes on both transports", async () => {
    const w = await world();
    const answers = new Set<string>();
    for (const [key, id] of [[w.vic.key, w.spaceId], [w.sam.key, w.spaceId], [w.cy.key, newId()]] as const) {
      const h = await call("/v1/artifacts", { method: "POST", headers: headers(key, { "Content-Type": "application/json" }), body: JSON.stringify({ title: "Plan", html: HTML("x"), space: id }) });
      answers.add(`${h.status} ${await h.text()}`);
    }
    expect([...answers]).toEqual([`404 ${JSON.stringify(UNKNOWN_PUBLISH_SPACE)}`]);
  });
});

describe("publishing never makes a public page, and counts against the space (criterion 3)", () => {
  for (const [via, publish] of [["HTTP", publishHttp], ["MCP", publishMcp]] as const) {
    it(`${via}: visibility "public" with a space yields a restricted page, also where the space allows public pages and the person's new pages are public`, async () => {
      const w = await world();
      await store().setNewPages(w.cy.accountId, "public");
      const made = await publish(w.cy.key, { space: w.spaceId, visibility: "public" });
      expect(made.ok, JSON.stringify(made.body)).toBe(true);
      expect(made.body.visibility).toBe("restricted");
      expect(made.body.viewUrl).toContain("/pages/");
      expect(await rowOf(made.body.artifactId)).toMatchObject({ owner: w.spaceId, visibility: "restricted" });
      const plain = await publish(w.cy.key, { space: w.spaceId });
      expect((await rowOf(plain.body.artifactId))!.visibility).toBe("restricted");
      // No link of speck.page was made for it that could be served: the viewer has nothing for a restricted page, and the answer holds none.
      expect(JSON.stringify(made.body)).not.toContain("speck.page/a/");
      // Without a space, "public" is refused as it always was.
      const refused = await publish(w.cy.key, { visibility: "public" });
      expect([refused.ok, refused.body.error?.code]).toEqual([false, "invalid_request"]);
    });
  }

  it("a space's unknown answer comes before any word about visibility: a stranger asking for public learns nothing", async () => {
    const w = await world();
    for (const publish of [publishHttp, publishMcp]) {
      expect((await publish(w.sam.key, { space: w.spaceId, visibility: "public" })).body).toEqual(UNKNOWN_PUBLISH_SPACE);
      expect((await publish(w.vic.key, { space: w.spaceId, visibility: "public" })).body).toEqual(UNKNOWN_PUBLISH_SPACE);
    }
  });

  it("a space at its page limit refuses the publish, over both transports; the person's own count never moves, and the space's words carry no number", async () => {
    const w = await world();
    const full = await makeSpace(w.ada, "Full", { limitPages: 1 });
    await member(full, w.ada, "admin");
    await member(full, w.cy, "contributor");
    // The person has room of their own, and a limit of their own that a space publish must not use up.
    await env.DB.prepare("UPDATE accounts SET limit_pages = 1 WHERE id = ?").bind(w.cy.accountId).run();
    const first = await publishHttp(w.cy.key, { space: full });
    expect(first.ok, JSON.stringify(first.body)).toBe(true);
    for (const publish of [publishHttp, publishMcp]) {
      const second = await publish(w.cy.key, { space: full });
      expect([second.ok, second.status === 429 || second.body.error?.code === "limit_reached"]).toEqual([false, true]);
      expect(second.body.error.message).toMatch(/^this space has reached its limit of pages/);
      expect(second.body.error.message).not.toMatch(/[0-9]/);
    }
    expect(await countOwned(full)).toBe(1);
    // The person's own page is still theirs to publish: the space's pages did not count against their limit of one.
    expect(await countOwned(w.cy.accountId)).toBe(0);
    expect((await publishHttp(w.cy.key)).ok).toBe(true);
    // And the other way: the person's own limit does not stop a space publish where the space has room.
    expect((await publishHttp(w.cy.key, { space: w.spaceId })).ok).toBe(true);
    expect(await countOwned(w.cy.accountId)).toBe(1);
  });

  it("publishes of two people into one space count together against the space", async () => {
    const w = await world();
    await env.DB.prepare("UPDATE spaces SET limit_pages = 2 WHERE id = ?").bind(w.spaceId).run();
    expect((await publishHttp(w.cy.key, { space: w.spaceId })).ok).toBe(true);
    expect((await publishMcp(w.ada.key, { space: w.spaceId })).ok).toBe(true);
    expect((await publishHttp(w.cy.key, { space: w.spaceId })).body.error?.code).toBe("limit_reached");
    expect((await publishMcp(w.ada.key, { space: w.spaceId })).body.error?.code).toBe("limit_reached");
  });
});

describe("a role taken away ends the key's access at the next call (criterion 4)", () => {
  it("removing the membership row: publish, list, whoami and every tool on the space's pages are the unknown answer from then on", async () => {
    const w = await world();
    const made = await publishHttp(w.cy.key, { space: w.spaceId });
    const id = made.body.artifactId as string;
    expect((await viaHttp(w.cy.key, "GET", `/v1/artifacts/${id}`)).ok).toBe(true);
    await unmember(w.spaceId, w.cy);
    for (const publish of [publishHttp, publishMcp]) expect((await publish(w.cy.key, { space: w.spaceId })).body).toEqual(UNKNOWN_PUBLISH_SPACE);
    expect((await listHttp(w.cy.key, `?space=${w.spaceId}`)).body).toEqual(UNKNOWN_SPACE);
    expect((await listMcp(w.cy.key, { space: w.spaceId })).body).toEqual(UNKNOWN_SPACE);
    expect((await whoHttp(w.cy.key)).body.spaces).toBeUndefined();
    expect((await whoMcp(w.cy.key)).body.spaces).toBeUndefined();
    const sam = await viaHttp(w.sam.key, "GET", `/v1/artifacts/${id}`);
    for (const [method, path, body] of [
      ["GET", `/v1/artifacts/${id}`, undefined],
      ["GET", `/v1/artifacts/${id}/versions/1`, undefined],
      ["POST", `/v1/artifacts/${id}/versions`, { baseVersion: 1, html: HTML("late") }],
      ["POST", `/v1/artifacts/${id}/state`, { key: "a", baseSeq: 0, value: 1 }],
      ["POST", `/v1/artifacts/${id}/state/read`, {}],
      ["POST", `/v1/artifacts/${id}/images`, { imageBase64: PNG }],
      ["POST", `/v1/artifacts/${id}/take-down`, {}],
    ] as const) {
      const got = await viaHttp(w.cy.key, method, path, body);
      expect(got.body, path).toEqual(UNKNOWN_PAGE);
      expect(got.body, path).toEqual(sam.body);
    }
    expect((await viaMcp(w.cy.key, "revise_artifact", { artifactId: id, baseVersion: 1, html: HTML("late") })).body).toEqual(UNKNOWN_PAGE);
    // Nothing the removed key tried was written.
    expect((await viaHttp(w.ada.key, "GET", `/v1/artifacts/${id}`)).body.version).toBe(1);
  });

  it("a demotion to Viewer takes the writes away at once and leaves the reads; a revoked key and a suspended person have no access at all", async () => {
    const w = await world();
    const id = (await publishHttp(w.cy.key, { space: w.spaceId })).body.artifactId as string;
    await member(w.spaceId, w.cy, "viewer");
    expect((await publishHttp(w.cy.key, { space: w.spaceId })).body).toEqual(UNKNOWN_PUBLISH_SPACE);
    expect((await viaHttp(w.cy.key, "POST", `/v1/artifacts/${id}/versions`, { baseVersion: 1, html: HTML("late") })).body).toEqual(UNKNOWN_PAGE);
    expect((await viaHttp(w.cy.key, "GET", `/v1/artifacts/${id}`)).ok).toBe(true);
    expect((await whoHttp(w.cy.key)).body.spaces).toEqual([{ id: w.spaceId, name: "Team", role: "viewer" }]);
    await member(w.spaceId, w.cy, "contributor");
    expect((await publishHttp(w.cy.key, { space: w.spaceId })).ok).toBe(true);
    // A suspended person's key is refused as ever, and the page is as before when they are restored.
    await suspend(w.cy, true);
    expect((await publishHttp(w.cy.key, { space: w.spaceId })).status).toBe(401);
    expect((await listMcp(w.cy.key, { space: w.spaceId })).ok).toBe(false);
    await suspend(w.cy, false);
    expect((await publishHttp(w.cy.key, { space: w.spaceId })).ok).toBe(true);
    // A key that is revoked.
    const keyId = (await env.DB.prepare("SELECT id FROM account_keys WHERE account_id = ?").bind(w.cy.accountId).first<{ id: string }>())!.id;
    expect((await viaHttp(FOUNDER, "POST", `/v1/accounts/${w.cy.accountId}/keys/${keyId}/revoke`, {})).ok).toBe(true);
    expect((await publishHttp(w.cy.key, { space: w.spaceId })).status).toBe(401);
    expect((await whoHttp(w.cy.key)).status).toBe(401);
  });

  it("the write itself re-reads the role: a person removed after the check publishes nothing, and leaves no file", async () => {
    const w = await world();
    const files = async () => (await env.ARTIFACTS.list()).objects.length;
    const make = (id: string, by: Person) => ({
      artifactId: id, title: "Plan", version: 1, createdAt: new Date().toISOString(), createdBy: `user:${by.accountId}`, owner: w.spaceId, html: new TextEncoder().encode(HTML("x")),
      sha256: "0".repeat(64), linkHash: id, linkId: id, previewSlot: 0 as const, visibility: "restricted" as const, intoSpaceBy: by.accountId,
    });
    const guard = (by: Person) => ({ owner: w.spaceId, addBytes: 10, newPage: true, newVersion: true, since: "2000-01-01T00:00:00.000Z", maxBytes: 1e9, maxPages: 200, maxWrites: 200 });
    const filesBefore = await files();
    // As the check passed and then the row went: the write is refused as the unknown space, with nothing stored.
    await unmember(w.spaceId, w.cy);
    expect(await store().create(make(newId(), w.cy), guard(w.cy))).toBe("no_space");
    // A Viewer, a person who is nobody's, an account's id as the space, a suspended person, and a Contributor of a suspended creator's space.
    expect(await store().create(make(newId(), w.vic), guard(w.vic))).toBe("no_space");
    expect(await store().create(make(newId(), w.sam), guard(w.sam))).toBe("no_space");
    expect(await store().create({ ...make(newId(), w.ada), owner: w.sam.accountId }, guard(w.ada))).toBe("no_space");
    await member(w.spaceId, w.cy, "contributor");
    await suspend(w.ada, true);
    expect(await store().create(make(newId(), w.cy), guard(w.cy))).toBe("no_space");
    // The Admin keeps manage while the creator is suspended (R-0026 §3, T-0209's S-7); a suspended person themselves never writes.
    await suspend(w.ada, false);
    await suspend(w.cy, true);
    expect(await store().create(make(newId(), w.cy), guard(w.cy))).toBe("no_space");
    await suspend(w.cy, false);
    expect(await artifactCount()).toBe(0);
    expect(await files()).toBe(filesBefore);
    // And a Contributor does write.
    expect(await store().create(make(newId(), w.cy), guard(w.cy))).toBeNull();
    expect(await artifactCount()).toBe(1);
  });
});

describe("the tools an agent uses on a page of a space, by role (scope item 2, criterion 2)", () => {
  // The page is published by Cy's key into the space, so that the rows are exactly what an agent makes. Each op is made over HTTP and MCP by each caller.
  async function page() {
    const w = await world();
    const id = (await publishHttp(w.cy.key, { space: w.spaceId })).body.artifactId as string;
    expect((await viaHttp(w.cy.key, "POST", `/v1/artifacts/${id}/versions`, { baseVersion: 1, html: HTML("second") })).ok).toBe(true);
    const thread = await viaHttp(w.cy.key, "POST", `/v1/artifacts/${id}/comments`, { version: 2, text: "a note" });
    expect(thread.ok, JSON.stringify(thread.body)).toBe(true);
    expect((await viaHttp(w.cy.key, "POST", `/v1/artifacts/${id}/state`, { key: "a", baseSeq: 0, value: 1 })).ok).toBe(true);
    return { ...w, id, threadId: thread.body.threadId as string };
  }
  let n = 0;
  const OPS = ["get", "show", "read", "list-comments", "add-comment", "resolve", "read-state", "set-state", "wait", "revise", "image", "preview-image", "take-down"] as const;
  const call_ = (via: "HTTP" | "MCP", key: string, op: (typeof OPS)[number], t: { id: string; threadId: string }): Promise<Said> => {
    const i = ++n;
    if (via === "HTTP") {
      switch (op) {
        case "get": return viaHttp(key, "GET", `/v1/artifacts/${t.id}`);
        case "show": return viaHttp(key, "POST", "/v1/artifacts/lookup", { artifactId: t.id });
        case "read": return viaHttp(key, "GET", `/v1/artifacts/${t.id}/versions/2`);
        case "list-comments": return viaHttp(key, "GET", `/v1/artifacts/${t.id}/comments?include=all`);
        case "add-comment": return viaHttp(key, "GET", `/v1/artifacts/${t.id}`).then((g) => viaHttp(key, "POST", `/v1/artifacts/${t.id}/comments`, { version: g.body.version ?? 2, text: `note ${i}` }));
        case "resolve": return viaHttp(key, "POST", `/v1/artifacts/${t.id}/comments/${t.threadId}/resolve`, {});
        case "read-state": return viaHttp(key, "POST", `/v1/artifacts/${t.id}/state/read`, {});
        case "set-state": return viaHttp(key, "POST", `/v1/artifacts/${t.id}/state`, { key: `k${i}`, baseSeq: 0, value: i });
        case "wait": return viaHttp(key, "POST", `/v1/artifacts/${t.id}/state/read`, { afterSeq: 0 });
        case "revise": return viaHttp(key, "GET", `/v1/artifacts/${t.id}`).then((g) => viaHttp(key, "POST", `/v1/artifacts/${t.id}/versions`, { baseVersion: g.body.version ?? 2, html: HTML(`edit ${i}`) }));
        case "image":
        case "preview-image": return viaHttp(key, "POST", `/v1/artifacts/${t.id}/images`, { imageBase64: PNG });
        case "take-down": return viaHttp(key, "POST", `/v1/artifacts/${t.id}/take-down`, {});
      }
    }
    switch (op) {
      case "get": return viaMcp(key, "get_artifact", { artifactId: t.id });
      case "show": return viaMcp(key, "show_page", { artifactId: t.id });
      case "read": return viaMcp(key, "read_artifact", { artifactId: t.id, version: 2 });
      case "list-comments": return viaMcp(key, "list_comments", { artifactId: t.id, include: "all" });
      case "add-comment": return viaMcp(key, "get_artifact", { artifactId: t.id }).then((g) => viaMcp(key, "add_comment", { artifactId: t.id, version: g.body.version ?? 2, text: `note ${i}` }));
      case "resolve": return viaMcp(key, "set_comment_resolved", { artifactId: t.id, threadId: t.threadId, resolved: true });
      case "read-state": return viaMcp(key, "read_state", { artifactId: t.id });
      case "set-state": return viaMcp(key, "set_state", { artifactId: t.id, key: `k${i}`, baseSeq: 0, value: i });
      case "wait": return viaMcp(key, "wait_for_state", { artifactId: t.id, afterSeq: 0 });
      case "revise": return viaMcp(key, "get_artifact", { artifactId: t.id }).then((g) => viaMcp(key, "revise_artifact", { artifactId: t.id, baseVersion: g.body.version ?? 2, html: HTML(`edit ${i}`) }));
      case "image": return viaMcp(key, "add_image", { artifactId: t.id, imageBase64: PNG });
      case "preview-image": return viaMcp(key, "add_preview_image", { artifactId: t.id, imageBase64: PNG });
      case "take-down": return viaMcp(key, "take_down_artifact", { artifactId: t.id });
    }
  };
  const VIEWER: Record<string, boolean> = { get: true, show: true, read: true, "list-comments": true, "add-comment": true, "read-state": true, wait: true };
  const CONTRIBUTOR = { ...VIEWER, resolve: true, "set-state": true, revise: true, image: true, "preview-image": true };

  it("a Viewer's key reads and comments; a Contributor's also revises, writes state and adds pictures; neither takes down; a non-member has nothing; every refusal is the unknown answer", async () => {
    const t = await page();
    for (const via of ["HTTP", "MCP"] as const) {
      for (const [who, may] of [[t.vic, VIEWER], [t.cy, CONTRIBUTOR], [t.nia, {}], [t.sam, {}]] as const) {
        for (const op of OPS.filter((o) => o !== "take-down")) {
          const got = await keep(call_(via, who.key, op, t));
          const where = `${via} ${who.name} ${op}: ${JSON.stringify(got.body)}`;
          // Nobody's answer holds another member's account id (the comments, the state and the versions were written by Cy; Ada is the space's creator).
          for (const other of [t.ada, t.cy, t.vic].filter((o) => o !== who)) expect(JSON.stringify(got.body), where).not.toContain(other.accountId);
          if ((may as Record<string, boolean>)[op]) {
            expect(got.ok, where).toBe(true);
          } else {
            expect(got.ok, where).toBe(false);
            // Byte for byte what a page that does not exist gives the same caller on the same call.
            const ghost = await call_(via, who.key, op, { id: "0194f1a2-0000-7000-8000-000000000000", threadId: t.threadId });
            expect(got.body, where).toEqual(ghost.body);
          }
        }
        expect((await call_(via, who.key, "take-down", t)).ok, `${via} ${who.name} take-down`).toBe(false);
      }
    }
    // The Admin's key may do the writes as well.
    for (const via of ["HTTP", "MCP"] as const) for (const op of OPS.filter((o) => o !== "take-down")) expect((await call_(via, t.ada.key, op, t)).ok, `${via} admin ${op}`).toBe(true);
  });

  it("only an Admin's key takes the page down and puts it back, over both transports; a Contributor's and a Viewer's keys are the unknown answer", async () => {
    const t = await page();
    for (const [via, down, up] of [
      ["HTTP", (k: string) => viaHttp(k, "POST", `/v1/artifacts/${t.id}/take-down`, {}), (k: string, n: number) => viaHttp(k, "POST", `/v1/artifacts/${t.id}/put-back`, { takedownId: n })],
      ["MCP", (k: string) => viaMcp(k, "take_down_artifact", { artifactId: t.id }), (k: string, n: number) => viaMcp(k, "put_back_artifact", { artifactId: t.id, takedownId: n })],
    ] as const) {
      for (const who of [t.vic, t.cy, t.nia, t.sam]) expect((await down(who.key)).body, `${via} ${who.name}`).toEqual(UNKNOWN_PAGE);
      const made = await down(t.ada.key);
      expect(made.ok, `${via} ${JSON.stringify(made.body)}`).toBe(true);
      // Archived: a Viewer and a Contributor have nothing (B1), not even a refusal that says the page exists; the Admin sees it.
      for (const who of [t.vic, t.cy]) {
        for (const op of ["get", "read", "list-comments", "read-state", "revise", "set-state", "add-comment", "image"] as const) {
          const ghost = await call_(via, who.key, op, { id: "0194f1a2-0000-7000-8000-000000000000", threadId: t.threadId });
          expect((await call_(via, who.key, op, t)).body, `${via} ${who.name} ${op} while archived`).toEqual(ghost.body);
        }
        expect((await up(who.key, made.body.takedownId)).body, `${via} ${who.name} put back`).toEqual(UNKNOWN_PAGE);
      }
      expect((await call_(via, t.ada.key, "get", t)).ok).toBe(true);
      expect((await up(t.ada.key, made.body.takedownId)).ok).toBe(true);
      expect((await call_(via, t.vic.key, "get", t)).ok).toBe(true);
    }
  });

  it("the founder's take-down is the founder's to undo: an Admin's key cannot put it back, and the page stays hidden from the others", async () => {
    const t = await page();
    const founder = await viaHttp(FOUNDER, "POST", `/v1/artifacts/${t.id}/take-down`, {});
    expect(founder.ok).toBe(true);
    for (const put of [
      (k: string) => viaHttp(k, "POST", `/v1/artifacts/${t.id}/put-back`, { takedownId: founder.body.takedownId }),
      (k: string) => viaMcp(k, "put_back_artifact", { artifactId: t.id, takedownId: founder.body.takedownId }),
    ]) {
      expect((await put(t.ada.key)).body.error?.code).toBe("taken_down_by_founder");
      expect((await put(t.cy.key)).body).toEqual(UNKNOWN_PAGE);
    }
    expect((await call_("HTTP", t.vic.key, "get", t)).body).toEqual(UNKNOWN_PAGE);
    expect((await viaHttp(FOUNDER, "POST", `/v1/artifacts/${t.id}/put-back`, { takedownId: founder.body.takedownId })).ok).toBe(true);
    expect((await call_("HTTP", t.vic.key, "get", t)).ok).toBe(true);
  });

  it("a key cannot make the page public, move it, or share it: the fields are not read, and no tool for them exists", async () => {
    const t = await page();
    // Extra fields on revise change nothing about the page's owner or visibility.
    const odd = await viaHttp(t.cy.key, "POST", `/v1/artifacts/${t.id}/versions`, { baseVersion: 2, html: HTML("odd"), visibility: "public", space: t.otherSpace, owner: t.nia.accountId });
    expect(odd.ok, JSON.stringify(odd.body)).toBe(true);
    expect(await rowOf(t.id)).toMatchObject({ owner: t.spaceId, visibility: "restricted" });
    const listed = await (await call("/mcp", { method: "POST", headers: headers(t.cy.key, { "Content-Type": "application/json", Accept: "application/json, text/event-stream" }), body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }) })).text();
    const names: string[] = JSON.parse(listed.startsWith("{") ? listed : /^data: ([^\r\n]*)/m.exec(listed)![1]!).result.tools.map((x: any) => x.name);
    expect(names.filter((name) => name !== "set_default_space" && /space|invite|move|member|visib|public|share/.test(name))).toEqual([]);
    // The app's routes take no key, so a key cannot move a page there either.
    for (const path of ["/_api/pages/move-space", "/_api/spaces/make", "/_api/pages/visibility"]) {
      const response = await worker.fetch(new Request(`https://app.speck.page${path}`, { method: "POST", headers: headers(t.cy.key, { "Content-Type": "application/json", Origin: "https://app.speck.page" }), body: JSON.stringify({ artifactIds: [t.id], target: t.otherSpace }) }) as never, env);
      expect(response.status, path).toBeGreaterThanOrEqual(400);
    }
    expect(await rowOf(t.id)).toMatchObject({ owner: t.spaceId });
  });
});

describe("list_artifacts with space (scope item 3)", () => {
  it("lists the space's pages for a member and the unknown answer for anyone else, over HTTP and MCP; without space only the personal pages", async () => {
    const w = await world();
    const inSpace = (await publishHttp(w.cy.key, { space: w.spaceId })).body.artifactId as string;
    const mine = (await publishHttp(w.cy.key)).body.artifactId as string;
    const adas = (await publishHttp(w.ada.key)).body.artifactId as string;
    for (const [key, ids] of [[w.cy.key, [inSpace]], [w.ada.key, [inSpace]], [w.vic.key, [inSpace]]] as const) {
      expect((await listHttp(key, `?space=${w.spaceId}`)).body.artifacts.map((a: any) => a.artifactId)).toEqual(ids);
      expect((await listMcp(key, { space: w.spaceId })).body.artifacts.map((a: any) => a.artifactId)).toEqual(ids);
    }
    expect((await listHttp(w.cy.key)).body.artifacts.map((a: any) => a.artifactId)).toEqual([mine]);
    expect((await listMcp(w.ada.key)).body.artifacts.map((a: any) => a.artifactId)).toEqual([adas]);
    // Not a member, an unknown id, an account's id, and a house or founder key.
    for (const key of [w.nia.key, w.sam.key]) {
      expect((await listHttp(key, `?space=${w.spaceId}`)).body).toEqual(UNKNOWN_SPACE);
      expect((await listMcp(key, { space: w.spaceId })).body).toEqual(UNKNOWN_SPACE);
    }
    for (const named of [newId(), w.cy.accountId, w.ada.accountId, "x", ""]) {
      expect((await listHttp(w.cy.key, `?space=${named}`)).body, named).toEqual(UNKNOWN_SPACE);
      expect((await listMcp(w.cy.key, { space: named })).body, named).toEqual(UNKNOWN_SPACE);
    }
    for (const key of [KEY, FOUNDER]) expect((await listHttp(key, `?space=${w.spaceId}`)).body, key).toEqual(UNKNOWN_SPACE);
    // The same answer for a stranger as for an id that is nothing, byte for byte over the wire.
    const a = await call(`/v1/artifacts?space=${w.spaceId}`, { headers: headers(w.sam.key) });
    const b = await call(`/v1/artifacts?space=${newId()}`, { headers: headers(w.sam.key) });
    expect([a.status, await a.text()]).toEqual([b.status, await b.text()]);
  });

  it("a Viewer and a Contributor see the pages that are shown, an Admin sees the archived ones too; a search and the paging work", async () => {
    const w = await world();
    const ids: string[] = [];
    for (const title of ["Alpha", "Beta", "Gamma"]) ids.push((await publishHttp(w.cy.key, { space: w.spaceId, title })).body.artifactId);
    const down = await viaHttp(w.ada.key, "POST", `/v1/artifacts/${ids[1]}/take-down`, {});
    expect(down.ok).toBe(true);
    for (const key of [w.vic.key, w.cy.key]) {
      expect((await listHttp(key, `?space=${w.spaceId}`)).body.artifacts.map((a: any) => a.title)).toEqual(["Gamma", "Alpha"]);
      expect((await listMcp(key, { space: w.spaceId })).body.artifacts.map((a: any) => a.title)).toEqual(["Gamma", "Alpha"]);
    }
    const all = await listHttp(w.ada.key, `?space=${w.spaceId}`);
    expect(all.body.artifacts.map((a: any) => [a.title, a.live])).toEqual([["Gamma", true], ["Beta", false], ["Alpha", true]]);
    expect((await listMcp(w.ada.key, { space: w.spaceId })).body).toEqual(all.body);
    expect((await listHttp(w.ada.key, `?space=${w.spaceId}&query=bet`)).body.artifacts.map((a: any) => a.title)).toEqual(["Beta"]);
    expect((await listMcp(w.cy.key, { space: w.spaceId, query: "bet" })).body.artifacts).toEqual([]);
    const first = await listHttp(w.ada.key, `?space=${w.spaceId}&limit=2`);
    expect(first.body.artifacts).toHaveLength(2);
    const rest = await listHttp(w.ada.key, `?space=${w.spaceId}&limit=2&before=${first.body.next}`);
    expect(rest.body.artifacts.map((a: any) => a.title)).toEqual(["Alpha"]);
    // The list names no account: no owner and no creator's id.
    expect(JSON.stringify(all.body)).not.toContain(w.cy.accountId);
    expect(JSON.stringify(all.body)).not.toContain(w.spaceId);
  });

  it("combines with nothing it should not: scope shared and the founder's options are refused for a space, and a space whose creator is suspended is the Admin's alone", async () => {
    const w = await world();
    expect((await listHttp(w.cy.key, `?space=${w.spaceId}&scope=shared`)).body.error?.code).toBe("invalid_request");
    expect((await listMcp(w.cy.key, { space: w.spaceId, scope: "shared" })).body.error?.code).toBe("invalid_request");
    expect((await listHttp(w.cy.key, `?space=${w.spaceId}&all=true`)).body.error?.message).toBe("no such route");
    expect((await listHttp(FOUNDER, `?space=${w.spaceId}&all=true`)).body.error?.code).toBe("invalid_request");
    await publishHttp(w.cy.key, { space: w.spaceId });
    await suspend(w.ada, true);
    // Ada is suspended: her key is refused. Make a second Admin to see the stop from an Admin's side.
    const bea = await person("Bea");
    await member(w.spaceId, bea, "admin");
    expect((await listHttp(bea.key, `?space=${w.spaceId}`)).ok).toBe(true);
    for (const key of [w.cy.key, w.vic.key]) {
      expect((await listHttp(key, `?space=${w.spaceId}`)).body).toEqual(UNKNOWN_SPACE);
      expect((await publishHttp(key, { space: w.spaceId })).body).toEqual(UNKNOWN_PUBLISH_SPACE);
    }
  });
});

describe("whoami spaces (scope item 4)", () => {
  for (const [via, who] of [["HTTP", whoHttp], ["MCP", whoMcp]] as const) {
    it(`${via}: lists the person's shared spaces as {id, name, role}, no one else's, and nothing else`, async () => {
      const w = await world();
      const second = await makeSpace(w.ada, "Second");
      await member(second, w.ada, "admin");
      await member(second, w.cy, "viewer");
      const answer = await keep(who(w.cy.key));
      expect(answer.body).toMatchObject({ label: `user:${w.cy.accountId}`, via: "account-key" });
      expect(answer.body.spaces).toEqual([{ id: second, name: "Second", role: "viewer" }, { id: w.spaceId, name: "Team", role: "contributor" }]);
      for (const space of answer.body.spaces) expect(Object.keys(space).sort()).toEqual(["id", "name", "role"]);
      // A person in no space has an empty list; someone else's space is not there; the page text holds no other member's id.
      expect((await who(w.sam.key)).body.spaces).toBeUndefined();
      expect((await who(w.nia.key)).body.spaces).toEqual([{ id: w.otherSpace, name: "Other", role: "admin" }]);
      for (const text of said) for (const other of [w.ada, w.vic, w.nia, w.sam]) expect(text).not.toContain(other.accountId);
      // A house key has no person and no spaces.
      expect((await who(KEY)).body.spaces).toBeUndefined();
      expect((await who(FOUNDER)).body.spaces).toBeUndefined();
    });
  }

  it("leaves out a space whose creator is suspended for a Viewer and a Contributor, and keeps it for an Admin", async () => {
    const w = await world();
    const bea = await person("Bea");
    await member(w.spaceId, bea, "admin");
    await suspend(w.ada, true);
    expect((await whoHttp(w.cy.key)).body.spaces).toBeUndefined();
    expect((await whoMcp(w.vic.key)).body.spaces).toBeUndefined();
    expect((await whoHttp(bea.key)).body.spaces).toEqual([{ id: w.spaceId, name: "Team", role: "admin" }]);
  });

  it("a space row that carries an account's id is no space: it is neither listed nor published into", async () => {
    const w = await world();
    await env.DB.prepare("INSERT INTO spaces (id, name, created_by, created_at) VALUES (?, 'Ghost', ?, ?)").bind(w.sam.accountId, w.ada.accountId, new Date().toISOString()).run();
    await member(w.sam.accountId, w.cy, "admin");
    expect((await whoHttp(w.cy.key)).body.spaces.map((s: any) => s.name)).toEqual(["Team"]);
    expect((await publishHttp(w.cy.key, { space: w.sam.accountId })).body).toEqual(UNKNOWN_PUBLISH_SPACE);
    expect((await publishHttp(w.sam.key, { space: w.sam.accountId })).body).toEqual(UNKNOWN_PUBLISH_SPACE);
  });
});

describe("nothing changes for a caller that never names a space", () => {
  it("publishes, lists and answers whoami for a person with no space exactly as before, and a public page of theirs stays public", async () => {
    const sam = await person("Sam");
    await store().setNewPages(sam.accountId, "public");
    const made = await httpPublish({ title: "Plan", html: HTML("one") }, sam.key);
    expect(made.status).toBe(201);
    const body = await made.json<any>();
    expect(body.visibility).toBe("public");
    expect(body.viewUrl).toContain("/a/");
    expect((await listHttp(sam.key)).body.artifacts).toHaveLength(1);
    expect((await whoHttp(sam.key)).body).toEqual({ label: `user:${sam.accountId}`, via: "account-key", name: null, defaultSpace: null });
    // A house key's answers have no spaces field at all.
    expect((await whoHttp(KEY)).body.spaces).toBeUndefined();
  });
});
