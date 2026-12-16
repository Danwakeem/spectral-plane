// "My pages" on the app: a signed-in person lists, opens, takes down and puts back their pages (T-0064, R-0010 §6.3).
// One group of tests per line of the task's threat model. A session is made with the core's own sign-in (GitHub is
// not involved: sign-in.test.ts covers that); pages are published over HTTP with the keys of the accounts.
// T-0113: the screen is the React app's, so this file talks to what it calls, `/_api/pages` and its two changes (app-react.test.ts has
// the adapter's own groups: policy, shape, no cookie, no CORS). Each case that was written against the server-rendered list and its
// forms keeps its assertion; `takeDown` and `putBack` answer in the old forms' words (`/pages?done=…`) so that the cases read as before.
import { readSession, sha256Hex, signIn, viewArtifact } from "@spectral/core";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../src/index";
import { artifactStore } from "../src/store";
import { call, E2E_KEY, env, headers, httpPublish, KEY, linkIdOf, META, migrate, publicNewPages, rpc, tool } from "./helpers";

const APP = "https://app.speck.page";
const FOUNDER = "founder-test-key";
const HOUSE_ID = 1753824;
const page = (title: string) => ({ title, html: `<!doctype html>${META}<p>${title}</p>` });

beforeAll(migrate);
beforeEach(async () => {
  await env.DB.batch([
    env.DB.prepare("DELETE FROM takedowns"),
    env.DB.prepare("DELETE FROM links"),
    env.DB.prepare("DELETE FROM versions"),
    env.DB.prepare("DELETE FROM artifacts"),
    env.DB.prepare("DELETE FROM sessions"),
  ]);
});
afterEach(() => vi.restoreAllMocks());

const post = (path: string, body: unknown, key: string) =>
  call(path, { method: "POST", headers: headers(key, { "Content-Type": "application/json" }), body: JSON.stringify(body) });

interface Person {
  accountId: string;
  /** The account's personal key (none for the house account). */
  key: string;
  token: string;
  csrf: string;
}
let nextGithub = 5000;
/** A person with an account, a personal key, and a signed-in session. */
async function person(githubId = nextGithub++): Promise<Person> {
  const made = await (await post("/v1/accounts", {}, FOUNDER)).json<{ accountId: string; key: string }>();
  await env.DB.prepare("UPDATE accounts SET github_id = ?, github_login = 'someone' WHERE id = ?").bind(githubId, made.accountId).run();
  await publicNewPages(made.accountId);
  return { ...(await session(githubId)), accountId: made.accountId, key: made.key };
}
async function session(githubId: number): Promise<{ token: string; csrf: string; accountId: string; key: string }> {
  const ctx = { principal: null, store: artifactStore(env), now: new Date() };
  const signed = await signIn({ provider: "github", subject: String(githubId), name: "someone" }, ctx);
  if (!signed.ok) throw new Error("sign-in");
  const read = await readSession({ token: signed.value.token }, ctx);
  if (!read.ok) throw new Error("session");
  return { token: signed.value.token, csrf: read.value.csrf, accountId: signed.value.accountId, key: "" };
}

async function publish(title: string, key: string) {
  const response = await httpPublish(page(title), key);
  expect(response.status).toBe(201);
  const body = await response.json<{ artifactId: string; viewUrl: string }>();
  return { artifactId: body.artifactId, link: linkIdOf(body.viewUrl), viewUrl: body.viewUrl };
}

