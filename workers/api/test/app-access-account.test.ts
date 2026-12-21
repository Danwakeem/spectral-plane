// The React app's Access and Account screens and the search on Pages (T-0111, R-0018 §5.3, B4): the session-only routes under
// /_api/ for keys, agents, the account, and the search. One group per line of the task's threat model: each tries the attack and
// shows it refused, and no JSON answer holds a key, a hash, an address or another account's data. A person is made with the core's
// own sign-in; the rest is over the Worker, as the browser does it.
import { keepProviderPicture, makeMyKey, readSession, signIn } from "@spectral/core";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../src/index";
import { agentGrants, authorizationServer } from "../src/oauth";
import { artifactStore } from "../src/store";
import { call, env, headers, httpPublish, META, migrate } from "./helpers";

const APP = "https://app.speck.page";
const JSON_POLICY = "default-src 'none'; frame-ancestors 'none'";
const REDIRECT = "http://127.0.0.1:8123/callback";
const AVATAR = "https://avatars.githubusercontent.com/u/4242?v=4";
const SHELL = /^default-src 'none'; script-src 'self'; style-src 'self' 'nonce-[0-9a-f]{64}'; font-src 'self'; img-src 'self'; connect-src 'self'; frame-src https:\/\/app\.speck\.page\/_frame\/; form-action 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'$/;
const SECRET_HASH = "f".repeat(64);

beforeAll(migrate);
beforeEach(async () => {
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    if (url.startsWith("https://avatars.githubusercontent.com/")) return new Response(png(96, 96), { headers: { "Content-Type": "image/png" } });
    return new Response("no network in tests", { status: 599 });
  });
  await env.DB.batch([
    env.DB.prepare("DELETE FROM sessions"),
    env.DB.prepare("DELETE FROM identities"),
    env.DB.prepare("DELETE FROM account_keys"),
    env.DB.prepare("DELETE FROM takedowns"),
    env.DB.prepare("DELETE FROM links"),
    env.DB.prepare("DELETE FROM versions"),
    env.DB.prepare("DELETE FROM artifacts"),
    env.DB.prepare("DELETE FROM accounts"),
  ]);
});
afterEach(() => vi.restoreAllMocks());

const u32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const text = (s: string) => [...s].map((c) => c.charCodeAt(0));
function png(width: number, height: number): Uint8Array {
  const chunk = (name: string, body: number[]) => [...u32(body.length), ...text(name), ...body, 0, 0, 0, 0];
  return new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...chunk("IHDR", [...u32(width), ...u32(height), 8, 2, 0, 0, 0]), ...chunk("IDAT", new Array(40).fill(7)), ...chunk("IEND", [])]);
}

interface Person { accountId: string; token: string; csrf: string; name: string }
let nextGithub = 31000;
async function person(name = "someone"): Promise<Person> {
  const ctx = { principal: null, store: artifactStore(env), now: new Date() };
  const subject = String(nextGithub++);
  const signed = await signIn({ provider: "github", subject, name }, ctx);
  if (!signed.ok) throw new Error("sign-in");
  const read = await readSession({ token: signed.value.token }, ctx);
  if (!read.ok) throw new Error("session");
  return { accountId: signed.value.accountId, token: signed.value.token, csrf: read.value.csrf, name };
}
const subjectOf = async (p: Person) => (await env.DB.prepare("SELECT subject FROM identities WHERE account_id = ? AND provider = 'github'").bind(p.accountId).first<{ subject: string }>())!.subject;
/** A second way on the account, as a link made it. */
const addWay = (p: Person, provider = "google") =>
  env.DB.prepare("INSERT INTO identities (provider, subject, account_id, display_name, created_at, added_how) VALUES (?, ?, ?, 'second', '2026-12-01T00:00:00.000Z', 'link')").bind(provider, `s-${nextGithub++}`, p.accountId).run();
