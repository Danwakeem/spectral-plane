// T-0118: folders on the Pages screen. Every rule of the capabilities, tested through the app's own `/_api/folders` routes and the pages
// list (the adapter adds no rule of its own), and every route's refusals: no session, wrong origin, no form token, another account's folder or page.
import { readSession, signIn } from "@spectral/core";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import worker from "../src/index";
import { artifactStore } from "../src/store";
import { call, env, headers, httpPublish, linkIdOf, META, migrate, E2E_KEY, KEY } from "./helpers";

const APP = "https://app.speck.page";
const FOUNDER = "founder-test-key";
const HOUSE_ID = 1753824;
const page = (title: string) => ({ title, html: `<!doctype html>${META}<p>${title}</p>` });

beforeAll(migrate);
beforeEach(async () => {
  await env.DB.batch([
    env.DB.prepare("DELETE FROM page_folders"),
    env.DB.prepare("DELETE FROM folders"),
    env.DB.prepare("DELETE FROM takedowns"),
    env.DB.prepare("DELETE FROM links"),
    env.DB.prepare("DELETE FROM versions"),
    env.DB.prepare("DELETE FROM artifacts"),
    env.DB.prepare("DELETE FROM sessions"),
  ]);
});

interface Person { accountId: string; key: string; token: string; csrf: string }
let nextGithub = 9000;
async function sessionFor(githubId: number) {
  const ctx = { principal: null, store: artifactStore(env), now: new Date() };
  const signed = await signIn({ provider: "github", subject: String(githubId), name: "someone" }, ctx);
  if (!signed.ok) throw new Error("sign-in");
  const read = await readSession({ token: signed.value.token }, ctx);
  if (!read.ok) throw new Error("session");
  return { token: signed.value.token, csrf: read.value.csrf, accountId: signed.value.accountId };
}
async function person(): Promise<Person> {
  const githubId = nextGithub++;
  const made = await (await call("/v1/accounts", { method: "POST", headers: headers(FOUNDER, { "Content-Type": "application/json" }), body: "{}" })).json<{ accountId: string; key: string }>();
  await env.DB.prepare("UPDATE accounts SET github_id = ?, github_login = 'someone' WHERE id = ?").bind(githubId, made.accountId).run();
  return { ...(await sessionFor(githubId)), key: made.key };
}
async function publish(title: string, key: string): Promise<{ id: string; link: string }> {
  const response = await httpPublish(page(title), key);
  expect(response.status).toBe(201);
  const body = await response.json<{ artifactId: string; viewUrl: string }>();
  return { id: body.artifactId, link: linkIdOf(body.viewUrl) };
}

async function app(path: string, init: RequestInit & { token?: string | null } = {}) {
  const { token, ...rest } = init;
  const request = new Request(APP + path, { redirect: "manual", ...rest });
  if (token) request.headers.set("Cookie", `__Host-session=${token}`);
  return await worker.fetch(request as never, env);
}
interface Said { status: number; body: any }
async function change(path: string, p: Pick<Person, "token" | "csrf">, fields: Record<string, unknown>, over: { token?: string | null; csrf?: unknown; origin?: string | null; type?: string; raw?: string; extra?: Record<string, string> } = {}): Promise<Said> {
  const response = await app(`/_api/folders/${path}`, {
    method: "POST",
    token: over.token === undefined ? p.token : over.token,
    headers: { "Content-Type": over.type ?? "application/json", ...(over.origin === null ? {} : { Origin: over.origin ?? APP }), ...over.extra },
    body: over.raw ?? JSON.stringify({ csrf: over.csrf === undefined ? p.csrf : over.csrf, ...fields }),
  });
  return { status: response.status, body: await response.json() };
}
const make = (p: Person, name: unknown, parentId?: string | null) => change("make", p, { name, ...(parentId === undefined ? {} : { parentId }) });
const makeOk = async (p: Person, name: string, parentId?: string | null): Promise<string> => {
  const r = await make(p, name, parentId);
  expect(r.status, JSON.stringify(r.body)).toBe(200);
  return r.body.folder.id;
};
const move = (p: Person, to: string | null, items: { pageIds?: string[]; folderIds?: string[] }) => change("move", p, { to, ...items });
const folders = async (p: Pick<Person, "token">) => (await (await app("/_api/folders", { token: p.token })).json<{ folders: any[] }>()).folders;
const listed = async (p: Pick<Person, "token">) => (await (await app("/_api/pages", { token: p.token })).json<{ pages: any[] }>()).pages;
const folderOf = async (p: Person, id: string) => (await listed(p)).find((x) => x.id === id)?.folderId;
const live = async (id: string) => (await env.DB.prepare("SELECT EXISTS (SELECT 1 FROM links WHERE artifact_id = ? AND revoked_at IS NULL) AS live").bind(id).first<{ live: number }>())!.live === 1;

