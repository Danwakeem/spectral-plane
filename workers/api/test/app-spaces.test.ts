// Spaces S2 (T-0210, R-0026): making and listing shared spaces, and a space's pages and folders, through the app's own /_api/ routes. Rows of members are put in by hand (nothing
// invites yet); the spaces themselves are made by the route. One group for each point of the task's threat model:
//   a person who is not a member gets the one unknown answer for a space, its pages and its folders (byte for byte the answer for an id that does not exist);
//   role by role (Viewer, Contributor, Admin) on every route, a page that is not shown answering as unknown to all but an Admin (B1); nothing crosses from one space to another or from
//   the personal space; the personal space is as it was and has no members; the caps on making a space hold under two requests at once; limits count against the space;
//   no account id or sign-in name of another member is ever returned.
import { acceptInvite, readInvite, readSession, setDisplayName, signIn, type PersonContext } from "@spectral/core";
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

// ===== 1. the flow of the first acceptance criterion ====================================================================================================
describe("a person makes a space and works in it", () => {
  it("makes it, sees it as admin, makes a folder, copies a template in (private, in the space), files and pins the page; the personal lists do not change", async () => {
    const a = await person("Ada");
    const own = await post("/_api/templates/copy", a, { templateId: "board", visibility: "restricted" });
    expect(own.status, own.text).toBe(200);
    const personalBefore = JSON.stringify([(await get("/_api/pages", a)).body, (await get("/_api/folders", a)).body]);

    expect(await spaces(a)).toEqual([]);
    const spaceId = await makeSpaceVia(a, "  Studio  ");
    expect(await spaces(a)).toEqual([{ id: spaceId, name: "Studio", role: "admin", publicPages: true }]);
    expect((await env.DB.prepare("SELECT created_by, public_pages FROM spaces WHERE id = ?").bind(spaceId).first())).toEqual({ created_by: a.accountId, public_pages: 1 });
    expect(spaceId).not.toBe(a.accountId);

    const folder = await folderOf(a, spaceId, "Plans");
    // The person's own new pages setting is public; a page in a space still starts private to it.
    expect((await post("/_api/account/new-pages", a, { newPages: "public" })).status).toBe(200);
    const copied = await post("/_api/templates/copy", a, { templateId: "board", space: spaceId });
    expect(copied.status, copied.text).toBe(200);
    expect(copied.body).toMatchObject({ visibility: "restricted", visitorsCanChange: false, viewUrl: null });
    const id = copied.body.artifactId as string;
    expect(await ownerOf(id)).toBe(spaceId);
    expect(await visibilityOf(id)).toBe("restricted");
    // A public request in a space is refused, and a restricted one is the same as none.
    const refused = await post("/_api/templates/copy", a, { templateId: "board", visibility: "public", space: spaceId });
    expect([refused.status, refused.body.error.code]).toEqual([400, "invalid_request"]);
    expect((await post("/_api/templates/copy", a, { templateId: "board", visibility: "restricted", space: spaceId })).status).toBe(200);

    const filed = await post("/_api/folders/move", a, { space: spaceId, to: folder, pageIds: [id] });
    expect(filed.status, filed.text).toBe(200);
    expect(await filedIn(id, spaceId)).toBe(folder);
    expect((await post("/_api/pages/pin", a, { space: spaceId, artifactId: id, pinned: true })).status).toBe(200);
    expect(await pinRows(id)).toEqual([a.accountId]);

    const listed = await get(`/_api/pages?space=${spaceId}`, a);
    expect(listed.status).toBe(200);
    expect(listed.body.pages).toHaveLength(2);
    expect(listed.body.pages.find((p: any) => p.id === id)).toMatchObject({ folderId: folder, visibility: "restricted" });
    expect(listed.body.pages.find((p: any) => p.id === id).pinnedAt).not.toBeNull();
    expect((await get(`/_api/folders?space=${spaceId}`, a)).body.folders).toMatchObject([{ id: folder, name: "Plans", pages: 1, folders: 0 }]);
    const read = await get(`/_api/pages/${id}?space=${spaceId}`, a);
    expect(read.body).toMatchObject({ id, role: "manage", folderId: folder, visibility: "restricted" });
    // Opened with no space named, the person's role on it is the same.
    expect((await get(`/_api/pages/${id}`, a)).body).toMatchObject({ id, role: "manage", folderId: folder });

    // The personal lists are what they were.
    expect(JSON.stringify([(await get("/_api/pages", a)).body, (await get("/_api/folders", a)).body])).toBe(personalBefore);
    // The new pages stay out of the personal account's allowance, and are in the space's.
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM artifacts WHERE owner = ?").bind(a.accountId).first<{ n: number }>())!.n).toBe(1);
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM artifacts WHERE owner = ?").bind(spaceId).first<{ n: number }>())!.n).toBe(2);
  });

  it("refuses names a folder's name refuses, in words that say space, and takes names that repeat", async () => {
    const a = await person("Ada");
    for (const bad of ["", "   ", "x".repeat(61), "a\nb", "a\u200bb", 5, null, undefined]) {
      const r = await post("/_api/spaces/make", a, { name: bad });
      expect([r.status, r.body.error.code], JSON.stringify(bad)).toEqual([400, "invalid_request"]);
    }
    expect((await post("/_api/spaces/make", a, { name: "x".repeat(61) })).body.error.message).toBe("a space name is 1 to 60 characters");
    await makeSpaceVia(a, "Same");
    await makeSpaceVia(a, "same");
    expect((await spaces(a)).map((s) => s.name).sort()).toEqual(["Same", "same"]);
    const markup = await post("/_api/spaces/make", a, { name: `<b onclick=1>&"` });
    expect(markup.body.space.name).toBe(`<b onclick=1>&"`);
  });

  it("refuses with no session, a wrong form token, a foreign origin, a key and a cross-site request, on every new route, and makes nothing", async () => {
    const a = await person("Ada");
    const s = await makeSpaceVia(a);
    const before = await count("spaces");
    const routes: Array<[string, string, Record<string, unknown>]> = [
      ["GET", "/_api/spaces", {}],
      ["POST", "/_api/spaces/make", { name: "Nope" }],
      ["GET", `/_api/pages?space=${s}`, {}],
      ["GET", `/_api/folders?space=${s}`, {}],
      ["POST", "/_api/folders/make", { name: "F", space: s }],
      ["POST", "/_api/templates/copy", { templateId: "board", space: s }],
      ["POST", "/_api/pages/pin", { artifactId: newId(), pinned: true, space: s }],
    ];
    for (const [method, path, fields] of routes) {
      const mine = { token: a.token, csrf: a.csrf };
      const send = (over: { token?: string | null; csrf?: unknown; origin?: string | null; headers?: Record<string, string> }) =>
        method === "GET" ? app(path, { token: over.token === undefined ? a.token : over.token, headers: over.headers }).then(said) : post(path, mine, fields, over);
      const none = await send({ token: null });
      expect([none.status, none.body.error.code], path).toEqual([401, "unauthorized"]);
      expect((await send({ headers: { Authorization: "Bearer x" } })).status, path).toBe(403);
      if (method === "POST") {
        expect((await send({ csrf: "wrong" })).status, path).toBe(403);
        expect((await send({ csrf: undefined, origin: null })).status, path).toBe(403);
        expect((await send({ origin: "https://evil.example" })).status, path).toBe(403);
        expect((await send({ headers: { "Sec-Fetch-Site": "cross-site" } })).status, path).toBe(403);
      }
    }
    expect(await count("spaces")).toBe(before);
  });
});