/** A key of the person's own, made as the app's make route does: the key is in the answer and the store holds its hash. */
async function makeKey(p: Person, name: string): Promise<string> {
  const made = await makeMyKey({ token: p.token, csrf: p.csrf, name }, { store: artifactStore(env), now: new Date(), viewBase: new URL(env.VIEW_BASE), houseGithubId: env.HOUSE_GITHUB_ID });
  if (!made.ok) throw new Error("key");
  return made.value.key;
}
const keyWorks = async (key: string) => (await httpPublish({ title: "t", html: `<!doctype html>${META}<p>x</p>` }, key)).status === 201;

const app = (path: string, init: RequestInit & { token?: string | null } = {}, e = env) => {
  const { token, ...rest } = init;
  const request = new Request(APP + path, { redirect: "manual", ...rest });
  if (token) request.headers.set("Cookie", `__Host-session=${token}`);
  return worker.fetch(request as never, e);
};
/** Every JSON answer: the JSON policy, never cached, no CORS header, and no cookie unless the caller says one may end the session. */
async function api(path: string, init: RequestInit & { token?: string | null } = {}, e = env) {
  const response = await app(path, init, e);
  expect(response.headers.get("content-security-policy"), path).toBe(JSON_POLICY);
  expect(response.headers.get("cache-control"), path).toBe("no-store");
  expect(response.headers.get("content-type")).toBe("application/json; charset=utf-8");
  expect([...response.headers.keys()].filter((h) => h.startsWith("access-control-")), path).toEqual([]);
  expect(response.headers.has("set-cookie"), path).toBe(false);
  return { status: response.status, body: (await response.json()) as any };
}
const change = (path: string, p: { token: string | null; csrf?: unknown; origin?: string | null; type?: string; fields?: Record<string, unknown>; extra?: Record<string, string>; raw?: string }, e = env) =>
  api(path, {
    method: "POST",
    token: p.token,
    headers: { "Content-Type": p.type ?? "application/json", ...(p.origin === null ? {} : { Origin: p.origin ?? APP }), ...p.extra },
    body: p.raw ?? JSON.stringify({ ...(p.csrf === undefined ? {} : { csrf: p.csrf }), ...p.fields }),
  }, e);
const OUT = { status: 401, body: { error: { code: "unauthorized" } } };

/** Everything these routes could change, as rows: a refused request leaves all of it as it was. */
const snapshot = async () =>
  JSON.stringify(
    await Promise.all(["accounts", "identities", "account_keys", "sessions", "takedowns"].map(async (t) => (await env.DB.prepare(`SELECT * FROM ${t} ORDER BY 1, 2`).all()).results)),
  );

const b64url = (bytes: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
/** What the Allow page does: an authorization completed for an account. */
async function allow(accountId: string, name: string): Promise<string> {
  const api = authorizationServer(env).getOAuthApi(env);
  const clientId = (await api.createClient({ redirectUris: [REDIRECT], clientName: name, tokenEndpointAuthMethod: "none" })).clientId;
  const challenge = b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("v".repeat(43))));
  const authorize = new URL(`${APP}/authorize`);
  for (const [k, v] of Object.entries({ response_type: "code", client_id: clientId, redirect_uri: REDIRECT, state: "s", code_challenge: challenge, code_challenge_method: "S256", resource: `${APP}/mcp` })) authorize.searchParams.set(k, v);
  const request = await api.parseAuthRequest(new Request(authorize));
  await api.completeAuthorization({ request, userId: accountId, metadata: { clientName: name }, scope: [], props: {}, revokeExistingGrants: false });
  return (await agentGrants(env).listGrants(accountId)).find((g) => g.clientId === clientId)!.grantId;
}
const grantIds = async (accountId: string) => (await agentGrants(env).listGrants(accountId)).map((g) => g.grantId);