describe("making, listing, renaming", () => {
  it("makes folders at the top and inside another, lists them by name with their counts, and renames one", async () => {
    const a = await person();
    expect(await folders(a)).toEqual([]);
    const work = await makeOk(a, "  Work  ");
    const inner = await makeOk(a, "Plans", work);
    await makeOk(a, "archive");
    const p1 = await publish("one", a.key);
    expect((await move(a, work, { pageIds: [p1.id] })).status).toBe(200);
    const all = await folders(a);
    expect(all.map((f) => f.name)).toEqual(["archive", "Plans", "Work"]);
    expect(all.find((f) => f.id === work)).toMatchObject({ name: "Work", parentId: null, pages: 1, folders: 1 });
    expect(all.find((f) => f.id === inner)).toMatchObject({ parentId: work, pages: 0, folders: 0 });
    expect((await change("rename", a, { folderId: inner, name: "Roadmaps" })).status).toBe(200);
    expect((await folders(a)).find((f) => f.id === inner)!.name).toBe("Roadmaps");
  });

  it("refuses names that are empty, blank, too long, hold control or invisible characters, or are not text; keeps markup as plain text", async () => {
    const a = await person();
    const code = (n: number) => `a${String.fromCodePoint(n)}b`;
    for (const bad of ["", "   ", "x".repeat(61), "a\nb", code(0), code(0x200b), code(0x2028), code(0xe000), 5, null, ["x"], undefined]) {
      const r = await make(a, bad);
      expect([r.status, r.body.error?.code], JSON.stringify(bad)).toEqual([400, "invalid_request"]);
    }
    expect((await make(a, String.fromCodePoint(0x1f600).repeat(60))).status).toBe(200);
    const markup = await makeOk(a, `<img src=x onerror=1> & "q"`);
    expect((await folders(a)).find((f) => f.id === markup)!.name).toBe(`<img src=x onerror=1> & "q"`);
  });

  it("refuses a second folder of the same name in one place, whatever the case, but allows it in another place; rename and move obey it too", async () => {
    const a = await person();
    const x = await makeOk(a, "Ideas");
    const y = await makeOk(a, "Other");
    expect(await make(a, "ideas")).toMatchObject({ status: 409, body: { error: { code: "conflict" } } });
    expect((await make(a, "Ideas", y)).status).toBe(200);
    expect((await change("rename", a, { folderId: y, name: " IDEAS " })).status).toBe(409);
    expect((await change("rename", a, { folderId: x, name: "ideas" })).status).toBe(200);
    // Moving the second "Ideas" (inside Other) to the top clashes with the first.
    const inner = (await folders(a)).find((f) => f.parentId === y)!.id;
    expect((await move(a, null, { folderIds: [inner] })).status).toBe(409);
    expect((await folders(a)).find((f) => f.id === inner)!.parentId).toBe(y);
  });

  it("limits depth to 8 and folders to 200 per account, and says so in words that never repeat the request", async () => {
    const a = await person();
    let at: string | null = null;
    for (let i = 1; i <= 8; i++) at = await makeOk(a, `level ${i}`, at);
    const deep = await make(a, "level 9", at);
    expect([deep.status, deep.body.error.code]).toEqual([429, "limit_reached"]);
    expect(deep.body.error.message).toMatch(/8 levels/);
    const b = await person();
    const now = new Date().toISOString();
    await env.DB.batch(Array.from({ length: 199 }, (_, i) => env.DB.prepare("INSERT INTO folders (id, owner, name, parent_id, created_at) VALUES (?, ?, ?, NULL, ?)").bind(crypto.randomUUID(), b.accountId, `bulk ${i}`, now)));
    expect((await make(b, "the 200th")).status).toBe(200);
    const over = await make(b, "SECRET-NAME-201");
    expect([over.status, over.body.error.code]).toEqual([429, "limit_reached"]);
    expect(JSON.stringify(over.body)).not.toContain("SECRET-NAME-201");
  });
});