// ===== 2. the caps on making a space ====================================================================================================================
describe("making a space is capped", () => {
  it("refuses the fourth in words that say the limit, allows it once the account's limit is raised, and counts only spaces the person made", async () => {
    const a = await person("Ada");
    const b = await person("Bo");
    for (let i = 0; i < 3; i++) await makeSpaceVia(a, `S${i}`);
    const fourth = await post("/_api/spaces/make", a, { name: "S3" });
    expect([fourth.status, fourth.body.error.code]).toEqual([429, "limit_reached"]);
    expect(fourth.body.error.message).toBe("you have made 3 spaces your account may make, so nothing was made");
    expect(await count("spaces")).toBe(3);
    // Another person's spaces they belong to do not use up the allowance of making, and being added to one is not making one.
    const bs = await makeSpaceRow(b);
    await member(bs, a, "contributor");
    expect((await post("/_api/spaces/make", a, { name: "S3" })).status).toBe(429);
    expect((await post("/_api/spaces/make", b, { name: "B2" })).status).toBe(200);
    // Raised on the account's row: a fourth, then a fifth is refused.
    await env.DB.prepare("UPDATE accounts SET limit_spaces = 4 WHERE id = ?").bind(a.accountId).run();
    expect((await post("/_api/spaces/make", a, { name: "S3" })).status).toBe(200);
    const fifth = await post("/_api/spaces/make", a, { name: "S4" });
    expect(fifth.body.error.message).toBe("you have made 4 spaces your account may make, so nothing was made");
    // Lowering it below what was made makes no more, and takes nothing away.
    await env.DB.prepare("UPDATE accounts SET limit_spaces = 1 WHERE id = ?").bind(a.accountId).run();
    expect((await post("/_api/spaces/make", a, { name: "S5" })).status).toBe(429);
    expect((await spaces(a)).filter((s) => s.role === "admin")).toHaveLength(4);
  });

  it("lets two requests made at once pass the cap once", async () => {
    const a = await person("Ada");
    await makeSpaceVia(a, "S0");
    await makeSpaceVia(a, "S1");
    const results = await Promise.all([1, 2, 3, 4].map((n) => post("/_api/spaces/make", a, { name: `Race ${n}` })));
    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    expect(results.filter((r) => r.status === 429)).toHaveLength(3);
    expect(await count("spaces")).toBe(3);
    // Each space has its creator as its one admin: no space without one, none with two.
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM spaces WHERE (SELECT COUNT(*) FROM space_members WHERE space_id = spaces.id AND role = 'admin') <> 1").first<{ n: number }>())!.n).toBe(0);
  });

  it("refuses a person who belongs to 20 spaces already, in words that say so", async () => {
    const a = await person("Ada");
    const b = await person("Bo");
    for (let i = 0; i < 20; i++) await member(await makeSpaceRow(b), a, "viewer");
    const r = await post("/_api/spaces/make", a, { name: "One too many" });
    expect([r.status, r.body.error.code, r.body.error.message]).toEqual([429, "limit_reached", "you belong to 20 spaces, the most there can be, so nothing was made"]);
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM spaces WHERE created_by = ?").bind(a.accountId).first<{ n: number }>())!.n).toBe(0);
  });

  it("never takes an account's id for a space: the write refuses it, and a space row that has an account's id gives nobody anything", async () => {
    const a = await person("Ada");
    const eve = await person("Eve");
    const made = await store().createSpace({ id: a.accountId, name: "Not a space", createdBy: a.accountId, at: new Date().toISOString(), max: { created: 3, member: 20 } });
    expect(made.kind).toBe("refused");
    expect(await count("spaces")).toBe(0);
    // Rows put in by hand with an account's id (S1's rule, kept): the personal space has no members, so naming it is the unknown answer, for its own person too.
    await env.DB.prepare("INSERT INTO spaces (id, name, created_by, created_at) VALUES (?, 'Collides', ?, ?)").bind(a.accountId, eve.accountId, new Date().toISOString()).run();
    await member(a.accountId, eve, "admin");
    for (const who of [eve, a]) {
      for (const run of [
        (space: string) => get(`/_api/pages?space=${space}`, who),
        (space: string) => get(`/_api/folders?space=${space}`, who),
        (space: string) => post("/_api/folders/make", who, { name: "Mine", space }),
        (space: string) => post("/_api/templates/copy", who, { templateId: "board", space }),
      ]) {
        const [named, unknown] = [await run(a.accountId), await run(newId())];
        expect([named.status, named.text]).toEqual([404, unknown.text]);
      }
    }
    expect(await spaces(eve)).toEqual([]);
    expect(await count("folders")).toBe(0);
  });
});