const JSON_POLICY = "default-src 'none'; frame-ancestors 'none'";
/** A request to the app's host, straight to the Worker. */
async function app(path: string, init: RequestInit & { token?: string | null } = {}) {
  const { token, ...rest } = init;
  const request = new Request(APP + path, { redirect: "manual", ...rest });
  if (token) request.headers.set("Cookie", `__Host-session=${token}`);
  return await worker.fetch(request as never, env);
}
interface Said { status: number; location: string | null; body: any }
/** A change over the JSON route. `location` is the old form's redirect for the outcome the route answered (null where the form refused outright). */
async function change(path: string, p: { token: string | null; csrf?: unknown; origin?: string | null; fields?: Record<string, unknown>; type?: string; raw?: string; ok: "down" | "up" }): Promise<Said> {
  const response = await app(path, {
    method: "POST",
    token: p.token,
    headers: { "Content-Type": p.type ?? "application/json", ...(p.origin === null ? {} : { Origin: p.origin ?? APP }) },
    body: p.raw ?? JSON.stringify({ ...(p.csrf === null || p.csrf === undefined ? {} : { csrf: p.csrf }), ...p.fields }),
  });
  expect(response.headers.get("content-security-policy"), path).toBe(JSON_POLICY);
  expect(response.headers.get("cache-control"), path).toBe("no-store");
  const body: any = await response.json();
  const code = body?.error?.code;
  const location =
    response.status === 200
      ? `/pages?done=${p.ok}`
      : response.status === 404 || response.status === 400
        ? "/pages?done=refused"
        : response.status === 409
          ? code === "taken_down_by_founder" ? "/pages?done=founder" : "/pages?done=stale"
          : null;
  return { status: response.status, location, body };
}
type Over = Partial<{ token: string | null; csrf: unknown; origin: string | null; type: string; fields: Record<string, unknown>; raw: string }>;
const takeDown = (p: { token: string; csrf: string }, artifactId: string | undefined, over: Over = {}) =>
  change("/_api/pages/take-down", { token: p.token, csrf: p.csrf, fields: { artifactId }, ok: "down", ...over });
const putBack = (p: { token: string; csrf: string }, artifactId: string, takedownId: string | number, over: Over = {}) =>
  change("/_api/pages/put-back", { token: p.token, csrf: p.csrf, fields: { artifactId, takedownId }, ok: "up", ...over });
interface Listed { status: number; pages: any[]; next: string | null; text: string }
const listing = async (p: { token: string | null }, query = ""): Promise<Listed> => {
  const r = await app(`/_api/pages${query}`, { token: p.token });
  const text = await r.text();
  const body = JSON.parse(text);
  return { status: r.status, pages: body.pages ?? [], next: body.next ?? null, text };
};
const titlesIn = (l: Listed) => l.pages.map((x: any) => x.title);
const byId = (l: Listed, id: string) => l.pages.find((x: any) => x.id === id);
const stateOf = async (artifactId: string) =>
  (await env.DB.prepare("SELECT EXISTS (SELECT 1 FROM links WHERE artifact_id = ? AND revoked_at IS NULL) AS live").bind(artifactId).first<{ live: number }>())!.live === 1;
const latestTakedown = async (artifactId: string) =>
  (await env.DB.prepare("SELECT id FROM takedowns WHERE artifact_id = ? ORDER BY id DESC LIMIT 1").bind(artifactId).first<{ id: number }>())?.id;

describe("the list", () => {
  it("shows an empty sentence, then the person's pages newest first with title, dates, versions and state", async () => {
    const a = await person();
    expect(await listing(a)).toMatchObject({ status: 200, pages: [], next: null });
    const first = await publish("first page", a.key);
    const second = await publish("second page", a.key);
    expect((await post(`/v1/artifacts/${second.artifactId}/versions`, { baseVersion: 1, ...page("second page v2") }, a.key)).status).toBe(201);
    const listed = await listing(a);
    expect(titlesIn(listed)).toEqual(["second page v2", "first page"]);
    expect(listed.pages[0]).toMatchObject({ state: "published", version: 2, createdAt: expect.stringMatching(/^\d{4}-\d\d-\d\dT/), updatedAt: expect.stringMatching(/^\d{4}-\d\d-\d\dT/) });
    expect(listed.pages[1]).toMatchObject({ state: "published", version: 1 });
    expect(await stateOf(first.artifactId)).toBe(true);
  });

  it("is 50 a page with a cursor that continues exactly where the page ended", async () => {
    const a = await person();
    const ids: string[] = [];
    for (let i = 0; i < 52; i++) ids.push((await publish(`p${String(i).padStart(2, "0")}`, a.key)).artifactId);
    const one = await listing(a);
    expect(titlesIn(one)).toHaveLength(50);
    expect(titlesIn(one)[0]).toBe("p51");
    expect(one.next).toMatch(/^[A-Za-z0-9_-]+$/);
    const two = await listing(a, `?before=${one.next}`);
    expect(titlesIn(two)).toEqual(["p01", "p00"]);
    expect(two.next).toBeNull();
  });
});

