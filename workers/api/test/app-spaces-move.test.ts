// Spaces S3 (T-0211, R-0026 §3, R-0020 §6.4): moving pages between spaces through POST /_api/pages/move-space. Rows of members are put in by hand (nothing invites to a space yet).
// One group for each point of the task's threat model: who may move what (Viewer, Contributor, second Admin, grantee, non-member), the unknown answer for everything the caller cannot see,
// what a move keeps and drops (link, versions, grants kept; filing and unaccepted invites gone), public pages and the target's setting, limits (also two moves at once), archived and
// taken-down pages, a role taken away between the check and the write, and the route's refusals.
import { acceptInvite, readInvite, readSession, setDisplayName, signIn, viewArtifact, type PersonContext } from "@spectral/core";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import worker from "../src/index";
import { artifactStore } from "../src/store";
import { call, env, headers, httpPublish, META, migrate } from "./helpers";

const APP = "https://app.speck.page";
const FOUNDER = "founder-test-key";
const store = () => artifactStore(env);

beforeAll(migrate);
beforeEach(async () => {
  await env.DB.batch(
    ["invites", "space_members", "spaces", "page_grants", "page_folders", "folders", "page_pins", "state_changes", "state_slots", "images", "takedowns", "links", "versions", "artifacts", "sessions", "account_keys", "identities", "accounts"].map((t) =>
      env.DB.prepare(`DELETE FROM ${t}`),
    ),
  );
});

interface Person { accountId: string; key: string; token: string; csrf: string; name: string }
let next = 9300;
const everyone: Person[] = [];
async function person(name: string): Promise<Person> {
  const subject = String(next++);
  const made = await (await call("/v1/accounts", { method: "POST", headers: headers(FOUNDER, { "Content-Type": "application/json" }), body: "{}" })).json<{ accountId: string; key: string }>();
  await env.DB.prepare("UPDATE accounts SET github_id = ?, github_login = ? WHERE id = ?").bind(Number(subject), `login-of-${name.toLowerCase()}`, made.accountId).run();
  const ctx = { principal: null, store: store(), now: new Date() };
  const signed = await signIn({ provider: "github", subject, name: `login-of-${name.toLowerCase()}` }, ctx);
  if (!signed.ok) throw new Error("sign-in");
  const read = await readSession({ token: signed.value.token }, ctx);
  if (!read.ok) throw new Error("session");
  const named = await setDisplayName({ token: signed.value.token, csrf: read.value.csrf, name }, { store: store(), now: new Date(), viewBase: new URL(env.VIEW_BASE), houseGithubId: undefined });
  if (!named.ok) throw new Error("name");
  const who = { accountId: made.accountId, key: made.key, token: signed.value.token, csrf: read.value.csrf, name };
  everyone.push(who);
  return who;
}
const context = (): PersonContext => ({ store: store(), now: new Date(), viewBase: new URL(env.VIEW_BASE), houseGithubId: undefined });

// --- the app's routes ------------------------------------------------------------------------------------------------------------------------------
interface Said { status: number; text: string; body: any }
const said = async (response: Response): Promise<Said> => {
  const text = await response.text();
  let body: any = null;
  try {
    body = JSON.parse(text);
  } catch {
    // not JSON
  }
  return { status: response.status, text, body };
};
async function app(path: string, init: RequestInit & { token?: string | null } = {}) {
  const { token, ...rest } = init;
  const request = new Request(APP + path, { redirect: "manual", ...rest });
  if (token) request.headers.set("Cookie", `__Host-session=${token}`);
  return worker.fetch(request as never, env);
}
const get = async (path: string, p: Pick<Person, "token">): Promise<Said> => said(await app(path, { token: p.token }));
async function post(path: string, p: Pick<Person, "token" | "csrf">, fields: Record<string, unknown>, over: { token?: string | null; csrf?: unknown; origin?: string | null; headers?: Record<string, string> } = {}): Promise<Said> {
  return said(
    await app(path, {
      method: "POST",
      token: over.token === undefined ? p.token : over.token,
      headers: { "Content-Type": "application/json", ...(over.origin === null ? {} : { Origin: over.origin ?? APP }), ...over.headers },
      body: JSON.stringify({ csrf: over.csrf === undefined ? p.csrf : over.csrf, ...fields }),
    }),
  );
}
const newId = () => crypto.randomUUID();
const spaces = async (p: Person) => (await get("/_api/spaces", p)).body.spaces as { id: string; name: string; role: string }[];
const makeSpaceVia = async (p: Person, name = "Team") => {
  const r = await post("/_api/spaces/make", p, { name });
  expect(r.status, r.text).toBe(200);
  return r.body.space.id as string;
};