describe("another account's folders and pages answer as unknown", () => {
  it("never lists, renames, deletes, moves into, or names in a move another account's folder or page; every such answer is the same", async () => {
    const a = await person();
    const b = await person();
    const theirFolder = await makeOk(b, "Theirs");
    const theirPage = await publish("their page", b.key);
    const myFolder = await makeOk(a, "Mine");
    const myPage = await publish("my page", a.key);
    const house = await publish("house page", KEY);
    const e2e = await publish("e2e page", E2E_KEY);
    expect(await folders(a)).toHaveLength(1);
    const unknown = crypto.randomUUID();
    const answers = [
      await change("rename", a, { folderId: theirFolder, name: "Hijack" }),
      await change("rename", a, { folderId: unknown, name: "Hijack" }),
      await change("delete", a, { folderId: theirFolder }),
      await change("delete", a, { folderId: unknown }),
      await make(a, "child", theirFolder),
      await make(a, "child", unknown),
      await move(a, theirFolder, { pageIds: [myPage.id] }),
      await move(a, unknown, { pageIds: [myPage.id] }),
    ];
    expect(new Set(answers.map((r) => JSON.stringify([r.status, r.body]))).size).toBe(1);
    expect(answers[0]).toEqual({ status: 404, body: { error: { code: "not_found", message: "no such folder" } } });
    const items = [
      await move(a, myFolder, { pageIds: [theirPage.id] }),
      await move(a, myFolder, { pageIds: [house.id] }),
      await move(a, myFolder, { pageIds: [e2e.id] }),
      await move(a, myFolder, { pageIds: [unknown] }),
      await move(a, myFolder, { pageIds: [myPage.id, theirPage.id] }),
      await move(a, myFolder, { folderIds: [theirFolder] }),
      await move(a, myFolder, { folderIds: [unknown] }),
      await move(a, myFolder, { pageIds: ["not-an-id"] }),
    ];
    expect(new Set(items.map((r) => JSON.stringify([r.status, r.body]))).size).toBe(1);
    expect(items[0]).toEqual({ status: 404, body: { error: { code: "not_found", message: "no such page or folder" } } });
    // Nothing changed anywhere, not even for the one good id in the mixed list.
    expect(await folderOf(a, myPage.id)).toBeNull();
    expect(await folderOf(b, theirPage.id)).toBeNull();
    expect((await folders(b)).map((f) => f.name)).toEqual(["Theirs"]);
    expect((await folders(a)).map((f) => f.name)).toEqual(["Mine"]);
  });
});