describe("a person never lists, takes down or puts back a page that is not theirs", () => {
  it("lists only the pages of their own account: not another's, not a house page, not e2e's", async () => {
    const a = await person();
    const b = await person();
    await publish("a page", a.key);
    await publish("b page", b.key);
    await publish("house page", KEY);
    await publish("e2e page", E2E_KEY);
    expect(titlesIn(await listing(a))).toEqual(["a page"]);
    expect(titlesIn(await listing(b))).toEqual(["b page"]);
  });

  it("takes nobody else's page down, by changing the page id in the form (another account's, a house page, e2e's, a made-up id): nothing changes and each answers alike", async () => {
    const a = await person();
    const b = await person();
    const theirs = await publish("b page", b.key);
    const house = await publish("house page", KEY);
    const e2e = await publish("e2e page", E2E_KEY);
    const answers = [];
    for (const id of [theirs.artifactId, house.artifactId, e2e.artifactId, crypto.randomUUID(), "not-an-id", ""]) {
      const r = await takeDown(a, id);
      answers.push([r.status, r.body]);
    }
    expect(new Set(answers.map((x) => JSON.stringify(x))).size).toBe(1);
    expect(answers[0]).toEqual([404, { error: { code: "not_found" } }]);
    for (const p of [theirs, house, e2e]) {
      expect(await stateOf(p.artifactId)).toBe(true);
      expect(await latestTakedown(p.artifactId)).toBeUndefined();
    }
  });

  it("puts nobody else's page back, even with the right take-down number, and cannot use a take-down number of another page", async () => {
    const a = await person();
    const b = await person();
    const mine = await publish("mine", a.key);
    const theirs = await publish("theirs", b.key);
    expect((await takeDown(b, theirs.artifactId)).location).toBe("/pages?done=down");
    expect((await takeDown(a, mine.artifactId)).location).toBe("/pages?done=down");
    const theirTakedown = String(await latestTakedown(theirs.artifactId));
    const myTakedown = String(await latestTakedown(mine.artifactId));
    expect((await putBack(a, theirs.artifactId, theirTakedown)).location).toBe("/pages?done=refused");
    // Mine, but with the number of the other page's take-down: not the latest of mine, so nothing is undone.
    expect((await putBack(a, mine.artifactId, theirTakedown)).location).toBe("/pages?done=stale");
    expect(await stateOf(theirs.artifactId)).toBe(false);
    expect(await stateOf(mine.artifactId)).toBe(false);
    expect((await putBack(a, mine.artifactId, myTakedown)).location).toBe("/pages?done=up");
    expect(await stateOf(mine.artifactId)).toBe(true);
    expect(await stateOf(theirs.artifactId)).toBe(false);
  });

  it("lists only the caller's pages whatever the cursor says, and refuses a cursor that is not one", async () => {
    const a = await person();
    const b = await person();
    await publish("a1", a.key);
    const theirs = await publish("b1", b.key);
    const created = (await env.DB.prepare("SELECT created_at AS c FROM artifacts WHERE id = ?").bind(theirs.artifactId).first<{ c: string }>())!.c;
    const cursor = btoa(`2999-01-01T00:00:00.000Z|${theirs.artifactId}`).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
    expect(created).toBeTruthy();
    expect(titlesIn(await listing(a, `?before=${cursor}`))).toEqual(["a1"]);
    const bad = await listing(a, "?before=%27%20OR%201%3D1--");
    expect(bad.status).toBe(400);
    expect(titlesIn(bad)).toEqual([]);
  });

  it("answers the house account's list and actions as the rule says: its pages (no owner, not e2e) and its own, nothing else", async () => {
    const house = { ...(await session(HOUSE_ID)) };
    const a = await person();
    const houseKeyPage = await publish("house page", KEY);
    const founderPage = await publish("founder page", FOUNDER);
    await publish("e2e page", E2E_KEY);
    const other = await publish("a page", a.key);
    const own = await (async () => {
      // A page owned by the house account itself, made with a personal key of that account.
      const made = await (await post(`/v1/accounts/${house.accountId}/keys`, {}, FOUNDER)).json<{ key: string }>();
      return publish("house account page", made.key);
    })();
    expect(titlesIn(await listing(house)).sort()).toEqual(["founder page", "house account page", "house page"]);
    // They may take down and put back the house's pages; not e2e's, not a person's.
    expect((await takeDown(house as Person, houseKeyPage.artifactId)).location).toBe("/pages?done=down");
    expect(await stateOf(houseKeyPage.artifactId)).toBe(false);
    expect((await putBack(house as Person, houseKeyPage.artifactId, String(await latestTakedown(houseKeyPage.artifactId)))).location).toBe("/pages?done=up");
    expect((await takeDown(house as Person, other.artifactId)).location).toBe("/pages?done=refused");
    const e2e = (await env.DB.prepare("SELECT id FROM artifacts WHERE created_by = 'e2e'").first<{ id: string }>())!.id;
    expect((await takeDown(house as Person, e2e)).location).toBe("/pages?done=refused");
    expect(await stateOf(other.artifactId)).toBe(true);
    expect(await stateOf(e2e)).toBe(true);
    expect(await stateOf(founderPage.artifactId)).toBe(true);
    expect(own.artifactId).toBeTruthy();
    // A person who is not the house sees none of them, and the house account never sees theirs.
    expect(titlesIn(await listing(a))).toEqual(["a page"]);
  });

  it("does not make anyone a house account but the number in HOUSE_GITHUB_ID, and not by a look-alike", async () => {
    await publish("house page", KEY);
    for (const id of [HOUSE_ID + 1, 1, 17538240]) expect(titlesIn(await listing(await session(id)))).toEqual([]);
    const bare = { ...env, HOUSE_GITHUB_ID: undefined } as typeof env;
    const s = await session(HOUSE_ID);
    const r = await worker.fetch(new Request(`${APP}/_api/pages`, { headers: { Cookie: `__Host-session=${s.token}` } }) as never, bare);
    expect(((await r.json()) as { pages: unknown[] }).pages).toEqual([]);
  });
});