// ===== 3. role by role ======================================================================================================================================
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
  const folder = await folderOf(ada, spaceId, "Plans");
  const id = await page(ada, spaceId);
  return { ada, bea, cy, vi, sam, spaceId, folder, id };
}

/** The same request, for an id that does not exist, as the caller that must not tell. */
const refusedLike = (r: Said, unknown: Said) => expect([r.status, r.text]).toEqual([unknown.status, unknown.text]);

describe("a person who is not a member", () => {
  it("gets the one unknown answer for a space, its pages and its folders, whether or not they exist", async () => {
    const w = await world();
    const ghost = newId();
    const ghostPage = newId();
    const ghostFolder = newId();
    const ask = (spaceId: string, pageId: string, folderId: string) => [
      () => seen(get(`/_api/pages?space=${spaceId}`, w.sam)),
      () => seen(get(`/_api/folders?space=${spaceId}`, w.sam)),
      () => seen(get(`/_api/pages/${pageId}?space=${spaceId}`, w.sam)),
      () => seen(post("/_api/folders/make", w.sam, { name: "X", space: spaceId })),
      () => seen(post("/_api/folders/make", w.sam, { name: "X", space: spaceId, parentId: folderId })),
      () => seen(post("/_api/folders/rename", w.sam, { folderId, name: "Y", space: spaceId })),
      () => seen(post("/_api/folders/delete", w.sam, { folderId, space: spaceId })),
      () => seen(post("/_api/folders/move", w.sam, { pageIds: [pageId], to: folderId, space: spaceId })),
      () => seen(post("/_api/folders/move", w.sam, { folderIds: [folderId], to: null, space: spaceId })),
      () => seen(post("/_api/templates/copy", w.sam, { templateId: "board", space: spaceId })),
      () => seen(post("/_api/pages/pin", w.sam, { artifactId: pageId, pinned: true, space: spaceId })),
      () => seen(post("/_api/pages/visibility", w.sam, { artifactId: pageId, visibility: "public", space: spaceId })),
      () => seen(post("/_api/pages/visibility", w.sam, { artifactId: pageId, visitorsCanChange: true, space: spaceId })),
      () => seen(post("/_api/pages/take-down", w.sam, { artifactId: pageId, space: spaceId })),
    ];
    const real = ask(w.spaceId, w.id, w.folder);
    const fake = ask(ghost, ghostPage, ghostFolder);
    for (const [n, call] of real.entries()) {
      const [r, f] = [await call(), await fake[n]!()];
      // Page and folder routes with no space on the real ids: the same answer as the fake ones too (the id is not the person's).
      expect([r.status, r.text], `route ${n}`).toEqual([f.status, f.text]);
    }
    // No change at all: no folder, no pin, nothing filed, the page still the space's and private.
    expect(await count("folders")).toBe(1);
    expect(await pinRows(w.id)).toEqual([]);
    expect(await visibilityOf(w.id)).toBe("restricted");
    expect(await liveOf(w.id)).toBe(true);
    // The bulk bar answers per page, with the page's id as sent: the same code for a space's page as for one that does not exist.
    const bulkReal = await seen(post("/_api/pages/bulk", w.sam, { action: "pin", items: [{ artifactId: w.id }], space: w.spaceId }));
    const bulkFake = await post("/_api/pages/bulk", w.sam, { action: "pin", items: [{ artifactId: ghostPage }], space: ghost });
    expect([bulkReal.body.results[0].code, bulkFake.body.results[0].code]).toEqual(["not_found", "not_found"]);
    // With no space named, a space's page and folder are as unknown as any other person's.
    const noSpace = [
      await seen(get(`/_api/pages/${w.id}`, w.sam)),
      await seen(post("/_api/pages/pin", w.sam, { artifactId: w.id, pinned: true })),
      await seen(post("/_api/folders/rename", w.sam, { folderId: w.folder, name: "Z" })),
      await seen(post("/_api/folders/move", w.sam, { pageIds: [w.id], to: null })),
    ];
    const noSpaceGhost = [
      await get(`/_api/pages/${ghostPage}`, w.sam),
      await post("/_api/pages/pin", w.sam, { artifactId: ghostPage, pinned: true }),
      await post("/_api/folders/rename", w.sam, { folderId: ghostFolder, name: "Z" }),
      await post("/_api/folders/move", w.sam, { pageIds: [ghostPage], to: null }),
    ];
    for (const [n, r] of noSpace.entries()) expect([r.status, r.text]).toEqual([noSpaceGhost[n]!.status, noSpaceGhost[n]!.text]);
    expect(await spaces(w.sam)).toEqual([]);
    // Not in the person's own list, and not in "shared with me".
    expect((await get("/_api/pages", w.sam)).body.pages).toEqual([]);
    expect((await get("/_api/pages?scope=shared", w.sam)).body.pages).toEqual([]);
    // A space and a space-less request together with scope=shared is not a request at all.
    expect((await get(`/_api/pages?scope=shared&space=${w.spaceId}`, w.ada)).status).toBe(400);
  });
});

