// "My pages" on the app: a signed-in person lists, opens, takes down and puts back their pages (T-0064, R-0010 §6.3).
// One group of tests per line of the task's threat model. A session is made with the core's own sign-in (GitHub is
// not involved: sign-in.test.ts covers that); pages are published over HTTP with the keys of the accounts.
import { readSession, sha256Hex, signIn, viewArtifact } from "@spectral/core";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../src/index";
import { resetFlags } from "../src/flags";
import { artifactStore } from "../src/store";
import { call, E2E_KEY, env, headers, httpPublish, KEY, linkIdOf, META, migrate, tool, rpc } from "./helpers";

const APP = "https://app.speck.page";
const FOUNDER = "founder-test-key";
const HOUSE_ID = 1753824;
const page = (title: string) => ({ title, html: `<!doctype html>${META}<p>${title}</p>` });

beforeAll(migrate);
beforeEach(async () => {
  resetFlags();
  // Every flag is on, so that the core's rules are what refuses.
  vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
    const body = JSON.parse(init!.body as string);
    return Response.json({
      flags: Object.fromEntries(body.flag_keys_to_evaluate.map((k: string) => [k, { enabled: true }])),
      errorsWhileComputingFlags: false,
    });
  });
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

const SECURITY = "default-src 'none'; style-src 'self'; img-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'";
async function app(path: string, init: RequestInit & { token?: string | null } = {}) {
  const { token, ...rest } = init;
  const request = new Request(APP + path, { redirect: "manual", ...rest });
  if (token) request.headers.set("Cookie", `__Host-session=${token}`);
  const response = await worker.fetch(request as never, env);
  expect(response.headers.get("content-security-policy"), path).toBe(SECURITY);
  expect(response.headers.get("cache-control"), path).toBe("no-store");
  return response;
}
const form = (path: string, p: { token: string | null; csrf?: string | null; origin?: string | null; fields?: Record<string, string>; type?: string }) =>
  app(path, {
    method: "POST",
    token: p.token,
    headers: { "Content-Type": p.type ?? "application/x-www-form-urlencoded", ...(p.origin === null ? {} : { Origin: p.origin ?? APP }) },
    body: new URLSearchParams({ ...(p.csrf === null ? {} : { csrf: p.csrf ?? "" }), ...p.fields }).toString(),
  });
const takeDown = (p: { token: string; csrf: string }, artifactId: string, over: Partial<Parameters<typeof form>[1]> = {}) =>
  form("/pages/take-down", { token: p.token, csrf: p.csrf, fields: { artifactId }, ...over });
const putBack = (p: { token: string; csrf: string }, artifactId: string, takedownId: string, over: Partial<Parameters<typeof form>[1]> = {}) =>
  form("/pages/put-back", { token: p.token, csrf: p.csrf, fields: { artifactId, takedownId }, ...over });
const listing = async (p: { token: string }, query = "") => (await app(`/pages${query}`, { token: p.token })).text();
const titlesIn = (html: string) => [...html.matchAll(/<h2>(.*?)<\/h2>/g)].map((m) => m[1]);
const stateOf = async (artifactId: string) =>
  (await env.DB.prepare("SELECT EXISTS (SELECT 1 FROM links WHERE artifact_id = ? AND revoked_at IS NULL) AS live").bind(artifactId).first<{ live: number }>())!.live === 1;
const latestTakedown = async (artifactId: string) =>
  (await env.DB.prepare("SELECT id FROM takedowns WHERE artifact_id = ? ORDER BY id DESC LIMIT 1").bind(artifactId).first<{ id: number }>())?.id;