describe("a forged request changes nothing", () => {
  it("refuses take-down and put-back without the exact Origin, from another site, or from a page on speck.page", async () => {
    const a = await person();
    const mine = await publish("mine", a.key);
    for (const origin of [null, "null", "https://speck.page", "https://evil.example", `${APP}.evil.example`, `${APP}/`, "http://app.speck.page", "HTTPS://APP.SPECK.PAGE"]) {
      const r = await takeDown(a, mine.artifactId, { origin });
      expect(r.status, String(origin)).toBe(403);
    }
    expect(await stateOf(mine.artifactId)).toBe(true);
    await takeDown(a, mine.artifactId);
    const id = String(await latestTakedown(mine.artifactId));
    for (const origin of [null, "null", "https://speck.page", "https://evil.example"]) {
      expect((await putBack(a, mine.artifactId, id, { origin })).status, String(origin)).toBe(403);
    }
    expect(await stateOf(mine.artifactId)).toBe(false);
  });

  it("refuses them without the session's form token, with a wrong or another session's, without the cookie, or with the wrong body type", async () => {
    const a = await person();
    const b = await person();
    const mine = await publish("mine", a.key);
    // A wrong or missing token, and the wrong body type, are refused (403); no session, or one that does not exist, is not signed in (401).
    for (const [over, status] of [[{ csrf: null }, 403], [{ csrf: "" }, 403], [{ csrf: "0".repeat(64) }, 403], [{ csrf: b.csrf }, 403], [{ token: null }, 401], [{ token: "f".repeat(64) }, 401], [{ type: "text/plain" }, 403], [{ type: "application/x-www-form-urlencoded" }, 403]] as const) {
      expect((await takeDown(a, mine.artifactId, over)).status, JSON.stringify(over)).toBe(status);
    }
    expect(await stateOf(mine.artifactId)).toBe(true);
    await takeDown(a, mine.artifactId);
    const id = String(await latestTakedown(mine.artifactId));
    for (const [over, status] of [[{ csrf: null }, 403], [{ csrf: b.csrf }, 403], [{ token: null }, 401], [{ type: "text/plain" }, 403]] as const) {
      expect((await putBack(a, mine.artifactId, id, over)).status, JSON.stringify(over)).toBe(status);
    }
    expect(await stateOf(mine.artifactId)).toBe(false);
  });

  it("changes nothing on GET: not by the change's address, with its fields in the query, nor by any parameter of the list or the screen", async () => {
    const a = await person();
    const mine = await publish("mine", a.key);
    const q = `?csrf=${a.csrf}&artifactId=${mine.artifactId}`;
    for (const path of [`/_api/pages/take-down${q}`, `/_api/pages/put-back${q}&takedownId=1`, `/pages/take-down${q}`, `/_api/pages?done=down&artifactId=${mine.artifactId}`, `/_api/pages${q}`, `/pages${q}`]) {
      await app(path, { token: a.token });
    }
    expect(await stateOf(mine.artifactId)).toBe(true);
    expect(await latestTakedown(mine.artifactId)).toBeUndefined();
  });

  it("refuses a form that carries the person's key as a bearer instead of a session, and an Authorization header never signs anyone in", async () => {
    const a = await person();
    const mine = await publish("mine", a.key);
    const r = await app("/_api/pages/take-down", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: APP, Authorization: `Bearer ${a.key}` },
      body: JSON.stringify({ csrf: a.csrf, artifactId: mine.artifactId }),
    });
    expect(r.status).toBe(403);
    expect((await app("/pages", { headers: { Authorization: `Bearer ${a.key}` } })).status).toBe(303);
    expect((await app("/_api/pages", { headers: { Authorization: `Bearer ${a.key}` } })).status).toBe(403);
    expect(await stateOf(mine.artifactId)).toBe(true);
  });

  it("refuses a form this app did not write: no page, an oversized body, or a take-down number that is not a number", async () => {
    const a = await person();
    const mine = await publish("mine", a.key);
    expect((await takeDown(a, undefined)).location).toBe("/pages?done=refused");
    expect((await takeDown(a, mine.artifactId, { fields: { artifactId: mine.artifactId, pad: "x".repeat(5000) } })).status).toBe(403);
    await takeDown(a, mine.artifactId);
    for (const bad of ["", "0", "-1", "1.5", "1e2", "abc", "99999999999999999999"]) {
      expect((await putBack(a, mine.artifactId, bad)).location, bad).not.toBe("/pages?done=up");
    }
    expect(await stateOf(mine.artifactId)).toBe(false);
  });
});