describe("the shell of Access and Account", () => {
  it("is served to a session under the shell policy, sends no session home, and answers no other method or address", async () => {
    const a = await person();
    for (const path of ["/access", "/account", "/pages"]) {
      const out = await app(path, { token: a.token });
      expect(out.status, path).toBe(200);
      expect(out.headers.get("content-security-policy"), path).toMatch(SHELL);
      expect(out.headers.get("cache-control")).toBe("no-store");
      expect(await out.text()).not.toContain(a.csrf);
      const anon = await app(path);
      expect([anon.status, anon.headers.get("location")], path).toEqual([303, "/"]);
      expect((await app(path, { token: a.token, method: "POST", headers: { Origin: APP, "Content-Type": "application/json" }, body: "{}" })).status).toBe(404);
    }
    for (const path of ["/access/", "/account/x", "/pages/x", "/access/keys"]) expect((await app(path, { token: a.token })).status, path).toBe(404);
    // The old address of Keys redirects (app-react.test.ts); the shown-once page and the step that adds a way keep the old policy.
    const OLD = "default-src 'none'; style-src 'self'; img-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'";
    expect((await app("/keys", { token: a.token })).headers.get("content-security-policy")).toBe(OLD);
  });
});

describe("GET /_api/keys, POST /_api/keys/make and POST /_api/keys/revoke", () => {
  it("lists the person's own keys by handle, name, time and state, and never a key, a hash or another account's key", async () => {
    const a = await person();
    const b = await person("someone-else");
    const mine = await makeKey(a, "laptop");
    const theirs = await makeKey(b, "B's secret laptop");
    await env.DB.prepare("INSERT INTO account_keys (id, fingerprint, account_id, name, created_at, revoked_at) VALUES ('old-1', ?, ?, 'old phone', '2026-12-01T00:00:00.000Z', '2026-12-02T00:00:00.000Z')").bind(SECRET_HASH, a.accountId).run();
    const out = await api("/_api/keys", { token: a.token });
    expect(out.status).toBe(200);
    expect(out.body.keys.map((k: any) => [k.name, k.inUse]).sort()).toEqual([["laptop", true], ["old phone", false]]);
    for (const k of out.body.keys) expect(Object.keys(k).sort()).toEqual(["createdAt", "defaultSpace", "id", "inUse", "name"]);
    expect(out.body).toMatchObject({ inUse: 1, max: 5, held: false });
    const all = JSON.stringify(out.body);
    for (const secret of [mine, theirs, SECRET_HASH, a.token, a.csrf, b.accountId, "B's secret laptop"]) expect(all).not.toContain(secret);
    expect(await api("/_api/keys")).toEqual(OUT);
  });
  it("revokes a key and the key stops working at once; another account's key is not found and keeps working", async () => {
    const a = await person();
    const b = await person();
    const key = await makeKey(a, "laptop");
    const theirs = await makeKey(b, "theirs");
    expect(await keyWorks(key)).toBe(true);
    const listed = await api("/_api/keys", { token: a.token });
    const theirId = (await api("/_api/keys", { token: b.token })).body.keys[0].id;
    expect(await change("/_api/keys/revoke", { token: a.token, csrf: a.csrf, fields: { keyId: theirId } })).toEqual({ status: 404, body: { error: { code: "not_found" } } });
    expect(await keyWorks(theirs)).toBe(true);
    expect(await change("/_api/keys/revoke", { token: a.token, csrf: a.csrf, fields: { keyId: listed.body.keys[0].id } })).toEqual({ status: 200, body: { ok: true } });
    expect(await keyWorks(key)).toBe(false);
    expect((await api("/_api/keys", { token: a.token })).body.keys[0]).toMatchObject({ inUse: false });
    for (const bad of ["x", "", null, 7, ["a"], "../x"]) expect((await change("/_api/keys/revoke", { token: a.token, csrf: a.csrf, fields: { keyId: bad } })).status, String(bad)).toBe(404);
  });
});