describe("role by role", () => {
  it("lists, reads, makes folders, files, copies, pins and changes visibility as each role may, and answers every refusal as unknown", async () => {
    const w = await world();
    // Read: every member.
    for (const who of [w.ada, w.bea, w.cy, w.vi]) {
      expect((await seen(get(`/_api/pages?space=${w.spaceId}`, who))).body.pages.map((p: any) => p.id)).toEqual([w.id]);
      expect((await seen(get(`/_api/folders?space=${w.spaceId}`, who))).body.folders.map((f: any) => f.id)).toEqual([w.folder]);
      const one = await seen(get(`/_api/pages/${w.id}?space=${w.spaceId}`, who));
      expect(one.status).toBe(200);
      expect(one.body.role).toBe(who === w.ada || who === w.bea ? "manage" : who === w.cy ? "edit" : "view");
      expect(one.body.ownerName).toBeNull();
    }
    expect((await get(`/_api/spaces`, w.vi)).body.spaces).toEqual([{ id: w.spaceId, name: "Team", role: "viewer", publicPages: true }]);
    expect((await get(`/_api/spaces`, w.cy)).body.spaces[0].role).toBe("contributor");
    expect((await get(`/_api/spaces`, w.bea)).body.spaces[0].role).toBe("admin");

    // Pin: every member, each their own.
    for (const who of [w.vi, w.cy, w.bea]) expect((await seen(post("/_api/pages/pin", who, { artifactId: w.id, pinned: true, space: w.spaceId }))).status).toBe(200);
    expect((await pinRows(w.id)).sort()).toEqual([w.bea.accountId, w.cy.accountId, w.vi.accountId].sort());
    // A pin is the person's: Vi's list shows Vi's, and Ada's shows none.
    expect((await get(`/_api/pages?space=${w.spaceId}`, w.vi)).body.pages[0].pinnedAt).not.toBeNull();
    expect((await get(`/_api/pages?space=${w.spaceId}`, w.ada)).body.pages[0].pinnedAt).toBeNull();
    expect((await seen(post("/_api/pages/pin", w.vi, { artifactId: w.id, pinned: false, space: w.spaceId }))).status).toBe(200);
    expect(await pinRows(w.id)).not.toContain(w.vi.accountId);

    // Folders and filing: Contributor and Admin; a Viewer is told what a stranger is.
    const stranger = await get(`/_api/pages?space=${newId()}`, w.sam);
    const viewerMake = await seen(post("/_api/folders/make", w.vi, { name: "Nope", space: w.spaceId }));
    refusedLike(viewerMake, stranger);
    refusedLike(await seen(post("/_api/folders/rename", w.vi, { folderId: w.folder, name: "Nope", space: w.spaceId })), stranger);
    refusedLike(await seen(post("/_api/folders/delete", w.vi, { folderId: w.folder, space: w.spaceId })), stranger);
    refusedLike(await seen(post("/_api/folders/move", w.vi, { pageIds: [w.id], to: w.folder, space: w.spaceId })), stranger);
    refusedLike(await seen(post("/_api/templates/copy", w.vi, { templateId: "board", space: w.spaceId })), stranger);
    expect(await count("folders")).toBe(1);
    expect(await filedIn(w.id, w.spaceId)).toBeNull();
    expect((await count("artifacts"))).toBe(1);

    const cyFolder = await folderOf(w.cy, w.spaceId, "Cy's");
    expect((await seen(post("/_api/folders/rename", w.cy, { folderId: cyFolder, name: "Cy's too", space: w.spaceId }))).status).toBe(200);
    expect((await seen(post("/_api/folders/move", w.cy, { pageIds: [w.id], to: cyFolder, space: w.spaceId }))).status).toBe(200);
    expect(await filedIn(w.id, w.spaceId)).toBe(cyFolder);
    expect((await seen(post("/_api/folders/move", w.bea, { pageIds: [w.id], to: null, space: w.spaceId }))).status).toBe(200);
    expect(await filedIn(w.id, w.spaceId)).toBeNull();
    expect((await seen(post("/_api/folders/delete", w.cy, { folderId: cyFolder, space: w.spaceId }))).status).toBe(200);
    const copied = await seen(post("/_api/templates/copy", w.cy, { templateId: "board", space: w.spaceId }));
    expect(copied.status, copied.text).toBe(200);
    expect(await ownerOf(copied.body.artifactId)).toBe(w.spaceId);
    expect(await visibilityOf(copied.body.artifactId)).toBe("restricted");

    // Visibility: Contributor and Admin (the space allows public pages); a Viewer and a stranger are told the page is unknown.
    const unknownVisibility = await post("/_api/pages/visibility", w.vi, { artifactId: newId(), visibility: "public", space: w.spaceId });
    refusedLike(await seen(post("/_api/pages/visibility", w.vi, { artifactId: w.id, visibility: "public", space: w.spaceId })), unknownVisibility);
    expect(await visibilityOf(w.id)).toBe("restricted");
    expect((await seen(post("/_api/pages/visibility", w.cy, { artifactId: w.id, visibility: "public", space: w.spaceId }))).status).toBe(200);
    expect(await visibilityOf(w.id)).toBeNull();
    refusedLike(await seen(post("/_api/pages/visibility", w.vi, { artifactId: w.id, visitorsCanChange: true, space: w.spaceId })), await post("/_api/pages/visibility", w.vi, { artifactId: newId(), visitorsCanChange: true, space: w.spaceId }));
    expect((await env.DB.prepare("SELECT visitor_edits AS v FROM artifacts WHERE id = ?").bind(w.id).first<{ v: string | null }>())!.v).toBeNull();
    expect((await seen(post("/_api/pages/visibility", w.cy, { artifactId: w.id, visitorsCanChange: true, space: w.spaceId }))).status).toBe(200);
    expect((await env.DB.prepare("SELECT visitor_edits AS v FROM artifacts WHERE id = ?").bind(w.id).first<{ v: string | null }>())!.v).toBe("on");
    // The same through the bulk bar: a Viewer's "private" is the unknown answer for that page, a Contributor's is done.
    const bulkViewer = await seen(post("/_api/pages/bulk", w.vi, { action: "private", items: [{ artifactId: w.id }], space: w.spaceId }));
    const bulkGhost = await post("/_api/pages/bulk", w.vi, { action: "private", items: [{ artifactId: newId() }], space: w.spaceId });
    expect(bulkViewer.body.results[0]).toEqual({ artifactId: w.id, ok: false, code: "not_found" });
    expect(bulkGhost.body.results[0].code).toBe("not_found");
    expect(await visibilityOf(w.id)).toBeNull();
    expect((await seen(post("/_api/pages/bulk", w.cy, { action: "private", items: [{ artifactId: w.id }], space: w.spaceId }))).body.results).toEqual([{ artifactId: w.id, ok: true }]);
    expect(await visibilityOf(w.id)).toBe("restricted");

    // Archive and put back: an Admin; a Contributor and a Viewer get the page's unknown answer, and nothing changes.
    for (const who of [w.cy, w.vi]) {
      refusedLike(await seen(post("/_api/pages/take-down", who, { artifactId: w.id, space: w.spaceId })), await post("/_api/pages/take-down", who, { artifactId: newId(), space: w.spaceId }));
      refusedLike(await seen(post("/_api/pages/take-down", who, { artifactId: w.id })), await post("/_api/pages/take-down", who, { artifactId: newId() }));
    }
    expect(await liveOf(w.id)).toBe(true);
    expect((await seen(post("/_api/pages/take-down", w.bea, { artifactId: w.id, space: w.spaceId }))).status).toBe(200);
    expect(await liveOf(w.id)).toBe(false);
    const listedByAdmin = (await get(`/_api/pages?space=${w.spaceId}`, w.bea)).body.pages.find((p: any) => p.id === w.id);
    expect(listedByAdmin).toMatchObject({ state: "archived" });
    expect(listedByAdmin.putBackId).not.toBeNull();
    for (const who of [w.cy, w.vi]) {
      refusedLike(await seen(post("/_api/pages/put-back", who, { artifactId: w.id, takedownId: String(listedByAdmin.putBackId), space: w.spaceId })), await post("/_api/pages/put-back", who, { artifactId: newId(), takedownId: "1", space: w.spaceId }));
    }
    expect(await liveOf(w.id)).toBe(false);

    // While it is archived, a Contributor and a Viewer are shown nothing of it: not in the list, not read, not pinned, not filed, not made public, not counted in a folder (B1).
    const gone = await get(`/_api/pages/${newId()}`, w.cy);
    for (const who of [w.cy, w.vi]) {
      expect((await seen(get(`/_api/pages?space=${w.spaceId}`, who))).body.pages.map((p: any) => p.id)).toEqual([copied.body.artifactId]);
      refusedLike(await seen(get(`/_api/pages/${w.id}?space=${w.spaceId}`, who)), gone);
      refusedLike(await seen(post("/_api/pages/pin", who, { artifactId: w.id, pinned: true, space: w.spaceId })), await post("/_api/pages/pin", who, { artifactId: newId(), pinned: true, space: w.spaceId }));
      refusedLike(await seen(post("/_api/pages/visibility", who, { artifactId: w.id, visibility: "public", space: w.spaceId })), await post("/_api/pages/visibility", who, { artifactId: newId(), visibility: "public", space: w.spaceId }));
    }
    refusedLike(await seen(post("/_api/folders/move", w.cy, { pageIds: [w.id], to: w.folder, space: w.spaceId })), await post("/_api/folders/move", w.cy, { pageIds: [newId()], to: w.folder, space: w.spaceId }));
    expect(await filedIn(w.id, w.spaceId)).toBeNull();
    expect(await visibilityOf(w.id)).toBe("restricted");
    // An Admin still manages it: reads it, files it (into a folder, which then counts it for an Admin only), makes it public, and puts it back.
    expect((await seen(get(`/_api/pages/${w.id}?space=${w.spaceId}`, w.bea))).body.role).toBe("manage");
    expect((await seen(post("/_api/folders/move", w.bea, { pageIds: [w.id], to: w.folder, space: w.spaceId }))).status).toBe(200);
    expect((await get(`/_api/folders?space=${w.spaceId}`, w.bea)).body.folders[0].pages).toBe(1);
    for (const who of [w.cy, w.vi]) expect((await get(`/_api/folders?space=${w.spaceId}`, who)).body.folders[0].pages).toBe(0);
    expect((await seen(post("/_api/pages/put-back", w.bea, { artifactId: w.id, takedownId: String(listedByAdmin.putBackId), space: w.spaceId }))).status).toBe(200);
    expect(await liveOf(w.id)).toBe(true);
    for (const who of [w.cy, w.vi]) expect((await get(`/_api/folders?space=${w.spaceId}`, who)).body.folders[0].pages).toBe(1);
  });

  it("holds a founder's take-down: nobody but the founder undoes it, and a Contributor is shown nothing of the page meanwhile", async () => {
    const w = await world();
    const down = await call(`/v1/artifacts/${w.id}/take-down`, { method: "POST", headers: headers(FOUNDER, { "Content-Type": "application/json" }), body: "{}" });
    expect(down.status).toBeLessThan(300);
    const gone = await get(`/_api/pages/${newId()}`, w.cy);
    refusedLike(await get(`/_api/pages/${w.id}?space=${w.spaceId}`, w.cy), gone);
    refusedLike(await post("/_api/pages/visibility", w.cy, { artifactId: w.id, visibility: "public", space: w.spaceId }), await post("/_api/pages/visibility", w.cy, { artifactId: newId(), visibility: "public", space: w.spaceId }));
    expect(await visibilityOf(w.id)).toBe("restricted");
    const listed = (await get(`/_api/pages?space=${w.spaceId}`, w.bea)).body.pages.find((p: any) => p.id === w.id);
    expect(listed).toMatchObject({ state: "removed", putBackId: null });
    const back = await post("/_api/pages/put-back", w.bea, { artifactId: w.id, takedownId: "1", space: w.spaceId });
    expect(back.status).toBe(409);
    expect(await liveOf(w.id)).toBe(false);
  });

  it("serves a space nobody who is not its Admin when its creator is suspended, and an Admin keeps it", async () => {
    const w = await world();
    await env.DB.prepare("UPDATE accounts SET suspended_at = ? WHERE id = ?").bind(new Date().toISOString(), w.ada.accountId).run();
    for (const who of [w.cy, w.vi]) {
      expect(await spaces(who)).toEqual([]);
      refusedLike(await get(`/_api/pages?space=${w.spaceId}`, who), await get(`/_api/pages?space=${newId()}`, who));
      refusedLike(await get(`/_api/folders?space=${w.spaceId}`, who), await get(`/_api/folders?space=${newId()}`, who));
      refusedLike(await post("/_api/folders/make", who, { name: "X", space: w.spaceId }), await post("/_api/folders/make", who, { name: "X", space: newId() }));
    }
    expect((await spaces(w.bea))[0]!.role).toBe("admin");
    expect((await get(`/_api/pages?space=${w.spaceId}`, w.bea)).body.pages.map((p: any) => p.id)).toEqual([w.id]);
  });

  it("shares one page by invite for an Admin, never for a Contributor or a Viewer, and the invite stops working when its maker stops being an Admin", async () => {
    const w = await world();
    const invite = (who: Person, fields: Record<string, unknown> = {}) => post("/_api/pages/access/invite", who, { artifactId: w.id, role: "view", ...fields });
    const ghost = await post("/_api/pages/access/invite", w.cy, { artifactId: newId(), role: "view" });
    for (const who of [w.cy, w.vi, w.sam]) {
      refusedLike(await seen(invite(who)), ghost);
      refusedLike(await seen(get(`/_api/pages/${w.id}/access`, who)), await get(`/_api/pages/${newId()}/access`, who));
      refusedLike(await seen(post("/_api/pages/access/revoke-invite", who, { artifactId: w.id, inviteId: newId() })), await post("/_api/pages/access/revoke-invite", who, { artifactId: newId(), inviteId: newId() }));
      refusedLike(await seen(post("/_api/pages/access/remove", who, { artifactId: w.id, person: "0".repeat(32) })), await post("/_api/pages/access/remove", who, { artifactId: newId(), person: "0".repeat(32) }));
    }
    expect(await count("invites")).toBe(0);
    const made = await seen(invite(w.bea, { role: "edit" }));
    expect(made.status, made.text).toBe(200);
    const secret = /\/invite\/([0-9a-f]{64})$/.exec(made.body.link)![1]!;
    const access = await seen(get(`/_api/pages/${w.id}/access`, w.bea));
    expect(access.body.invites).toHaveLength(1);
    // The invited person (not a member) accepts: a grant on this one page, and nothing in the space.
    expect((await readInvite({ token: w.sam.token, secret }, context())).ok).toBe(true);
    const accepted = await acceptInvite({ token: w.sam.token, csrf: w.sam.csrf, secret }, context());
    expect(accepted.ok && accepted.value).toMatchObject({ outcome: "accepted", artifactId: w.id });
    expect((await get(`/_api/pages/${w.id}`, w.sam)).body.role).toBe("edit");
    expect((await get(`/_api/pages?space=${w.spaceId}`, w.sam)).status).toBe(404);
    // The Admin revokes a live invite and removes the grant they made.
    const second = await invite(w.ada);
    expect(second.status).toBe(200);
    const live = (await get(`/_api/pages/${w.id}/access`, w.ada)).body.invites[0];
    expect((await post("/_api/pages/access/revoke-invite", w.bea, { artifactId: w.id, inviteId: live.inviteId })).status).toBe(200);
    const person = (await get(`/_api/pages/${w.id}/access`, w.bea)).body.people[0].handle;
    expect((await post("/_api/pages/access/remove", w.bea, { artifactId: w.id, person })).status).toBe(200);
    expect((await get(`/_api/pages/${w.id}`, w.sam)).status).toBe(404);
    // An invite whose maker is no longer an Admin of the space is no invite: unusable, and accepting it grants nothing.
    const third = await invite(w.bea);
    const secret3 = /\/invite\/([0-9a-f]{64})$/.exec(third.body.link)![1]!;
    await env.DB.prepare("DELETE FROM space_members WHERE space_id = ? AND account_id = ?").bind(w.spaceId, w.bea.accountId).run();
    expect(await readInvite({ token: w.sam.token, secret: secret3 }, context())).toEqual({ ok: true, value: { kind: "unusable" } });
    const late = await acceptInvite({ token: w.sam.token, csrf: w.sam.csrf, secret: secret3 }, context());
    expect(late.ok).toBe(false);
    expect((await get(`/_api/pages/${w.id}`, w.sam)).status).toBe(404);
    // And the removed Admin's own routes are the unknown answers now.
    refusedLike(await invite(w.bea), ghost);
    // A public page cannot be shared (FDN-086), by an Admin too; and an archived one cannot either.
    expect((await post("/_api/pages/visibility", w.ada, { artifactId: w.id, visibility: "public", space: w.spaceId })).status).toBe(200);
    expect((await invite(w.ada)).body.error.code).toBe("conflict");
    await post("/_api/pages/visibility", w.ada, { artifactId: w.id, visibility: "restricted", space: w.spaceId });
    await post("/_api/pages/take-down", w.ada, { artifactId: w.id });
    expect((await invite(w.ada)).body.error.code).toBe("conflict");
  });

  it("refuses a public page where the space forbids it, for a Contributor and an Admin, and a private page is always allowed", async () => {
    const w = await world();
    await env.DB.prepare("UPDATE spaces SET public_pages = 0 WHERE id = ?").bind(w.spaceId).run();
    for (const who of [w.cy, w.ada]) {
      const r = await post("/_api/pages/visibility", who, { artifactId: w.id, visibility: "public", space: w.spaceId });
      expect([r.status, r.body.error.code]).toEqual([409, "conflict"]);
    }
    expect(await visibilityOf(w.id)).toBe("restricted");
    expect((await post("/_api/pages/visibility", w.cy, { artifactId: w.id, visibility: "restricted", space: w.spaceId })).status).toBe(200);
  });
});