describe("the list", () => {
  it("shows an empty sentence, then the person's pages newest first with title, dates, versions and state", async () => {
    const a = await person();
    expect(await listing(a)).toContain("Connect an agent to publish your first page");
    const first = await publish("first page", a.key);
    const second = await publish("second page", a.key);
    expect((await post(`/v1/artifacts/${second.artifactId}/versions`, { baseVersion: 1, ...page("second page v2") }, a.key)).status).toBe(201);
    const html = await listing(a);
    expect(titlesIn(html)).toEqual(["second page v2", "first page"]);
    expect(html).toMatch(/>Shown<\/span>[\s\S]*?<dt>Made<\/dt><dd>\d{4}-\d\d-\d\d \d\d:\d\d UTC<\/dd><dt>Updated<\/dt><dd>\d{4}-\d\d-\d\d \d\d:\d\d UTC<\/dd><dt>Versions<\/dt><dd>2<\/dd>/);
    expect(html).toMatch(/>Shown<\/span>[\s\S]*?<dt>Made<\/dt>[\s\S]*?<dt>Versions<\/dt><dd>1<\/dd>/);
    expect(await stateOf(first.artifactId)).toBe(true);
  });

  it("is 50 a page with a plain Older link that continues exactly where the page ended", async () => {
    const a = await person();
    const ids: string[] = [];
    for (let i = 0; i < 52; i++) ids.push((await publish(`p${String(i).padStart(2, "0")}`, a.key)).artifactId);
    const one = await listing(a);
    expect(titlesIn(one)).toHaveLength(50);
    expect(titlesIn(one)[0]).toBe("p51");
    const older = /<a class="button outline" href="(\/pages\?before=[A-Za-z0-9_-]+)">Older<\/a>/.exec(one)![1]!;
    const two = await listing(a, older.slice("/pages".length));
    expect(titlesIn(two)).toEqual(["p01", "p00"]);
    expect(two).not.toContain(">Older<");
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
      answers.push([r.status, r.headers.get("location")]);
    }
    expect(new Set(answers.map((x) => JSON.stringify(x))).size).toBe(1);
    expect(answers[0]).toEqual([303, "/pages?done=refused"]);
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
    expect((await takeDown(b, theirs.artifactId)).headers.get("location")).toBe("/pages?done=down");
    expect((await takeDown(a, mine.artifactId)).headers.get("location")).toBe("/pages?done=down");
    const theirTakedown = String(await latestTakedown(theirs.artifactId));
    const myTakedown = String(await latestTakedown(mine.artifactId));
    expect((await putBack(a, theirs.artifactId, theirTakedown)).headers.get("location")).toBe("/pages?done=refused");
    // Mine, but with the number of the other page's take-down: not the latest of mine, so nothing is undone.
    expect((await putBack(a, mine.artifactId, theirTakedown)).headers.get("location")).toBe("/pages?done=stale");
    expect(await stateOf(theirs.artifactId)).toBe(false);
    expect(await stateOf(mine.artifactId)).toBe(false);
    expect((await putBack(a, mine.artifactId, myTakedown)).headers.get("location")).toBe("/pages?done=up");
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
    expect(titlesIn(bad)).toEqual([]);
    expect(bad).toContain("not valid");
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
    expect((await takeDown(house as Person, houseKeyPage.artifactId)).headers.get("location")).toBe("/pages?done=down");
    expect(await stateOf(houseKeyPage.artifactId)).toBe(false);
    expect((await putBack(house as Person, houseKeyPage.artifactId, String(await latestTakedown(houseKeyPage.artifactId)))).headers.get("location")).toBe("/pages?done=up");
    expect((await takeDown(house as Person, other.artifactId)).headers.get("location")).toBe("/pages?done=refused");
    const e2e = (await env.DB.prepare("SELECT id FROM artifacts WHERE created_by = 'e2e'").first<{ id: string }>())!.id;
    expect((await takeDown(house as Person, e2e)).headers.get("location")).toBe("/pages?done=refused");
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
    const r = await worker.fetch(new Request(`${APP}/pages`, { headers: { Cookie: `__Host-session=${s.token}` } }) as never, bare);
    expect(titlesIn(await r.text())).toEqual([]);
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
    for (const over of [{ csrf: null }, { csrf: "" }, { csrf: "0".repeat(64) }, { csrf: b.csrf }, { token: null }, { token: "f".repeat(64) }, { type: "text/plain" }, { type: "application/json" }] as const) {
      expect((await takeDown(a, mine.artifactId, over)).status, JSON.stringify(over)).toBe(403);
    }
    expect(await stateOf(mine.artifactId)).toBe(true);
    await takeDown(a, mine.artifactId);
    const id = String(await latestTakedown(mine.artifactId));
    for (const over of [{ csrf: null }, { csrf: b.csrf }, { token: null }, { type: "text/plain" }] as const) {
      expect((await putBack(a, mine.artifactId, id, over)).status, JSON.stringify(over)).toBe(403);
    }
    expect(await stateOf(mine.artifactId)).toBe(false);
  });

  it("changes nothing on GET: not by the form's address, with the form's fields in the query, nor by any parameter of /pages", async () => {
    const a = await person();
    const mine = await publish("mine", a.key);
    const q = `?csrf=${a.csrf}&artifactId=${mine.artifactId}`;
    for (const path of [`/pages/take-down${q}`, `/pages/put-back${q}&takedownId=1`, `/pages?done=down&artifactId=${mine.artifactId}`, `/pages${q}`]) {
      await app(path, { token: a.token });
    }
    expect(await stateOf(mine.artifactId)).toBe(true);
    expect(await latestTakedown(mine.artifactId)).toBeUndefined();
  });

  it("refuses a form that carries the person's key as a bearer instead of a session, and an Authorization header never signs anyone in", async () => {
    const a = await person();
    const mine = await publish("mine", a.key);
    const r = await app("/pages/take-down", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Origin: APP, Authorization: `Bearer ${a.key}` },
      body: new URLSearchParams({ csrf: a.csrf, artifactId: mine.artifactId }).toString(),
    });
    expect(r.status).toBe(403);
    expect((await app("/pages", { headers: { Authorization: `Bearer ${a.key}` } })).status).toBe(303);
    expect(await stateOf(mine.artifactId)).toBe(true);
  });

  it("refuses a form this app did not write: no page, an oversized body, or a take-down number that is not a number", async () => {
    const a = await person();
    const mine = await publish("mine", a.key);
    expect((await form("/pages/take-down", { token: a.token, csrf: a.csrf, fields: {} })).headers.get("location")).toBe("/pages?done=refused");
    expect((await form("/pages/take-down", { token: a.token, csrf: a.csrf, fields: { artifactId: mine.artifactId, pad: "x".repeat(5000) } })).status).toBe(403);
    await takeDown(a, mine.artifactId);
    for (const bad of ["", "0", "-1", "1.5", "1e2", "abc", "99999999999999999999"]) {
      expect((await putBack(a, mine.artifactId, bad)).headers.get("location"), bad).not.toBe("/pages?done=up");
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
    expect(down.status).toBe(303);
    expect(down.headers.get("location")).toBe("/pages?done=down");
    const html = await listing(a, "?done=down");
    expect(html).toContain("The page was taken down.");
    expect(html).toContain(">Taken down</span>");
    expect(html).toContain(">Put back<");
    expect(html).not.toContain(">Take down<");
    expect(html).not.toContain(">Open<");
    // The viewer's own read: the same one the viewer calls.
    expect((await viewArtifact({ linkId: mine.link }, { store: artifactStore(env) })).ok).toBe(false);
    const up = await putBack(a, mine.artifactId, /name="takedownId" value="(\d+)"/.exec(html)![1]!);
    expect(up.headers.get("location")).toBe("/pages?done=up");
    expect((await viewArtifact({ linkId: mine.link }, { store: artifactStore(env) })).ok).toBe(true);
    const back = await listing(a, "?done=up");
    expect(back).toContain(">Shown</span>");
    expect(back).toContain(">Take down<");
  });

  it("does not undo a take-down the founder made, from the list or by a crafted form, and says whose it is", async () => {
    const a = await person();
    const mine = await publish("mine", a.key);
    expect((await post(`/v1/artifacts/${mine.artifactId}/take-down`, {}, FOUNDER)).status).toBe(201);
    const html = await listing(a);
    expect(html).toContain("Taken down by the person who runs the service");
    expect(html).not.toContain(">Put back<");
    expect(html).not.toContain(">Take down<");
    const id = String(await latestTakedown(mine.artifactId));
    const r = await putBack(a, mine.artifactId, id);
    expect(r.headers.get("location")).toBe("/pages?done=founder");
    expect(await listing(a, "?done=founder")).toContain("only they can put it back");
    // Taking it down again does not give the owner a way round: the put-back is refused and the list still says whose it is.
    await takeDown(a, mine.artifactId);
    expect((await putBack(a, mine.artifactId, String(await latestTakedown(mine.artifactId)))).status).toBe(303);
    expect(await stateOf(mine.artifactId)).toBe(false);
    const again = await listing(a);
    expect(again).toContain("Taken down by the person who runs the service");
    expect(again).not.toContain(">Put back<");
  });

  it("says the founder's take-down is in force even when an owner's row is the latest (older data), and adds no row by taking down again", async () => {
    const a = await person();
    const mine = await publish("mine", a.key);
    expect((await post(`/v1/artifacts/${mine.artifactId}/take-down`, {}, FOUNDER)).status).toBe(201);
    const rowsBefore = (await env.DB.prepare("SELECT COUNT(*) AS n FROM takedowns WHERE artifact_id = ?").bind(mine.artifactId).first<{ n: number }>())!.n;
    // Taking down a page that is down is refused and writes no row.
    const again = await takeDown(a, mine.artifactId);
    expect(again.headers.get("location")).toBe("/pages?done=stale");
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM takedowns WHERE artifact_id = ?").bind(mine.artifactId).first<{ n: number }>())!.n).toBe(rowsBefore);
    // An owner's row after the founder's, as older data may hold it.
    const legacy = (await env.DB.prepare("INSERT INTO takedowns (artifact_id, created_at, created_by) VALUES (?, ?, 'agent:legacy') RETURNING id")
      .bind(mine.artifactId, new Date().toISOString())
      .first<{ id: number }>())!.id;
    const r = await putBack(a, mine.artifactId, String(legacy));
    expect(r.headers.get("location")).toBe("/pages?done=founder");
    expect(await stateOf(mine.artifactId)).toBe(false);
  });

  it("never puts back an older take-down over a newer one (a stale form)", async () => {
    const a = await person();
    const mine = await publish("mine", a.key);
    await takeDown(a, mine.artifactId);
    const old = String(await latestTakedown(mine.artifactId));
    await putBack(a, mine.artifactId, old);
    await takeDown(a, mine.artifactId);
    expect((await putBack(a, mine.artifactId, old)).headers.get("location")).toBe("/pages?done=stale");
    expect(await stateOf(mine.artifactId)).toBe(false);
  });
});