describe("GET /_api/agents and POST /_api/agents/revoke", () => {
  it("lists the person's own agents, revokes one, and never touches another account's", async () => {
    const a = await person();
    const b = await person();
    const mine = await allow(a.accountId, "Claude <b>Code</b>");
    const theirs = await allow(b.accountId, "Someone else's agent");
    const out = await api("/_api/agents", { token: a.token });
    expect(out.status).toBe(200);
    expect(out.body.agents).toEqual([{ id: mine, name: "Claude <b>Code</b>", allowedAt: expect.stringMatching(/^\d{4}-/), defaultSpace: null }]);
    expect(JSON.stringify(out.body)).not.toContain("Someone else's agent");
    for (const id of [theirs, "A".repeat(16), "no", ""]) expect(await change("/_api/agents/revoke", { token: a.token, csrf: a.csrf, fields: { agentId: id } }), id).toEqual({ status: 404, body: { error: { code: "not_found" } } });
    expect(await grantIds(b.accountId)).toEqual([theirs]);
    expect(await change("/_api/agents/revoke", { token: a.token, csrf: a.csrf, fields: { agentId: mine } })).toEqual({ status: 200, body: { ok: true } });
    expect(await grantIds(a.accountId)).toEqual([]);
    expect((await api("/_api/agents", { token: a.token })).body).toEqual({ agents: [] });
    expect(await api("/_api/agents")).toEqual(OUT);
  });
  it("says unavailable, in fixed words, when the grants cannot be read, and changes nothing", async () => {
    const a = await person();
    const id = await allow(a.accountId, "Mine");
    const broken = { ...env, OAUTH_KV: new Proxy(env.OAUTH_KV!, { get: () => () => { throw new Error("KV is not answering"); } }) } as typeof env;
    expect(await api("/_api/agents", { token: a.token }, broken)).toEqual({ status: 503, body: { error: { code: "unavailable" } } });
    expect((await change("/_api/agents/revoke", { token: a.token, csrf: a.csrf, fields: { agentId: id } }, broken)).status).toBe(503);
    expect(await grantIds(a.accountId)).toEqual([id]);
    // Keys are not behind the grants.
    expect((await api("/_api/keys", { token: a.token }, broken)).status).toBe(200);
  });
});