describe("moving", () => {
  it("moves pages and folders in one call, to a folder and back to the top, and a page keeps everything but its place", async () => {
    const a = await person();
    const f = await makeOk(a, "F");
    const g = await makeOk(a, "G");
    const p1 = await publish("p1", a.key);
    const p2 = await publish("p2", a.key);
    const before = await env.DB.prepare("SELECT current_version v FROM artifacts WHERE id = ?").bind(p1.id).first<{ v: number }>();
    expect(await move(a, f, { pageIds: [p1.id, p2.id], folderIds: [g] })).toMatchObject({ status: 200, body: { moved: { pages: 2, folders: 1 } } });
    expect(await folderOf(a, p1.id)).toBe(f);
    expect(await folderOf(a, p2.id)).toBe(f);
    expect((await folders(a)).find((x) => x.id === g)!.parentId).toBe(f);
    // Moving again to the same place changes nothing and is fine.
    expect((await move(a, f, { pageIds: [p1.id] })).status).toBe(200);
    expect((await move(a, null, { pageIds: [p1.id, p2.id], folderIds: [g] })).status).toBe(200);
    expect(await folderOf(a, p1.id)).toBeNull();
    expect((await folders(a)).find((x) => x.id === g)!.parentId).toBeNull();
    expect(await env.DB.prepare("SELECT current_version v FROM artifacts WHERE id = ?").bind(p1.id).first()).toEqual(before);
    expect(await live(p1.id)).toBe(true);
    // Viewing the page by its link is the same before and after.
    expect((await call(`/v1/artifacts/${p1.id}`, { headers: headers(a.key) })).status).toBe(200);
  });

  it("refuses a folder into itself or into any folder inside it, and refuses past the depth limit, changing nothing", async () => {
    const a = await person();
    const top = await makeOk(a, "top");
    const mid = await makeOk(a, "mid", top);
    const low = await makeOk(a, "low", mid);
    for (const to of [top, mid, low]) {
      const r = await move(a, to, { folderIds: [top] });
      expect([r.status, r.body.error.code], to).toEqual([400, "invalid_request"]);
    }
    expect((await move(a, low, { folderIds: [mid] })).status).toBe(400);
    expect((await folders(a)).find((f) => f.id === top)!.parentId).toBeNull();
    // A subtree of height 3 cannot go under a folder at depth 6.
    let at: string | null = null;
    for (let i = 1; i <= 6; i++) at = await makeOk(a, `d${i}`, at);
    const r = await move(a, at, { folderIds: [top] });
    expect([r.status, r.body.error.code]).toEqual([429, "limit_reached"]);
    // 5 + 3 = 8 is fine.
    const parent5 = (await folders(a)).find((f) => f.name === "d5")!.id;
    expect((await move(a, parent5, { folderIds: [top] })).status).toBe(200);
  });

  it("is all or nothing: one bad id, or two folders that would share a name, and no item moves", async () => {
    const a = await person();
    const f = await makeOk(a, "F");
    const one = await makeOk(a, "same");
    const other = await makeOk(a, "box");
    const two = await makeOk(a, "SAME", other);
    const p = await publish("p", a.key);
    expect((await move(a, f, { pageIds: [p.id], folderIds: [crypto.randomUUID()] })).status).toBe(404);
    expect(await folderOf(a, p.id)).toBeNull();
    // Both would be named "same" in F: the database refuses or the capability does, and the page goes nowhere either.
    expect((await move(a, f, { pageIds: [p.id], folderIds: [one, two] })).status).toBe(409);
    expect(await folderOf(a, p.id)).toBeNull();
    expect((await folders(a)).filter((x) => x.parentId === f)).toEqual([]);
  });

  it("refuses a list that is not a list, is empty, is too long, or has no target", async () => {
    const a = await person();
    const p = await publish("p", a.key);
    expect((await move(a, null, {})).status).toBe(400);
    expect((await change("move", a, { to: null, pageIds: "x" })).status).toBe(400);
    expect((await change("move", a, { to: null, pageIds: Array.from({ length: 101 }, () => crypto.randomUUID()) })).status).toBe(400);
    expect((await change("move", a, { pageIds: [p.id] })).status).toBe(400);
    expect((await change("move", a, { to: 5, pageIds: [p.id] })).status).toBe(404);
  });

  it("moves an archived page, and it keeps its place when restored; a house account moves its own pages", async () => {
    const a = await person();
    const f = await makeOk(a, "F");
    const p = await publish("p", a.key);
    expect((await app("/_api/pages/take-down", { method: "POST", token: a.token, headers: { "Content-Type": "application/json", Origin: APP }, body: JSON.stringify({ csrf: a.csrf, artifactId: p.id }) })).status).toBe(200);
    expect((await move(a, f, { pageIds: [p.id] })).status).toBe(200);
    const archived = (await listed(a)).find((x) => x.id === p.id);
    expect(archived).toMatchObject({ state: "archived", folderId: f });
    const back = await app("/_api/pages/put-back", { method: "POST", token: a.token, headers: { "Content-Type": "application/json", Origin: APP }, body: JSON.stringify({ csrf: a.csrf, artifactId: p.id, takedownId: String(archived.putBackId) }) });
    expect(back.status).toBe(200);
    expect(await live(p.id)).toBe(true);
    expect(await folderOf(a, p.id)).toBe(f);
    const house = await sessionFor(HOUSE_ID);
    const hf = await makeOk(house as Person, "House folder");
    const hp = await publish("house page", KEY);
    expect((await move(house as Person, hf, { pageIds: [hp.id] })).status).toBe(200);
    expect(await folderOf(house as Person, hp.id)).toBe(hf);
  });
});