// ===== 4. nothing crosses from one space to another ======================================================================================================
describe("one space, another space and the personal space are kept apart", () => {
  it("refuses a folder or a page of another space, or of the personal space, used with a space's id, and the reverse, and changes nothing", async () => {
    const w = await world();
    // Cy is a Contributor in both spaces, and Ada an Admin of both.
    const other = await makeSpaceVia(w.ada, "Other");
    await member(other, w.cy, "contributor");
    const otherFolder = await folderOf(w.ada, other, "Theirs");
    const otherPage = await page(w.ada, other);
    const cyPage = await page(w.cy);
    const cyFolder = (await post("/_api/folders/make", w.cy, { name: "Mine" })).body.folder.id as string;
    const adaPersonal = await page(w.ada);
    const snapshot = async () => JSON.stringify([
      (await env.DB.prepare("SELECT * FROM folders ORDER BY id").all()).results,
      (await env.DB.prepare("SELECT * FROM page_folders ORDER BY artifact_id").all()).results,
      (await env.DB.prepare("SELECT * FROM page_pins ORDER BY artifact_id, owner").all()).results,
      (await env.DB.prepare("SELECT id, owner, visibility FROM artifacts ORDER BY id").all()).results,
      (await env.DB.prepare("SELECT artifact_id, revoked_at FROM links ORDER BY artifact_id").all()).results,
    ]);
    const before = await snapshot();
    const none = await post("/_api/folders/move", w.cy, { pageIds: [newId()], to: null, space: w.spaceId });
    const noFolder = await post("/_api/folders/make", w.cy, { name: "Z", space: w.spaceId, parentId: newId() });
    const noRename = await post("/_api/folders/rename", w.cy, { folderId: newId(), name: "Z", space: w.spaceId });
    const noDelete = await post("/_api/folders/delete", w.cy, { folderId: newId(), space: w.spaceId });
    const noPin = await post("/_api/pages/pin", w.cy, { artifactId: newId(), pinned: true, space: w.spaceId });
    const noVisibility = await post("/_api/pages/visibility", w.cy, { artifactId: newId(), visibility: "restricted", space: w.spaceId });
    const noRead = await get(`/_api/pages/${newId()}?space=${w.spaceId}`, w.cy);
    const noDown = await post("/_api/pages/take-down", w.ada, { artifactId: newId(), space: w.spaceId });
    // A page of the other space, named with this space.
    refusedLike(await post("/_api/folders/move", w.cy, { pageIds: [otherPage], to: w.folder, space: w.spaceId }), none);
    refusedLike(await post("/_api/folders/move", w.cy, { pageIds: [w.id], to: otherFolder, space: w.spaceId }), noFolder.status === 404 ? await post("/_api/folders/move", w.cy, { pageIds: [w.id], to: newId(), space: w.spaceId }) : none);
    refusedLike(await post("/_api/folders/move", w.cy, { folderIds: [otherFolder], to: null, space: w.spaceId }), none);
    refusedLike(await post("/_api/folders/make", w.cy, { name: "Z", space: w.spaceId, parentId: otherFolder }), noFolder);
    refusedLike(await post("/_api/folders/rename", w.cy, { folderId: otherFolder, name: "Z", space: w.spaceId }), noRename);
    refusedLike(await post("/_api/folders/delete", w.cy, { folderId: otherFolder, space: w.spaceId }), noDelete);
    refusedLike(await post("/_api/pages/pin", w.cy, { artifactId: otherPage, pinned: true, space: w.spaceId }), noPin);
    refusedLike(await post("/_api/pages/visibility", w.cy, { artifactId: otherPage, visibility: "public", space: w.spaceId }), noVisibility);
    refusedLike(await get(`/_api/pages/${otherPage}?space=${w.spaceId}`, w.cy), noRead);
    refusedLike(await post("/_api/pages/take-down", w.ada, { artifactId: otherPage, space: w.spaceId }), noDown);
    expect((await post("/_api/pages/bulk", w.ada, { action: "archive", items: [{ artifactId: otherPage }], space: w.spaceId })).body.results[0].code).toBe("not_found");
    // The personal space's page and folder, named with a space.
    refusedLike(await post("/_api/folders/move", w.cy, { pageIds: [cyPage], to: w.folder, space: w.spaceId }), none);
    refusedLike(await post("/_api/folders/move", w.cy, { pageIds: [w.id], to: cyFolder, space: w.spaceId }), await post("/_api/folders/move", w.cy, { pageIds: [w.id], to: newId(), space: w.spaceId }));
    refusedLike(await post("/_api/folders/rename", w.cy, { folderId: cyFolder, name: "Z", space: w.spaceId }), noRename);
    refusedLike(await post("/_api/folders/delete", w.cy, { folderId: cyFolder, space: w.spaceId }), noDelete);
    refusedLike(await post("/_api/pages/pin", w.cy, { artifactId: cyPage, pinned: true, space: w.spaceId }), noPin);
    refusedLike(await post("/_api/pages/visibility", w.cy, { artifactId: cyPage, visibility: "public", space: w.spaceId }), noVisibility);
    refusedLike(await get(`/_api/pages/${cyPage}?space=${w.spaceId}`, w.cy), noRead);
    // With a space's own id given as the personal "space" of someone: naming the owner's account is not naming their personal space.
    refusedLike(await get(`/_api/pages?space=${w.cy.accountId}`, w.cy), await get(`/_api/pages?space=${newId()}`, w.cy));
    // The reverse: a space's page or folder, with no space named (the personal space), and the other personal person's page.
    refusedLike(await post("/_api/folders/move", w.cy, { pageIds: [w.id], to: null }), await post("/_api/folders/move", w.cy, { pageIds: [newId()], to: null }));
    refusedLike(await post("/_api/folders/move", w.cy, { pageIds: [cyPage], to: w.folder }), await post("/_api/folders/move", w.cy, { pageIds: [cyPage], to: newId() }));
    refusedLike(await post("/_api/folders/move", w.cy, { folderIds: [w.folder], to: null }), await post("/_api/folders/move", w.cy, { folderIds: [newId()], to: null }));
    refusedLike(await post("/_api/folders/make", w.cy, { name: "Z", parentId: w.folder }), await post("/_api/folders/make", w.cy, { name: "Z", parentId: newId() }));
    refusedLike(await post("/_api/folders/rename", w.cy, { folderId: w.folder, name: "Z" }), await post("/_api/folders/rename", w.cy, { folderId: newId(), name: "Z" }));
    refusedLike(await post("/_api/folders/delete", w.cy, { folderId: w.folder }), await post("/_api/folders/delete", w.cy, { folderId: newId() }));
    // Ada's personal page with her space named is refused for her too, and a personal page with the other space.
    refusedLike(await post("/_api/pages/pin", w.ada, { artifactId: adaPersonal, pinned: true, space: w.spaceId }), noPin);
    refusedLike(await post("/_api/pages/take-down", w.ada, { artifactId: adaPersonal, space: w.spaceId }), noDown);
    expect(await snapshot()).toBe(before);
    // The lists are each their own: Cy's personal list has no space page, a space's list has no other page.
    expect((await get("/_api/pages", w.cy)).body.pages.map((p: any) => p.id)).toEqual([cyPage]);
    expect((await get(`/_api/pages?space=${w.spaceId}`, w.cy)).body.pages.map((p: any) => p.id)).toEqual([w.id]);
    expect((await get(`/_api/pages?space=${other}`, w.cy)).body.pages.map((p: any) => p.id)).toEqual([otherPage]);
    expect((await get("/_api/folders", w.cy)).body.folders.map((f: any) => f.id)).toEqual([cyFolder]);
    expect((await get(`/_api/folders?space=${other}`, w.cy)).body.folders.map((f: any) => f.id)).toEqual([otherFolder]);
  });

  it("keeps the personal space as it was: its own folders, filing, pins and visibility, and a grant's holder still sees nothing of a space", async () => {
    const a = await person("Ada");
    const b = await person("Bo");
    const mine = await page(a);
    const folder = (await post("/_api/folders/make", a, { name: "Home" })).body.folder.id as string;
    expect((await post("/_api/folders/move", a, { pageIds: [mine], to: folder })).status).toBe(200);
    expect((await post("/_api/pages/pin", a, { artifactId: mine, pinned: true })).status).toBe(200);
    expect((await post("/_api/pages/visibility", a, { artifactId: mine, visibility: "public" })).status).toBe(200);
    expect((await get("/_api/pages", a)).body.pages[0]).toMatchObject({ id: mine, folderId: folder, visibility: "public" });
    expect((await get(`/_api/pages/${mine}`, a)).body).toMatchObject({ role: "manage", ownerName: "Ada" });
    // Naming a space for a personal page is the unknown answer, a grant on it changes nothing about that, and the grantee cannot pin or share it.
    await env.DB.prepare("INSERT INTO page_grants (artifact_id, grantee_kind, grantee_id, role, granted_by, created_at) VALUES (?, 'account', ?, 'edit', ?, ?)").bind(mine, b.accountId, a.accountId, new Date().toISOString()).run();
    const unknown = await post("/_api/pages/pin", b, { artifactId: newId(), pinned: true });
    refusedLike(await post("/_api/pages/pin", b, { artifactId: mine, pinned: true }), unknown);
    refusedLike(await post("/_api/pages/visibility", b, { artifactId: mine, visibility: "restricted" }), await post("/_api/pages/visibility", b, { artifactId: newId(), visibility: "restricted" }));
    expect((await get(`/_api/pages/${mine}`, b)).body.role).toBe("edit");
    expect(await visibilityOf(mine)).toBeNull();
    expect(await pinRows(mine)).toEqual([a.accountId]);
  });
});