describe("GET /_api/account and the account changes", () => {
  it("answers the ways, what Add can offer, the switch and the picture: and no address, hash, email or other account", async () => {
    const a = await person("ann");
    await env.DB.prepare("UPDATE identities SET display_name = ? WHERE account_id = ?").bind("Ann <i>Lovelace</i>", a.accountId).run();
    const b = await person("bob");
    await addWay(b, "google");
    await env.DB.prepare("UPDATE identities SET email_hash = ? WHERE account_id = ?").bind(SECRET_HASH, a.accountId).run();
    const out = await api("/_api/account", { token: a.token });
    expect(out.status).toBe(200);
    expect(out.body).toEqual({
      displayName: null,
      signInName: "Ann <i>Lovelace</i>",
      picture: null,
      ways: [{ provider: "github", label: "GitHub", name: "Ann <i>Lovelace</i>", addedAt: expect.stringMatching(/^\d{4}-/), how: "first", removable: false, hasPicture: false, holdUntil: null }],
      add: expect.any(Array),
      matching: true,
      matchingLocked: false,
      newPages: "restricted",
      notice: null,
    });
    // Only a way set up here that the account lacks; each is a plain form post to today's route (never a link to a provider).
    for (const way of out.body.add) expect(Object.keys(way).sort()).toEqual(["label", "provider"]);
    expect(out.body.add.map((w: any) => w.provider)).not.toContain("github");
    const all = JSON.stringify(out.body);
    for (const secret of [SECRET_HASH, a.token, a.csrf, b.accountId, a.accountId, "bob", "avatars.githubusercontent.com"]) expect(all).not.toContain(secret);
    expect(await api("/_api/account")).toEqual(OUT);
  });
  it("sets and clears the display name; a name the core refuses comes back in the core's words, without the text sent", async () => {
    const a = await person();
    expect(await change("/_api/account/name", { token: a.token, csrf: a.csrf, fields: { name: "  Dan   the <b>man</b> " } })).toEqual({ status: 200, body: { name: "Dan the <b>man</b>" } });
    expect((await api("/_api/account", { token: a.token })).body.displayName).toBe("Dan the <b>man</b>");
    expect((await api("/_api/session", { token: a.token })).body.name).toBe("Dan the <b>man</b>");
    const long = await change("/_api/account/name", { token: a.token, csrf: a.csrf, fields: { name: "x".repeat(200) } });
    expect(long.status).toBe(400);
    expect(long.body.error).toEqual({ code: "invalid_request", message: expect.stringMatching(/^the name is 200 characters/) });
    expect(JSON.stringify(long.body)).not.toContain("xxxxx");
    expect((await change("/_api/account/name", { token: a.token, csrf: a.csrf, fields: { name: 7 } })).status).toBe(400);
    expect((await api("/_api/account", { token: a.token })).body.displayName).toBe("Dan the <b>man</b>");
    expect(await change("/_api/account/name", { token: a.token, csrf: a.csrf, fields: { name: "" } })).toEqual({ status: 200, body: { name: null } });
    expect((await api("/_api/account", { token: a.token })).body.displayName).toBeNull();
  });
  it("uses the provider's picture and removes it; the screen gets our own address for it, never the provider's", async () => {
    const a = await person();
    await keepProviderPicture({ provider: "github", subject: await subjectOf(a), address: AVATAR }, { store: artifactStore(env) });
    expect((await api("/_api/account", { token: a.token })).body.ways[0].hasPicture).toBe(true);
    expect(await change("/_api/account/picture", { token: a.token, csrf: a.csrf, fields: { provider: "github" } })).toEqual({ status: 200, body: { ok: true } });
    const shown = (await api("/_api/account", { token: a.token })).body;
    expect(shown.picture).toEqual({ url: expect.stringMatching(/^\/account\/picture\/[0-9a-z]+$/), from: "github" });
    expect(JSON.stringify(shown)).not.toContain("githubusercontent");
    expect((await app(shown.picture.url, { token: a.token })).status).toBe(200);
    expect((await change("/_api/account/picture", { token: a.token, csrf: a.csrf, fields: { provider: "google" } })).status).toBe(404);
    expect((await change("/_api/account/picture", { token: a.token, csrf: a.csrf, fields: { provider: "../x" } })).status).toBe(400);
    expect(await change("/_api/account/picture/remove", { token: a.token, csrf: a.csrf })).toEqual({ status: 200, body: { ok: true } });
    expect((await api("/_api/account", { token: a.token })).body.picture).toBeNull();
  });
  it("removes a way where it is allowed, refuses the last one, and ends the session of the way it came in by", async () => {
    const a = await person();
    expect(await change("/_api/account/ways/remove", { token: a.token, csrf: a.csrf, fields: { provider: "github" } })).toEqual({ status: 200, body: { outcome: "last", signedOut: false, holdUntil: null } });
    await addWay(a, "google");
    const ways = (await api("/_api/account", { token: a.token })).body.ways;
    expect(ways.map((w: any) => [w.provider, w.removable]).sort()).toEqual([["github", true], ["google", true]]);
    expect((await change("/_api/account/ways/remove", { token: a.token, csrf: a.csrf, fields: { provider: "nope" } })).body.outcome).toBe("none");
    expect(await change("/_api/account/ways/remove", { token: a.token, csrf: a.csrf, fields: { provider: "google" } })).toEqual({ status: 200, body: { outcome: "removed", signedOut: false, holdUntil: null } });
    expect((await api("/_api/account", { token: a.token })).body.ways).toHaveLength(1);
    // Removing the way the session came in by ends it: the answer says so and clears the cookie, and the session is gone.
    const b = await person();
    await addWay(b, "google");
    const out = await app("/_api/account/ways/remove", { method: "POST", token: b.token, headers: { Origin: APP, "Content-Type": "application/json" }, body: JSON.stringify({ csrf: b.csrf, provider: "github" }) });
    expect(out.status).toBe(200);
    expect(await out.json()).toEqual({ outcome: "removed", signedOut: true, holdUntil: null });
    expect(out.headers.get("set-cookie")).toMatch(/^__Host-session=; .*Max-Age=0/);
    expect(await api("/_api/account", { token: b.token })).toEqual(OUT);
  });
  it("turns matching off and on, and refuses to dismiss a notice this session has no right to", async () => {
    const a = await person();
    expect(await change("/_api/account/matching", { token: a.token, csrf: a.csrf, fields: { on: "0" } })).toEqual({ status: 200, body: { matching: false, locked: false, held: false } });
    expect((await api("/_api/account", { token: a.token })).body.matching).toBe(false);
    expect((await change("/_api/account/matching", { token: a.token, csrf: a.csrf, fields: { on: "1" } })).body).toMatchObject({ matching: true });
    expect((await change("/_api/account/matching", { token: a.token, csrf: a.csrf, fields: { on: true } })).status).toBe(400);
    expect((await change("/_api/account/notice/dismiss", { token: a.token, csrf: a.csrf, fields: { provider: "github" } })).status).toBe(403);
  });
});