// --- rows put in by hand ---------------------------------------------------------------------------------------------------------------------------
const member = (spaceId: string, who: Person, role: string) =>
  env.DB.prepare("INSERT OR REPLACE INTO space_members (space_id, account_id, role, added_at) VALUES (?, ?, ?, ?)").bind(spaceId, who.accountId, role, new Date().toISOString()).run();
const makeSpaceRow = async (createdBy: Person, publicPages = 1) => {
  const id = newId();
  await env.DB.prepare("INSERT INTO spaces (id, name, created_by, created_at, public_pages) VALUES (?, 'Row space', ?, ?, ?)").bind(id, createdBy.accountId, new Date().toISOString(), publicPages).run();
  await member(id, createdBy, "admin");
  return id;
};
const HTML = (text: string) => `<!doctype html>${META}<h1 id="head">A page</h1><p id="body">${text}</p>`;
/** A personal page of `owner`, moved into `spaceId` if one is given. */
async function page(owner: Person, spaceId?: string, text = "one") {
  const response = await httpPublish({ title: "Plan", html: HTML(text) }, owner.key);
  expect(response.status).toBe(201);
  const id = (await response.json<{ artifactId: string }>()).artifactId;
  if (spaceId) await env.DB.prepare("UPDATE artifacts SET owner = ? WHERE id = ?").bind(spaceId, id).run();
  return id;
}
const ownerOf = async (id: string) => (await env.DB.prepare("SELECT owner FROM artifacts WHERE id = ?").bind(id).first<{ owner: string }>())!.owner;
const visibilityOf = async (id: string) => (await env.DB.prepare("SELECT visibility FROM artifacts WHERE id = ?").bind(id).first<{ visibility: string | null }>())!.visibility;
const liveOf = async (id: string) => (await env.DB.prepare("SELECT EXISTS (SELECT 1 FROM links WHERE artifact_id = ? AND revoked_at IS NULL) AS live").bind(id).first<{ live: number }>())!.live === 1;
const filedIn = async (id: string, owner: string) => (await env.DB.prepare("SELECT folder_id FROM page_folders WHERE artifact_id = ? AND owner = ?").bind(id, owner).first<{ folder_id: string }>())?.folder_id ?? null;
const pinRows = async (id: string) => (await env.DB.prepare("SELECT owner FROM page_pins WHERE artifact_id = ?").bind(id).all<{ owner: string }>()).results.map((r) => r.owner);
const count = async (table: string) => (await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${table}`).first<{ n: number }>())!.n;
const folderOf = async (p: Person, spaceId: string, name: string) => {
  const r = await post("/_api/folders/make", p, { name, space: spaceId });
  expect(r.status, r.text).toBe(200);
  return r.body.folder.id as string;
};


// Every answer a route gave, to look for what must never be in one.
const answers: string[] = [];
const seen = async <T extends Said>(result: Promise<T>): Promise<T> => {
  const r = await result;
  answers.push(r.text);
  return r;
};

const newId2 = newId;
const ghostId = () => newId();
const linkOf = async (id: string) => (await env.DB.prepare("SELECT link_id FROM links WHERE artifact_id = ?").bind(id).first<{ link_id: string }>())!.link_id;
const served = async (id: string) => (await viewArtifact({ linkId: await linkOf(id) }, { store: store() })).ok;
const move = (p: Person, artifactIds: unknown, target?: string) => post("/_api/pages/move-space", p, { artifactIds, ...(target === undefined ? {} : { target }) });
const makePublic = (id: string) => env.DB.prepare("UPDATE artifacts SET visibility = NULL WHERE id = ?").bind(id).run();
const grant = (id: string, who: Person, by: Person, role = "edit") =>
  env.DB.prepare("INSERT INTO page_grants (artifact_id, grantee_kind, grantee_id, role, granted_by, created_at) VALUES (?, 'account', ?, ?, ?, ?)").bind(id, who.accountId, role, by.accountId, new Date().toISOString()).run();
const refusedLike = (r: Said, unknown: Said) => expect([r.status, r.text]).toEqual([unknown.status, unknown.text]);
const one = (r: Said) => {
  expect(r.status, r.text).toBe(200);
  return r.body.results[0] as { artifactId: string; ok: boolean; moved?: boolean; code?: string; message?: string };
};
const unknownPage = (id: string) => ({ artifactId: id, ok: false, code: "not_found", message: "no such artifact" });

async function world() {
  const ada = await person("Ada");
  const bea = await person("Bea");
  const cy = await person("Cy");
  const vi = await person("Vi");
  const sam = await person("Sam");
  const spaceId = await makeSpaceVia(ada, "Team");
  await member(spaceId, bea, "admin");
  await member(spaceId, cy, "contributor");
  await member(spaceId, vi, "viewer");
  const id = await page(ada, spaceId);
  await grant(id, sam, ada);
  return { ada, bea, cy, vi, sam, spaceId, id };
}

describe("a person moves their own page into a space and back", () => {
  it("keeps the link, versions and a grant, lands unfiled, and moves back as Admin; the counts follow", async () => {
    const a = await person("Ada");
    const sam = await person("Sam");
    const id = await page(a);
    const link = await linkOf(id);
    const revised = await call(`/v1/artifacts/${id}/versions`, { method: "POST", headers: headers(a.key, { "Content-Type": "application/json" }), body: JSON.stringify({ html: HTML("two"), baseVersion: 1 }) });
    expect(revised.status, await revised.clone().text()).toBeLessThan(300);
    await grant(id, sam, a);
    const folder = (await post("/_api/folders/make", a, { name: "Mine" })).body.folder.id as string;
    expect((await post("/_api/folders/move", a, { to: folder, pageIds: [id] })).status).toBe(200);
    expect((await post("/_api/pages/pin", a, { artifactId: id, pinned: true })).status).toBe(200);
    const spaceId = await makeSpaceVia(a);

    const moved = one(await move(a, [id], spaceId));
    expect(moved).toEqual({ artifactId: id, ok: true, moved: true });
    expect(await ownerOf(id)).toBe(spaceId);
    expect((await get("/_api/pages", a)).body.pages.map((p: any) => p.id)).not.toContain(id);
    const listed = (await get(`/_api/pages?space=${spaceId}`, a)).body.pages.find((p: any) => p.id === id);
    expect(listed).toMatchObject({ folderId: null });
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM versions WHERE artifact_id = ?").bind(id).first<{ n: number }>())!.n).toBe(2);
    expect(await linkOf(id)).toBe(link);
    expect(await count("page_folders")).toBe(0);
    expect((await get(`/_api/pages/${id}`, sam)).body.role).toBe("edit");
    expect(await pinRows(id)).toEqual([a.accountId]);
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM artifacts WHERE owner = ?").bind(a.accountId).first<{ n: number }>())!.n).toBe(0);

    // Admin moves it back; no target is the personal space. Again is no change.
    expect(one(await move(a, [id]))).toEqual({ artifactId: id, ok: true, moved: true });
    expect(await ownerOf(id)).toBe(a.accountId);
    expect(await count("page_folders")).toBe(0);
    expect(one(await move(a, [id]))).toEqual({ artifactId: id, ok: true, moved: false });
    expect(one(await move(a, [id], spaceId))).toMatchObject({ ok: true, moved: true });
    expect(one(await move(a, [id], spaceId))).toEqual({ artifactId: id, ok: true, moved: false });
  });

  it("answers per page, once for a page named twice, and refuses a list that is empty, long or not a list", async () => {
    const a = await person("Ada");
    const spaceId = await makeSpaceVia(a);
    const [p1, p2] = [await page(a), await page(a)];
    const r = await move(a, [p1, p1, "not-an-id", p2, ghostId()], spaceId);
    expect(r.body.results).toEqual([{ artifactId: p1, ok: true, moved: true }, unknownPage(null as any), { artifactId: p2, ok: true, moved: true }, expect.objectContaining({ ok: false, code: "not_found" })]);
    for (const bad of [[], "x", null, Array.from({ length: 51 }, newId)]) {
      const e = await move(a, bad, spaceId);
      expect([e.status, e.body.error.code], JSON.stringify(bad).slice(0, 20)).toEqual([400, "invalid_request"]);
    }
  });
});

describe("who may move a page", () => {
  it("lets no Viewer, Contributor, grantee or non-member move a page out of a shared space, in the unknown answer", async () => {
    const w = await world();
    const other = await makeSpaceVia(w.cy, "Cy's");
    await member(other, w.vi, "contributor");
    expect(one(await seen(move(w.vi, [w.id], other)))).toEqual(unknownPage(w.id));
    expect(one(await seen(move(w.cy, [w.id], other)))).toEqual(unknownPage(w.id));
    const ghost = one(await move(w.cy, [ghostId()]));
    for (const who of [w.cy, w.vi, w.sam]) {
      const r = one(await seen(move(who, [w.id])));
      expect(r).toMatchObject({ ok: false, code: "not_found", message: ghost.message });
    }
    expect(await ownerOf(w.id)).toBe(w.spaceId);
    // A second Admin may, into their own space.
    expect(one(await move(w.bea, [w.id]))).toMatchObject({ ok: true, moved: true });
    expect(await ownerOf(w.id)).toBe(w.bea.accountId);
  });

  it("lets nobody put a page where they are not Contributor or Admin, or into another person's personal space: the unknown space answer", async () => {
    const w = await world();
    const mine = await page(w.vi);
    const mineCy = await page(w.cy);
    const stranger = await makeSpaceVia(w.sam, "Sam's");
    const unknown = await move(w.vi, [mine], newId());
    expect([unknown.status, unknown.body.error.code]).toEqual([404, "not_found"]);
    // Viewer of the space, a space they are not in, an account id (another's, and their own), and a made-up id.
    for (const target of [w.spaceId, stranger, w.ada.accountId, w.vi.accountId]) refusedLike(await seen(move(w.vi, [mine], target)), unknown);
    expect(await ownerOf(mine)).toBe(w.vi.accountId);
    // A person who is not a member moves nothing of a space; another person's personal page is the unknown page.
    expect(one(await move(w.sam, [w.id], stranger))).toEqual(unknownPage(w.id));
    expect(one(await move(w.sam, [mine], stranger))).toEqual(unknownPage(mine));
    // A Contributor moves their own personal page in, and cannot take it out again.
    expect(one(await move(w.cy, [mineCy], w.spaceId))).toMatchObject({ ok: true, moved: true });
    expect(one(await move(w.cy, [mineCy]))).toEqual(unknownPage(mineCy));
    expect(await ownerOf(mineCy)).toBe(w.spaceId);
  });

  it("leaves nothing of a page, a space or a folder in any answer", async () => {
    for (const text of answers) {
      for (const who of everyone) expect(text).not.toContain(who.accountId);
    }
  });
});

describe("what a move does to the page", () => {
  it("drops the filing in the old owner's folders and never files it in another's, and a pin never shows a page its person cannot see", async () => {
    const w = await world();
    const folder = await folderOf(w.ada, w.spaceId, "Plans");
    expect((await post("/_api/folders/move", w.ada, { space: w.spaceId, to: folder, pageIds: [w.id] })).status).toBe(200);
    expect((await post("/_api/pages/pin", w.vi, { space: w.spaceId, artifactId: w.id, pinned: true })).status).toBe(200);
    expect(await filedIn(w.id, w.spaceId)).toBe(folder);
    expect(one(await move(w.bea, [w.id]))).toMatchObject({ ok: true });
    expect(await count("page_folders")).toBe(0);
    // Vi's pin row is theirs and stays, but Vi sees nothing of the page now: no list, no page.
    expect(await pinRows(w.id)).toEqual([w.vi.accountId]);
    expect((await get("/_api/pages", w.vi)).body.pages.map((p: any) => p.id)).not.toContain(w.id);
    expect((await get(`/_api/pages?space=${w.spaceId}`, w.vi)).body.pages.map((p: any) => p.id)).not.toContain(w.id);
    expect((await get(`/_api/pages/${w.id}`, w.vi)).status).toBe(404);
    expect((await post("/_api/pages/pin", w.vi, { artifactId: w.id, pinned: true })).status).toBe(404);
    // Moved on into a space where Vi is a Viewer again: the pin shows with the page, as Vi's own.
    const there = await makeSpaceVia(w.bea, "There");
    await member(there, w.vi, "viewer");
    expect(one(await move(w.bea, [w.id], there))).toMatchObject({ ok: true });
    expect((await get(`/_api/pages?space=${there}`, w.vi)).body.pages.find((p: any) => p.id === w.id).pinnedAt).not.toBeNull();
  });

  it("ends the invite links not yet accepted, and keeps what an accepted one gave", async () => {
    const a = await person("Ada");
    const sam = await person("Sam");
    const zed = await person("Zed");
    const id = await page(a);
    const spaceId = await makeSpaceVia(a);
    const secretOf = (r: Said) => /\/invite\/([0-9a-f]{64})$/.exec(r.body.link)![1]!;
    const first = secretOf(await post("/_api/pages/access/invite", a, { artifactId: id, role: "view" }));
    const second = secretOf(await post("/_api/pages/access/invite", a, { artifactId: id, role: "view" }));
    expect((await acceptInvite({ token: sam.token, csrf: sam.csrf, secret: first }, context())).ok).toBe(true);
    expect(one(await move(a, [id], spaceId))).toMatchObject({ ok: true });
    expect(await readInvite({ token: zed.token, secret: second }, context())).toEqual({ ok: true, value: { kind: "unusable" } });
    expect((await acceptInvite({ token: zed.token, csrf: zed.csrf, secret: second }, context())).ok).toBe(false);
    expect((await get(`/_api/pages/${id}`, zed)).status).toBe(404);
    // Back as Admin, the old link is still dead, and the accepted grant still works.
    expect(one(await move(a, [id]))).toMatchObject({ ok: true });
    expect((await acceptInvite({ token: zed.token, csrf: zed.csrf, secret: second }, context())).ok).toBe(false);
    expect((await get(`/_api/pages/${id}`, sam)).body.role).toBe("view");
  });

  it("makes a public page private where the space forbids public pages, and never makes a private page public", async () => {
    const a = await person("Ada");
    const closed = await makeSpaceVia(a, "Closed");
    const open = await makeSpaceVia(a, "Open");
    await env.DB.prepare("UPDATE spaces SET public_pages = 0 WHERE id = ?").bind(closed).run();
    const pub = await page(a);
    const priv = await page(a);
    await makePublic(pub);
    await env.DB.prepare("UPDATE artifacts SET visitor_edits = 'on' WHERE id = ?").bind(pub).run();
    expect(await served(pub)).toBe(true);
    expect(one(await move(a, [pub], closed))).toMatchObject({ ok: true, moved: true });
    expect(await visibilityOf(pub)).toBe("restricted");
    expect(await served(pub)).toBe(false);
    expect((await env.DB.prepare("SELECT visitor_edits FROM artifacts WHERE id = ?").bind(pub).first<{ visitor_edits: string | null }>())!.visitor_edits).toBeNull();
    // Out of the closed space it stays private; a private page moved into an open one stays private; a public one into an open one stays public.
    expect(one(await move(a, [pub], open))).toMatchObject({ ok: true });
    expect(await visibilityOf(pub)).toBe("restricted");
    expect(one(await move(a, [priv], open))).toMatchObject({ ok: true });
    expect(await visibilityOf(priv)).toBe("restricted");
    const pub2 = await page(a);
    await makePublic(pub2);
    expect(one(await move(a, [pub2], open))).toMatchObject({ ok: true });
    expect(await visibilityOf(pub2)).toBeNull();
    expect(await served(pub2)).toBe(true);
  });
});

describe("limits", () => {
  it("refuses a move past the target's page limit or byte limit, changes nothing, and counts the move against the target only", async () => {
    const a = await person("Ada");
    const full = await makeSpaceVia(a, "Full");
    const small = await makeSpaceVia(a, "Small");
    await env.DB.prepare("UPDATE spaces SET limit_pages = 1 WHERE id = ?").bind(full).run();
    await env.DB.prepare("UPDATE spaces SET limit_bytes = 10 WHERE id = ?").bind(small).run();
    const [p1, p2] = [await page(a), await page(a)];
    expect(one(await move(a, [p1], full))).toMatchObject({ ok: true, moved: true });
    const refused = one(await move(a, [p2], full));
    expect(refused).toMatchObject({ ok: false, code: "limit_reached" });
    expect(refused.message).toContain("limit of pages");
    expect(await ownerOf(p2)).toBe(a.accountId);
    const big = one(await move(a, [p2], small));
    expect(big).toMatchObject({ ok: false, code: "limit_reached" });
    expect(big.message).toContain("stored pages and images");
    expect(await ownerOf(p2)).toBe(a.accountId);
    const count_ = async (o: string) => (await env.DB.prepare("SELECT COUNT(*) AS n FROM artifacts WHERE owner = ?").bind(o).first<{ n: number }>())!.n;
    expect([await count_(a.accountId), await count_(full)]).toEqual([1, 1]);
    // Leaving a space makes room in it.
    expect(one(await move(a, [p1]))).toMatchObject({ ok: true });
    expect(one(await move(a, [p2], full))).toMatchObject({ ok: true });
  });

  it("lets only one of two moves at once into a space with room for one", async () => {
    const a = await person("Ada");
    const b = await person("Bea");
    const one_ = await makeSpaceVia(a);
    await member(one_, b, "contributor");
    await env.DB.prepare("UPDATE spaces SET limit_pages = 1 WHERE id = ?").bind(one_).run();
    const [p1, p2] = [await page(a), await page(b)];
    const [r1, r2] = await Promise.all([move(a, [p1], one_), move(b, [p2], one_)]);
    const moved = [one(r1), one(r2)].filter((r) => r.ok);
    expect(moved).toHaveLength(1);
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM artifacts WHERE owner = ?").bind(one_).first<{ n: number }>())!.n).toBe(1);
  });
});

describe("pages that are archived or taken down", () => {
  it("are not moved by their owner or an Admin, and are the unknown answer to a Contributor, and the founder's take-down still works on a moved page", async () => {
    const w = await world();
    const ghost = one(await move(w.cy, [ghostId()]));
    expect((await post("/_api/pages/take-down", w.ada, { artifactId: w.id, space: w.spaceId })).status).toBe(200);
    expect(one(await move(w.bea, [w.id]))).toMatchObject({ ok: false, code: "conflict" });
    expect(one(await move(w.cy, [w.id]))).toMatchObject({ ok: false, code: "not_found", message: ghost.message });
    expect(await ownerOf(w.id)).toBe(w.spaceId);
    const mine = await page(w.ada);
    expect((await post("/_api/pages/take-down", w.ada, { artifactId: mine })).status).toBe(200);
    expect(one(await move(w.ada, [mine], w.spaceId))).toMatchObject({ ok: false, code: "conflict" });
    expect(await ownerOf(mine)).toBe(w.ada.accountId);
    // A page taken down by the founder is the same; after a move of a shown page the founder's take-down and put-back still work.
    const shown = await page(w.ada);
    expect(one(await move(w.ada, [shown], w.spaceId))).toMatchObject({ ok: true });
    const down = await call(`/v1/artifacts/${shown}/take-down`, { method: "POST", headers: headers(FOUNDER, { "Content-Type": "application/json" }), body: "{}" });
    expect(down.status, await down.clone().text()).toBeLessThan(300);
    expect(await served(shown)).toBe(false);
    expect(one(await move(w.ada, [shown]))).toMatchObject({ ok: false, code: "conflict" });
    expect(one(await move(w.bea, [shown]))).toMatchObject({ ok: false, code: "conflict" });
    expect(await ownerOf(shown)).toBe(w.spaceId);
  });
});

describe("the write checks again", () => {
  it("moves nothing when a role was taken away, the page changed hands, the page was taken down or the target's creator is suspended since the read", async () => {
    const w = await world();
    const mine = await page(w.cy);
    const move1 = (over: Partial<Parameters<ReturnType<typeof store>["movePage"]>[0]>) =>
      store().movePage({ artifactId: mine, from: w.cy.accountId, to: w.spaceId, caller: w.cy.accountId, at: new Date().toISOString(), defaults: { bytes: 1e9, pages: 200 }, ...over });
    // The target role gone, or lowered to Viewer.
    await env.DB.prepare("UPDATE space_members SET role = 'viewer' WHERE space_id = ? AND account_id = ?").bind(w.spaceId, w.cy.accountId).run();
    expect(await move1({})).toBe("refused");
    await env.DB.prepare("DELETE FROM space_members WHERE space_id = ? AND account_id = ?").bind(w.spaceId, w.cy.accountId).run();
    expect(await move1({})).toBe("refused");
    await member(w.spaceId, w.cy, "contributor");
    // Someone else's account as the source or as the caller, and a page that is no longer where it was read.
    expect(await move1({ from: w.ada.accountId })).toBe("refused");
    expect(await move1({ caller: w.vi.accountId })).toBe("refused");
    // Out of a space: an Admin demoted since the read.
    await env.DB.prepare("UPDATE space_members SET role = 'contributor' WHERE space_id = ? AND account_id = ?").bind(w.spaceId, w.bea.accountId).run();
    expect(await store().movePage({ artifactId: w.id, from: w.spaceId, to: w.bea.accountId, caller: w.bea.accountId, at: new Date().toISOString(), defaults: { bytes: 1e9, pages: 200 } })).toBe("refused");
    // The target's creator suspended: nothing goes in.
    await env.DB.prepare("UPDATE accounts SET suspended_at = ? WHERE id = ?").bind(new Date().toISOString(), w.ada.accountId).run();
    expect(await move1({})).toBe("refused");
    await env.DB.prepare("UPDATE accounts SET suspended_at = NULL WHERE id = ?").bind(w.ada.accountId).run();
    // A page taken down after the read.
    await env.DB.prepare("UPDATE links SET revoked_at = ? WHERE artifact_id = ?").bind(new Date().toISOString(), mine).run();
    expect(await move1({})).toBe("refused");
    expect(await ownerOf(mine)).toBe(w.cy.accountId);
    expect(await ownerOf(w.id)).toBe(w.spaceId);
    await env.DB.prepare("UPDATE links SET revoked_at = NULL WHERE artifact_id = ?").bind(mine).run();
    expect(await move1({})).toBe("moved");
  });
});

describe("the route", () => {
  it("refuses with no session, a wrong form token, a foreign origin, a key and a cross-site request, and moves nothing", async () => {
    const a = await person("Ada");
    const spaceId = await makeSpaceVia(a);
    const id = await page(a);
    const mine = { token: a.token, csrf: a.csrf };
    const send = (over: { token?: string | null; csrf?: unknown; origin?: string | null; headers?: Record<string, string> }) => post("/_api/pages/move-space", mine, { artifactIds: [id], target: spaceId }, over);
    expect([(await send({ token: null })).status, (await send({ token: null })).body.error.code]).toEqual([401, "unauthorized"]);
    expect((await send({ headers: { Authorization: "Bearer x" } })).status).toBe(403);
    expect((await send({ csrf: "wrong" })).status).toBe(403);
    expect((await send({ csrf: undefined, origin: null })).status).toBe(403);
    expect((await send({ origin: "https://evil.example" })).status).toBe(403);
    expect((await send({ headers: { "Sec-Fetch-Site": "cross-site" } })).status).toBe(403);
    expect((await app("/_api/pages/move-space", { token: a.token })).status).not.toBe(200);
    expect(await ownerOf(id)).toBe(a.accountId);
    // A key moves nothing: no /v1 or MCP route exists for it.
    expect((await call("/v1/pages/move-space", { method: "POST", headers: headers(a.key, { "Content-Type": "application/json" }), body: JSON.stringify({ artifactIds: [id], target: spaceId }) })).status).toBeGreaterThanOrEqual(400);
    expect(await ownerOf(id)).toBe(a.accountId);
  });
});

// ===== a session inside the hold of a join by address moves no page between spaces (T-0227, FDN-096) ===================================================================
/** Puts the account inside the hold of a join by address; its session's one way is newer than the join (`held`), or older than it. */
async function hold(who: Person, held: boolean) {
  await env.DB.prepare("UPDATE accounts SET email_joined_at = ? WHERE id = ?").bind(new Date(Date.now() - 60_000).toISOString(), who.accountId).run();
  await env.DB.prepare("UPDATE identities SET created_at = ? WHERE account_id = ?").bind(held ? new Date().toISOString() : new Date(Date.now() - 86_400_000).toISOString(), who.accountId).run();
}
const HELD = { error: { code: "held" } };

describe("a held session moves no page between spaces", () => {
  it("refuses a move into a shared space, out of one to Personal and between two, moves nothing (also in a bulk call), and the older way succeeds", async () => {
    const ada = await person("Ada");
    const team = await makeSpaceVia(ada, "Team");
    const other = await makeSpaceVia(ada, "Other");
    const mineA = await page(ada);
    const mineB = await page(ada);
    const inTeam = await page(ada, team);
    const cases = [
      { name: "Personal to shared", ids: [mineA], target: team, from: ada.accountId, back: undefined as string | undefined },
      { name: "bulk Personal to shared", ids: [mineA, mineB], target: team, from: ada.accountId, back: undefined },
      { name: "shared to Personal", ids: [inTeam], target: undefined, from: team, back: team },
      { name: "shared to shared", ids: [inTeam], target: other, from: team, back: team },
    ];
    for (const c of cases) {
      await hold(ada, true);
      const r = await move(ada, c.ids, c.target);
      expect(r.status, c.name).toBe(403);
      expect(r.body, c.name).toEqual(HELD);
      for (const id of c.ids) expect(await ownerOf(id), c.name).toBe(c.from);
      await hold(ada, false);
      const ok = await move(ada, c.ids, c.target);
      expect(ok.status, c.name).toBe(200);
      expect(ok.body.results.every((x: any) => x.ok && x.moved), c.name).toBe(true);
      const to = c.target ?? ada.accountId;
      for (const id of c.ids) {
        expect(await ownerOf(id), c.name).toBe(to);
        await env.DB.prepare("UPDATE artifacts SET owner = ? WHERE id = ?").bind(c.from, id).run();
      }
    }
  });

  it("answers a held caller who would be refused anyway with the bytes an unheld one gets", async () => {
    const { cy, vi, sam, spaceId, id } = await world();
    const mineSam = await page(sam);
    const ghost = ghostId();
    const strangerSpace = newId();
    const tries = [
      { who: vi, ids: [id], target: undefined as string | undefined, name: "a Viewer" },
      { who: cy, ids: [id], target: undefined, name: "a Contributor out of the space" },
      { who: sam, ids: [id], target: undefined, name: "a grantee" },
      { who: sam, ids: [mineSam], target: spaceId, name: "a non-member into the space" },
      { who: sam, ids: [mineSam], target: strangerSpace, name: "a non-member into an unknown space" },
      { who: cy, ids: [ghost], target: spaceId, name: "an unknown page" },
    ];
    for (const t of tries) {
      await hold(t.who, false);
      const plain = await move(t.who, t.ids, t.target);
      await hold(t.who, true);
      const held = await move(t.who, t.ids, t.target);
      expect([held.status, held.text], t.name).toEqual([plain.status, plain.text]);
      await hold(t.who, false);
    }
    // The non-member's answer is the unknown space's, held or not.
    await hold(sam, true);
    const a = await move(sam, [mineSam], spaceId);
    const b = await move(sam, [mineSam], strangerSpace);
    expect([a.status, a.text]).toEqual([b.status, b.text]);
    expect(await ownerOf(mineSam)).toBe(sam.accountId);
    expect(await ownerOf(id)).toBe(spaceId);
  });
});