// ===== 5. limits ========================================================================================================================================
describe("writes in a space count against the space", () => {
  it("counts a copy into a space against the space's pages and says so without a number, while the person's own allowance is untouched and the other way round", async () => {
    const a = await person("Ada");
    const spaceId = await makeSpaceVia(a);
    await env.DB.prepare("UPDATE spaces SET limit_pages = 1 WHERE id = ?").bind(spaceId).run();
    await env.DB.prepare("UPDATE accounts SET limit_pages = 1 WHERE id = ?").bind(a.accountId).run();
    expect((await post("/_api/templates/copy", a, { templateId: "board", space: spaceId })).status).toBe(200);
    const over = await post("/_api/templates/copy", a, { templateId: "board", space: spaceId });
    expect([over.status, over.body.error.code, over.body.error.message]).toEqual([429, "limit_reached", "this space has reached its limit of pages, so nothing was published."]);
    expect(over.text).not.toMatch(/\d/);
    // The person's own one page is not used up by the space's page; the space's rows never change the person's own count.
    expect((await post("/_api/templates/copy", a, { templateId: "board", visibility: "restricted" })).status).toBe(200);
    expect((await post("/_api/templates/copy", a, { templateId: "board", visibility: "restricted" })).body.error.code).toBe("limit_reached");
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM artifacts WHERE owner = ?").bind(spaceId).first<{ n: number }>())!.n).toBe(1);
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM artifacts WHERE owner = ?").bind(a.accountId).first<{ n: number }>())!.n).toBe(1);
    // The space's folders have their own count too.
    for (let i = 0; i < 200; i++) await env.DB.prepare("INSERT INTO folders (id, owner, name, parent_id, created_at) VALUES (?, ?, ?, NULL, ?)").bind(newId(), spaceId, `f${i}`, new Date().toISOString()).run();
    const full = await post("/_api/folders/make", a, { name: "one more", space: spaceId });
    expect([full.status, full.body.error.message]).toEqual([429, "a space may have 200 folders, so nothing was made"]);
    expect((await post("/_api/folders/make", a, { name: "mine" })).status).toBe(200);
  });
});

// ===== 6. what the answers say ===============================================================================================================================
describe("no account id or sign-in name of another member", () => {
  it("is in no answer of any route above", async () => {
    // The answers recorded by the groups above, and one more pass over the member-facing reads.
    const w = await world();
    for (const who of [w.ada, w.bea, w.cy, w.vi, w.sam]) {
      await seen(get("/_api/spaces", who));
      await seen(get(`/_api/pages?space=${w.spaceId}`, who));
      await seen(get(`/_api/folders?space=${w.spaceId}`, who));
      await seen(get(`/_api/pages/${w.id}?space=${w.spaceId}`, who));
      await seen(get(`/_api/pages/${w.id}`, who));
    }
    expect(answers.length).toBeGreaterThan(20);
    for (const text of answers) {
      expect(text).not.toMatch(/login-of-/);
      for (const who of everyone) expect(text.includes(who.accountId), text).toBe(false);
    }
  });
});