describe("deleting", () => {
  it("never deletes a page: its pages and folders move up, in one go, and the pages stay live at the same link", async () => {
    const a = await person();
    const outer = await makeOk(a, "outer");
    const doomed = await makeOk(a, "doomed", outer);
    const child = await makeOk(a, "child", doomed);
    const p1 = await publish("p1", a.key);
    const p2 = await publish("p2", a.key);
    await move(a, doomed, { pageIds: [p1.id] });
    await move(a, child, { pageIds: [p2.id] });
    const deleted = await change("delete", a, { folderId: doomed });
    expect(deleted).toMatchObject({ status: 200, body: { movedUp: { pages: 1, folders: 1 } } });
    expect((await folders(a)).map((f) => f.id).sort()).toEqual([outer, child].sort());
    expect((await folders(a)).find((f) => f.id === child)!.parentId).toBe(outer);
    expect(await folderOf(a, p1.id)).toBe(outer);
    expect(await folderOf(a, p2.id)).toBe(child);
    for (const p of [p1, p2]) {
      expect(await live(p.id)).toBe(true);
      expect((await call(`/v1/artifacts/${p.id}`, { headers: headers(a.key) })).status).toBe(200);
    }
    // At the top level: contents go to the top.
    expect((await change("delete", a, { folderId: outer })).status).toBe(200);
    expect(await folderOf(a, p1.id)).toBeNull();
    expect((await folders(a)).map((f) => [f.id, f.parentId])).toEqual([[child, null]]);
    expect(await env.DB.prepare("SELECT COUNT(*) n FROM page_folders WHERE folder_id NOT IN (SELECT id FROM folders)").first()).toEqual({ n: 0 });
    expect(await env.DB.prepare("SELECT COUNT(*) n FROM artifacts").first()).toEqual({ n: 2 });
  });

  it("refuses, changing nothing, when what is inside would share a name with a folder next to it", async () => {
    const a = await person();
    const parent = await makeOk(a, "parent");
    const clashing = await makeOk(a, "Notes", parent);
    const wrapper = await makeOk(a, "wrapper", parent);
    await makeOk(a, "notes", wrapper);
    const p = await publish("p", a.key);
    await move(a, wrapper, { pageIds: [p.id] });
    const r = await change("delete", a, { folderId: wrapper });
    expect([r.status, r.body.error.code]).toEqual([409, "conflict"]);
    expect((await folders(a)).find((f) => f.id === wrapper)).toBeTruthy();
    expect(await folderOf(a, p.id)).toBe(wrapper);
    expect(clashing).toBeTruthy();
  });
});

describe("search and the list", () => {
  it("shows the folder of each hit, in every folder, and the list marks pages at the top with null", async () => {
    const a = await person();
    const f = await makeOk(a, "F");
    const inside = await publish("lisbon trip", a.key);
    const top = await publish("lisbon plan", a.key);
    await move(a, f, { pageIds: [inside.id] });
    const hits = await (await app("/_api/pages?query=lisbon", { token: a.token })).json<{ pages: any[] }>();
    expect(hits.pages.map((x) => [x.title, x.folderId])).toEqual([["lisbon plan", null], ["lisbon trip", f]]);
    expect(top.id).toBeTruthy();
  });
});