describe("take down and put back", () => {
  it("takes the page's link down so that it answers as an unknown link, says so in the list, and puts it back", async () => {
    const a = await person();
    const mine = await publish("mine", a.key);
    const viewed = async () => (await worker.fetch(new Request(`https://spectral-api.example.workers.dev/v1/artifacts/lookup`, { method: "POST", headers: headers(a.key, { "Content-Type": "application/json" }), body: JSON.stringify({ link: mine.link }) }) as never, env)).status;
    expect(await viewed()).toBe(200);
    const down = await takeDown(a, mine.artifactId);
    expect(down.status).toBe(200);
    expect(down.location).toBe("/pages?done=down");
    // The list says Archived, offers the number a restore must carry, and no longer holds the link.
    const listed = byId(await listing(a), mine.artifactId);
    expect(listed).toMatchObject({ state: "archived", openUrl: null, putBackId: expect.any(Number) });
    // The viewer's own read: the same one the viewer calls.
    expect((await viewArtifact({ linkId: mine.link }, { store: artifactStore(env) })).ok).toBe(false);
    const up = await putBack(a, mine.artifactId, listed.putBackId);
    expect(up.location).toBe("/pages?done=up");
    expect((await viewArtifact({ linkId: mine.link }, { store: artifactStore(env) })).ok).toBe(true);
    expect(byId(await listing(a), mine.artifactId)).toMatchObject({ state: "published", openUrl: mine.viewUrl, putBackId: null });
  });

  it("does not undo a take-down the founder made, from the list or by a crafted form, and says whose it is", async () => {
    const a = await person();
    const mine = await publish("mine", a.key);
    expect((await post(`/v1/artifacts/${mine.artifactId}/take-down`, {}, FOUNDER)).status).toBe(201);
    // Removed by the person who runs the service: no restore number, no link.
    expect(byId(await listing(a), mine.artifactId)).toMatchObject({ state: "removed", putBackId: null, openUrl: null });
    const id = String(await latestTakedown(mine.artifactId));
    const r = await putBack(a, mine.artifactId, id);
    expect(r.location).toBe("/pages?done=founder");
    // Taking it down again does not give the owner a way round: the put-back is refused and the list still says whose it is.
    await takeDown(a, mine.artifactId);
    expect((await putBack(a, mine.artifactId, String(await latestTakedown(mine.artifactId)))).status).toBe(409);
    expect(await stateOf(mine.artifactId)).toBe(false);
    expect(byId(await listing(a), mine.artifactId)).toMatchObject({ state: "removed", putBackId: null });
  });

  it("says the founder's take-down is in force even when an owner's row is the latest (older data), and adds no row by taking down again", async () => {
    const a = await person();
    const mine = await publish("mine", a.key);
    expect((await post(`/v1/artifacts/${mine.artifactId}/take-down`, {}, FOUNDER)).status).toBe(201);
    const rowsBefore = (await env.DB.prepare("SELECT COUNT(*) AS n FROM takedowns WHERE artifact_id = ?").bind(mine.artifactId).first<{ n: number }>())!.n;
    // Taking down a page that is down is refused and writes no row.
    const again = await takeDown(a, mine.artifactId);
    expect(again.location).toBe("/pages?done=stale");
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM takedowns WHERE artifact_id = ?").bind(mine.artifactId).first<{ n: number }>())!.n).toBe(rowsBefore);
    // An owner's row after the founder's, as older data may hold it.
    const legacy = (await env.DB.prepare("INSERT INTO takedowns (artifact_id, created_at, created_by) VALUES (?, ?, 'agent:legacy') RETURNING id")
      .bind(mine.artifactId, new Date().toISOString())
      .first<{ id: number }>())!.id;
    const r = await putBack(a, mine.artifactId, String(legacy));
    expect(r.location).toBe("/pages?done=founder");
    expect(await stateOf(mine.artifactId)).toBe(false);
  });

  it("never puts back an older take-down over a newer one (a stale form)", async () => {
    const a = await person();
    const mine = await publish("mine", a.key);
    await takeDown(a, mine.artifactId);
    const old = String(await latestTakedown(mine.artifactId));
    await putBack(a, mine.artifactId, old);
    await takeDown(a, mine.artifactId);
    expect((await putBack(a, mine.artifactId, old)).location).toBe("/pages?done=stale");
    expect(await stateOf(mine.artifactId)).toBe(false);
  });
});