describe("the stored link opens a page for anyone who reads it, so it appears only in the owner's own list", () => {
  it("offers Open, as a plain noreferrer link to the viewer, for a shown page whose link was kept; and says so for an older page", async () => {
    const a = await person();
    const fresh = await publish("fresh", a.key);
    const old = await publish("old", a.key);
    await env.DB.prepare("UPDATE links SET link_id = NULL WHERE artifact_id = ?").bind(old.artifactId).run();
    const html = await listing(a);
    // The drawing (an icon, icons.ts) is not part of what this checks: the link, its class, its rel and its word are.
    expect(html.replace(/<svg[\s\S]*?<\/svg>/g, "")).toContain(`<a class="button outline sm" href="${fresh.viewUrl}" rel="noreferrer">Open</a>`);
    expect(html).not.toContain(old.link);
    expect(html).toContain("The link to this page was not kept");
    expect(html.match(/>Open</g)).toHaveLength(1);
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
    for (const who of [b, house]) expect(await listing(who)).not.toContain(mine.link);
    expect(await listing(a)).toContain(mine.link);
    expect(await (await app("/pages")).text()).not.toContain(mine.link);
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
    await take(await takeDown(a, mine.artifactId));
    await take(await takeDown(a, mine.artifactId, { origin: "https://evil.example" }));
    await take(await putBack(a, mine.artifactId, "999"));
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
  it("escapes a title everywhere it is shown, and links only to speck.page/a/… (ours) or the app's own paths", async () => {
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
    const html = await listing(a);
    const body = html.slice(html.indexOf("<main"));
    expect(titlesIn(body)).toHaveLength(evil.length);
    expect(body).not.toMatch(/<script|<img|<b>|<a href="https:\/\/evil/);
    // The only tags in the page are ours.
    // (The icons' own tags are checked by app-design.test.ts: each drawing must be one icons.ts wrote.)
    const tags = new Set([...body.replace(/<svg[\s\S]*?<\/svg>/g, "").matchAll(/<\/?([a-z0-9]+)/g)].map((m) => m[1]));
    expect([...tags].sort()).toEqual(["a", "body", "button", "dd", "div", "dl", "dt", "form", "h1", "h2", "html", "input", "main", "nav", "span", "strong"]);
    const all = [...body.matchAll(/<a [^>]*href="([^"]*)"/g)].map((m) => m[1]!);
    // The header's three fixed links come first (T-0066; Account, T-0091); every other link is one of the pages' and is checked as before.
    expect(all.slice(0, 3)).toEqual(["/pages", "/keys", "/account"]);
    const links = all.slice(3);
    expect(links).toHaveLength(evil.length);
    for (const href of links) expect(href).toMatch(/^https:\/\/speck\.page\/a\/[0-9a-z]{26}$/);
    const actions = [...body.matchAll(/<form [^>]*action="([^"]*)"/g)].map((m) => m[1]);
    expect(new Set(actions)).toEqual(new Set(["/pages/take-down", "/auth/sign-out"]));
    // Every attribute value is quoted by us: none holds a quote that came from a title.
    expect(body).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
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
    expect((await takeDown(a, mine.artifactId)).status).toBe(403);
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