describe("the routes", () => {
  it("refuse a caller with no session, an expired token, a wrong or missing form token, another origin, a key, and a body that is not one JSON object", async () => {
    const a = await person();
    const f = await makeOk(a, "F");
    const gone = { ...a, token: "x".repeat(40) };
    for (const [path, fields] of [["make", { name: "n" }], ["rename", { folderId: f, name: "n" }], ["delete", { folderId: f }], ["move", { to: null, folderIds: [f] }]] as const) {
      expect((await change(path, a, fields, { token: null })).status, path).toBe(401);
      expect((await change(path, gone, fields)).status, path).toBe(401);
      expect((await change(path, a, fields, { csrf: "wrong" })).status, `${path} wrong csrf`).toBe(403);
      expect((await change(path, a, fields, { csrf: undefined, raw: JSON.stringify(fields) })).status, `${path} no csrf`).toBe(403);
      expect((await change(path, a, fields, { origin: "https://evil.example" })).status, path).toBe(403);
      expect((await change(path, a, fields, { origin: null })).status, path).toBe(403);
      expect((await change(path, a, fields, { type: "text/plain" })).status, path).toBe(403);
      expect((await change(path, a, fields, { raw: "[1]" })).status, path).toBe(403);
      expect((await change(path, a, fields, { raw: `{"csrf":"${a.csrf}","csrf":"${a.csrf}"}` })).status, path).toBe(403);
      expect((await change(path, a, fields, { extra: { Authorization: `Bearer ${a.key}` } })).status, path).toBe(403);
      expect((await change(path, a, fields, { extra: { "Sec-Fetch-Site": "cross-site" } })).status, path).toBe(403);
    }
    // Over the size bound: 2048 bytes for most, 8192 for a move.
    expect((await change("make", a, { name: "x".repeat(3000) })).status).toBe(403);
    expect((await change("move", a, { to: null, pageIds: [], folderIds: ["x".repeat(9000)] })).status).toBe(403);
    expect((await app("/_api/folders", { token: null })).status).toBe(401);
    expect((await app("/_api/folders", { token: a.token, headers: { Authorization: "Bearer x" } })).status).toBe(403);
    expect((await app("/_api/folders", { method: "POST", token: a.token, headers: { Origin: APP, "Content-Type": "application/json" }, body: "{}" })).status).toBe(404);
    expect(await folders(a)).toHaveLength(1);
  });

  it("answer with the fixed JSON policy, no cache, no CORS, and no key or hash anywhere", async () => {
    const a = await person();
    await makeOk(a, "F");
    const response = await app("/_api/folders", { token: a.token });
    expect(response.headers.get("content-security-policy")).toBe("default-src 'none'; frame-ancestors 'none'");
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect([...response.headers.keys()].filter((h) => h.startsWith("access-control-"))).toEqual([]);
    const text = await response.text();
    expect(text).not.toContain(a.key);
    expect(text).not.toContain(a.token);
  });

  it("let a suspended account do nothing (its sessions end), and leave suspension as it was", async () => {
    const a = await person();
    const f = await makeOk(a, "F");
    const p = await publish("p", a.key);
    expect((await call(`/v1/accounts/${a.accountId}/suspend`, { method: "POST", headers: headers(FOUNDER, { "Content-Type": "application/json" }), body: "{}" })).status).toBe(200);
    expect((await change("rename", a, { folderId: f, name: "x" })).status).toBe(401);
    expect((await move(a, f, { pageIds: [p.id] })).status).toBe(401);
    // Suspension hides the page at its link as it always did (it revokes no link row), and folders change nothing of that.
    expect(await live(p.id)).toBe(true);
    expect((await call(`/v1/artifacts/${p.id}`, { headers: headers(a.key) })).status).toBe(401);
  });
});