describe("the stored link opens a page for anyone who reads it, so it appears only in the owner's own list", () => {
  it("offers the viewer address for a shown page whose link was kept, and none for an older page", async () => {
    const a = await person();
    const fresh = await publish("fresh", a.key);
    const old = await publish("old", a.key);
    await env.DB.prepare("UPDATE links SET link_id = NULL WHERE artifact_id = ?").bind(old.artifactId).run();
    const listed = await listing(a);
    // The screen draws Open as a plain noreferrer link to this address and nothing else (browser test, my-pages): here, that the list holds the
    // address for the page whose link was kept and none for the older one, and nowhere the older page's link.
    expect(byId(listed, fresh.artifactId).openUrl).toBe(fresh.viewUrl);
    expect(byId(listed, old.artifactId)).toMatchObject({ state: "published", openUrl: null });
    expect(listed.text).not.toContain(old.link);
    expect(fresh.viewUrl).toMatch(/^https:\/\/speck\.page\/a\/[0-9a-z]{26}$/);
    // Stored for pages from now on, beside the hash that stays the only thing the viewer looks up.
    const row = await env.DB.prepare("SELECT link_id AS id, link_hash AS hash FROM links WHERE artifact_id = ?").bind(fresh.artifactId).first<any>();
    expect(row).toEqual({ id: fresh.link, hash: await sha256Hex(fresh.link) });
  });

  it("shows another person, the house account and no one else the link: only the owner's list holds it", async () => {
    const a = await person();
    const b = await person();
    const mine = await publish("mine", a.key);
    const house = await session(HOUSE_ID);
    for (const who of [b, house]) expect((await listing(who)).text).not.toContain(mine.link);
    expect((await listing(a)).text).toContain(mine.link);
    expect(await (await app("/_api/pages")).text()).not.toContain(mine.link);
    expect(await (await app("/pages")).text()).not.toContain(mine.link);
    expect(await (await app("/pages", { token: a.token })).text()).not.toContain(mine.link);
  });

  it("never returns it in /v1, /mcp, a list, a lookup or an error, nor in a redirect, a refusal or a log line", async () => {
    const a = await person();
    const mine = await publish("mine", a.key);
    const logged: string[] = [];
    for (const method of ["log", "info", "warn", "error", "debug"] as const) {
      vi.spyOn(console, method).mockImplementation((...args: unknown[]) => void logged.push(args.map(String).join(" ")));
    }
    const seen: string[] = [];
    const take = async (r: Response) => void seen.push(JSON.stringify([r.status, [...r.headers], await r.text()]));
    const get = (path: string) => call(path, { headers: headers(a.key) });
    await take(await get("/v1/artifacts"));
    await take(await get(`/v1/artifacts/${mine.artifactId}`));
    await take(await get(`/v1/artifacts/${mine.artifactId}/versions/1`));
    await take(await get("/v1/whoami"));
    await take(await get(`/v1/artifacts/${crypto.randomUUID()}`));
    await take(await post("/v1/artifacts/lookup", { artifactId: mine.artifactId }, a.key));
    await take(await post(`/v1/artifacts/${mine.artifactId}/take-down`, {}, a.key));
    await take(await post(`/v1/artifacts/${mine.artifactId}/put-back`, { takedownId: 1 }, a.key));
    for (const [name, args] of [["list_artifacts", {}], ["get_artifact", { artifactId: mine.artifactId }], ["read_artifact", { artifactId: mine.artifactId, version: 1 }]] as const) {
      seen.push(JSON.stringify(await tool(name, args, a.key)));
    }
    seen.push(JSON.stringify(await rpc("tools/list", {}, a.key)));
    // The app's forms and refusals.
    for (const said of [await takeDown(a, mine.artifactId), await takeDown(a, mine.artifactId, { origin: "https://evil.example" }), await putBack(a, mine.artifactId, "999")]) seen.push(JSON.stringify(said));
    await take(await app("/_api/pages?before=garbage", { token: a.token }));
    await take(await app("/pages?before=garbage", { token: a.token }));
    await take(await app("/nothing-here", { token: a.token }));
    const joined = seen.join("\n");
    expect(joined).not.toContain(mine.link);
    expect(joined).not.toContain("link_id");
    expect(logged.join("\n")).not.toContain(mine.link);
    expect(logged.join("\n")).not.toContain(a.token);
  });
});