describe("every change refuses what is not exactly the app's own, and changes nothing", () => {
  it("holds for each POST route: no session, a stranger's Origin, the wrong type, a cross-site fetch, a bearer key, bad JSON, a big body, a wrong form token", async () => {
    const a = await person("ann");
    const b = await person("bob");
    await addWay(a, "google");
    await keepProviderPicture({ provider: "github", subject: await subjectOf(a), address: AVATAR }, { store: artifactStore(env) });
    const key = await makeKey(a, "laptop");
    const keyId = (await api("/_api/keys", { token: a.token })).body.keys[0].id;
    const agentId = await allow(a.accountId, "Mine");
    const routes: [string, Record<string, unknown>][] = [
      ["/_api/keys/make", { name: "forged" }],
      ["/_api/keys/revoke", { keyId }],
      ["/_api/agents/revoke", { agentId }],
      ["/_api/account/name", { name: "Mallory" }],
      ["/_api/account/picture", { provider: "github" }],
      ["/_api/account/picture/remove", {}],
      ["/_api/account/ways/remove", { provider: "google" }],
      ["/_api/account/matching", { on: "0" }],
      ["/_api/account/notice/dismiss", { provider: "github" }],
    ];
    const before = await snapshot();
    const grantsBefore = await grantIds(a.accountId);
    for (const [path, fields] of routes) {
      const refused = async (p: Parameters<typeof change>[1], status = 403, code = "refused") => expect(await change(path, { fields, ...p }), `${path} ${JSON.stringify({ ...p, token: undefined, csrf: undefined })}`).toEqual({ status, body: { error: { code } } });
      await refused({ token: null, csrf: a.csrf }, 401, "unauthorized");
      await refused({ token: "0".repeat(64), csrf: a.csrf }, 401, "unauthorized");
      await refused({ token: a.token, csrf: a.csrf, origin: null });
      await refused({ token: a.token, csrf: a.csrf, origin: "https://speck.page" });
      await refused({ token: a.token, csrf: a.csrf, origin: "https://app.speck.page.evil.example" });
      await refused({ token: a.token, csrf: a.csrf, origin: "null" });
      await refused({ token: a.token, csrf: a.csrf, type: "application/x-www-form-urlencoded", raw: `csrf=${a.csrf}` });
      await refused({ token: a.token, csrf: a.csrf, type: "text/plain", raw: JSON.stringify({ csrf: a.csrf, ...fields }) });
      await refused({ token: a.token, csrf: a.csrf, extra: { "Sec-Fetch-Site": "same-site" } });
      await refused({ token: a.token, csrf: a.csrf, extra: { "Sec-Fetch-Site": "cross-site" } });
      await refused({ token: a.token, csrf: a.csrf, extra: { Authorization: `Bearer ${key}` } });
      await refused({ token: null, csrf: a.csrf, extra: { Authorization: `Bearer ${key}` } });
      await refused({ token: a.token, csrf: a.csrf, raw: "{not json" });
      await refused({ token: a.token, csrf: a.csrf, raw: "[]" });
      await refused({ token: a.token, csrf: a.csrf, raw: JSON.stringify({ csrf: a.csrf, ...fields, pad: "x".repeat(3000) }) });
      await refused({ token: a.token }, 403);
      await refused({ token: a.token, csrf: "" }, 403);
      await refused({ token: a.token, csrf: "0".repeat(64) }, 403);
      await refused({ token: a.token, csrf: [a.csrf] }, 403);
      // Another person's form token with this person's cookie, and the other way round.
      await refused({ token: a.token, csrf: b.csrf }, 403);
      await refused({ token: b.token, csrf: a.csrf }, 403);
      // Not a POST: an unknown address, as for any other route.
      expect((await app(path, { token: a.token })).status, path).toBe(404);
    }
    expect(await snapshot()).toBe(before);
    expect(await grantIds(a.accountId)).toEqual(grantsBefore);
    expect(await keyWorks(key)).toBe(true);
  });
  it("refuses a bearer key and a cookie-less caller on every read, too", async () => {
    const a = await person();
    const key = await makeKey(a, "laptop");
    for (const path of ["/_api/keys", "/_api/agents", "/_api/account", "/_api/pages"]) {
      expect((await api(path, { headers: { Authorization: `Bearer ${key}` } })).status, path).toBe(403);
      expect((await api(path, { token: a.token, headers: { Authorization: `Bearer ${key}` } })).status, path).toBe(403);
      expect(await api(path), path).toEqual(OUT);
    }
    // These addresses are the app's host's only.
    expect((await call("/_api/keys")).status).toBe(404);
  });
});