describe("loops and orphans cannot be made, and cannot hide a page (review round 1, S1)", () => {
  const parentOf = async (id: string) => (await env.DB.prepare("SELECT parent_id p FROM folders WHERE id = ?").bind(id).first<{ p: string | null }>())?.p;
  /** Whether walking up from the folder ever reaches the top level (no loop), in at most 50 steps. */
  const reachesTop = async (id: string) => {
    let at: string | null | undefined = id;
    for (let i = 0; i < 50 && at; i++) at = await parentOf(at);
    return at === null || at === undefined;
  };
  /** A loop written straight to the table: data that no capability makes, as an earlier race could have. */
  const loop = async (a: string, b: string) => {
    await env.DB.batch([env.DB.prepare("UPDATE folders SET parent_id = ? WHERE id = ?").bind(b, a), env.DB.prepare("UPDATE folders SET parent_id = ? WHERE id = ?").bind(a, b)]);
  };

  it("a: two moves at once, X into Y and Y into X, never both land (the SQL refuses the second)", async () => {
    for (let round = 0; round < 5; round++) {
      const a = await person();
      const x = await makeOk(a, "X");
      const y = await makeOk(a, "Y");
      const answers = await Promise.all([move(a, y, { folderIds: [x] }), move(a, x, { folderIds: [y] })]);
      expect(answers.map((r) => r.status).sort(), JSON.stringify(answers)).toEqual([200, 400]);
      expect(await reachesTop(x)).toBe(true);
      expect(await reachesTop(y)).toBe(true);
    }
  });

  it("a: the statement itself refuses a loop, whatever the capability read before", async () => {
    const a = await person();
    const x = await makeOk(a, "X");
    const y = await makeOk(a, "Y", x);
    const store = artifactStore(env);
    // The capability would refuse this from its own read; the store is asked directly, as a racing request would.
    expect(await store.moveItems({ owner: a.accountId, house: false, folderIds: [x], pageIds: [], to: y })).toBe("cycle");
    expect(await store.moveItems({ owner: a.accountId, house: false, folderIds: [x], pageIds: [], to: x })).toBe("cycle");
    expect(await parentOf(x)).toBeNull();
    expect(await parentOf(y)).toBe(x);
  });

  it("b: a move to the top level is allowed from inside a loop, whatever the height", async () => {
    const a = await person();
    const x = await makeOk(a, "X");
    const y = await makeOk(a, "Y", x);
    await loop(x, y);
    expect((await move(a, null, { folderIds: [x] })).status).toBe(200);
    expect(await parentOf(x)).toBeNull();
    expect(await reachesTop(y)).toBe(true);
    // A tree taller than the limit (data an earlier bug could have left) can still be lifted to the top level.
    const root = await makeOk(a, "root");
    let at = root;
    const now = new Date().toISOString();
    for (let i = 0; i < 9; i++) {
      const id = crypto.randomUUID();
      await env.DB.prepare("INSERT INTO folders (id, owner, name, parent_id, created_at) VALUES (?, ?, ?, ?, ?)").bind(id, a.accountId, `deep ${i}`, at, now).run();
      at = id;
    }
    const inner = (await folders(a)).find((f) => f.parentId === root)!.id;
    expect((await move(a, root, { folderIds: [inner] })).status).toBe(429);
    expect((await move(a, null, { folderIds: [root] })).status).toBe(200);
  });

  it("c: deleting inside a loop never makes a folder its own parent, and leaves no page or folder pointing at nothing", async () => {
    const a = await person();
    const x = await makeOk(a, "X");
    const y = await makeOk(a, "Y", x);
    const p = await publish("p", a.key);
    await move(a, y, { pageIds: [p.id] });
    await loop(x, y);
    expect((await change("delete", a, { folderId: y })).status).toBe(200);
    expect(await parentOf(x)).toBeNull();
    expect(await folderOf(a, p.id)).toBeNull();
    expect((await change("delete", a, { folderId: x })).status).toBe(200);
    const dangling = await env.DB.prepare("SELECT (SELECT COUNT(*) FROM page_folders WHERE folder_id NOT IN (SELECT id FROM folders)) pages, (SELECT COUNT(*) FROM folders WHERE parent_id IS NOT NULL AND parent_id NOT IN (SELECT id FROM folders)) folders").first();
    expect(dangling).toEqual({ pages: 0, folders: 0 });
    expect((await listed(a)).map((x) => x.id)).toContain(p.id);
  });

  it("d: a page whose folder row does not exist is listed at the top level", async () => {
    const a = await person();
    const p = await publish("p", a.key);
    await env.DB.prepare("INSERT INTO page_folders (artifact_id, folder_id, owner) VALUES (?, ?, ?)").bind(p.id, crypto.randomUUID(), a.accountId).run();
    const hit = (await listed(a)).find((x) => x.id === p.id);
    expect(hit).toMatchObject({ folderId: null });
  });

  it("answers 503, not 'name taken', when the database fails for another reason", async () => {
    const a = await person();
    const f = await makeOk(a, "F");
    // A write that fails for a reason of its own (nothing to do with names).
    await env.DB.prepare("CREATE TRIGGER boom BEFORE INSERT ON page_folders BEGIN SELECT RAISE(ABORT, 'disk busy'); END").run();
    try {
      const p = await publish("p", a.key);
      const failed = await move(a, f, { pageIds: [p.id] });
      expect([failed.status, failed.body.error.code]).toEqual([503, "unavailable"]);
    } finally {
      await env.DB.prepare("DROP TRIGGER boom").run();
    }
  });
});