describe("what an agent wrote cannot inject markup or forge a link", () => {
  it("answers a title as the text it is, in a JSON answer that is never HTML, links only to speck.page/a/…, and keeps every title out of the shell", async () => {
    const a = await person();
    const evil = [
      `<script>alert(1)</script>`,
      `"><img src=x onerror=alert(1)>`,
      `</a><a href="https://evil.example/">pay here</a>`,
      `' onmouseover='alert(1)`,
      `&lt;b&gt; & &amp;`,
      `javascript:alert(1)`,
      `<form action="https://evil.example"><button>x</button></form>`,
    ];
    for (const title of evil) await publish(title, a.key);
    const listed = await listing(a);
    // The titles come back exactly, as strings in JSON (React draws them as text; the browser test, "a title ... shows as text", checks that).
    expect(titlesIn(listed).sort()).toEqual([...evil].sort());
    const response = await app("/_api/pages", { token: a.token });
    expect(response.headers.get("content-type")).toBe("application/json; charset=utf-8");
    expect(response.headers.get("content-security-policy")).toBe(JSON_POLICY);
    // The one address a card is given is the viewer's, built by the core; nothing a title holds becomes another.
    for (const p of listed.pages) expect(p.openUrl).toMatch(/^https:\/\/speck\.page\/a\/[0-9a-z]{26}$/);
    expect(Object.keys(listed.pages[0]).sort()).toEqual(["createdAt", "folderId", "id", "openComments", "openUrl", "pinnedAt", "putBackId", "state", "title", "updatedAt", "version", "visibility", "visitorsCanChange"]);
    // The shell is the same for everyone and holds no title, no link and no token.
    const shell = await (await app("/pages", { token: a.token })).text();
    for (const title of evil) expect(shell).not.toContain(title);
    for (const p of listed.pages) expect(shell).not.toContain(p.openUrl);
    expect(shell).not.toContain(a.csrf);
  });
});