describe("the search on Pages: GET /_api/pages?query=", () => {
  const publish = async (title: string, key: string) => {
    const response = await httpPublish({ title, html: `<!doctype html>${META}<p>${title}</p>` }, key);
    expect(response.status).toBe(201);
  };
  it("finds the person's own pages by every word of the title, in any case; nobody else's; the same cursor", async () => {
    const a = await person();
    const b = await person();
    const ka = await makeKey(a, "a");
    const kb = await makeKey(b, "b");
    await publish("Back garden plan", ka);
    await publish("Lisbon in four days", ka);
    await publish("Garden notes", ka);
    await publish("Garden of someone else", kb);
    const titles = async (q: string) => (await api(`/_api/pages?query=${encodeURIComponent(q)}`, { token: a.token })).body.pages.map((p: any) => p.title);
    expect(await titles("garden")).toEqual(["Garden notes", "Back garden plan"]);
    expect(await titles("GARDEN plan")).toEqual(["Back garden plan"]);
    expect(await titles("  lisbon  ")).toEqual(["Lisbon in four days"]);
    expect(await titles("zzz")).toEqual([]);
    expect(await titles("50%")).toEqual([]);
    expect(JSON.stringify(await titles("garden"))).not.toContain("someone else");
    expect((await api("/_api/pages", { token: a.token })).body.pages).toHaveLength(3);
  });
  it("refuses an empty, blank or too long text as the capability does, without echoing it", async () => {
    const a = await person();
    for (const q of ["", "   ", "x".repeat(101)]) {
      const out = await api(`/_api/pages?query=${encodeURIComponent(q)}`, { token: a.token });
      expect(out, q.length.toString()).toEqual({ status: 400, body: { error: { code: "invalid_request", message: "query must be text of 1 to 100 characters" } } });
    }
    expect((await api(`/_api/pages?query=${"y".repeat(100)}`, { token: a.token })).status).toBe(200);
  });
});