describe("the boundaries that were closed stay closed", () => {
  it("gives the session no access to /v1 or /mcp, and a key none to the forms (checked above); /pages answers the key's request as 'not signed in'", async () => {
    const a = await person();
    const withCookie = { headers: { Cookie: `__Host-session=${a.token}`, Origin: APP } };
    expect((await call("/v1/artifacts", withCookie)).status).toBe(401);
    expect((await call("/v1/artifacts", { headers: { Cookie: `__Host-session=${a.token}` } })).status).toBe(401);
    expect((await call("/mcp", { method: "POST", headers: { Cookie: `__Host-session=${a.token}`, "Content-Type": "application/json" }, body: "{}" })).status).toBeGreaterThanOrEqual(400);
  });

  it("shows a suspended account nothing and lets it do nothing, at once", async () => {
    const a = await person();
    const mine = await publish("mine", a.key);
    expect((await post(`/v1/accounts/${a.accountId}/suspend`, {}, FOUNDER)).status).toBe(200);
    const r = await app("/pages", { token: a.token });
    expect(r.status).toBe(303);
    expect(r.headers.get("location")).toBe("/");
    expect((await listing(a)).status).toBe(401);
    expect((await takeDown(a, mine.artifactId)).status).toBe(401);
    expect(await stateOf(mine.artifactId)).toBe(true);
    expect(await latestTakedown(mine.artifactId)).toBeUndefined();
    expect((await post(`/v1/accounts/${a.accountId}/restore`, {}, FOUNDER)).status).toBe(200);
  });

  it("keeps the existing rules for keys: a personal key still cannot see the house's pages, and the house person's rule is not given to a key", async () => {
    const a = await person();
    await publish("house page", KEY);
    expect(((await (await call("/v1/artifacts", { headers: headers(a.key) })).json<any>()).artifacts as any[]).length).toBe(0);
    const house = await session(HOUSE_ID);
    const made = await (await post(`/v1/accounts/${house.accountId}/keys`, {}, FOUNDER)).json<{ key: string }>();
    expect(((await (await call("/v1/artifacts", { headers: headers(made.key) })).json<any>()).artifacts as any[]).length).toBe(0);
  });
});
