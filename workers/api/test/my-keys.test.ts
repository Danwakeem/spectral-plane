// "Keys" on the app: a signed-in person makes, sees and revokes their agent keys (T-0066, R-0010 §3 steps 4 to 8).
// One group of tests per line of the task's threat model. A session is made with the core's own sign-in; the key
// the page shows is then used at the address the page shows.
// T-0113: the list and Revoke are the React app's, read and changed over `/_api/keys` (app-access-account.test.ts has the adapter's own groups).
// T-0219: Make a key is the app's too: `POST /_api/keys/make` answers the new key once as JSON, and the dialog of the app shows it. The server-rendered
// "key shown once" page and its form post are gone (`POST /keys` is an unknown route). `revoke` answers in the old form's words
// (`/keys?done=…` became `/access?done=…`) so that each case keeps its assertion.
import { readSession, signIn } from "@spectral/core";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../src/index";
import { artifactStore } from "../src/store";
import { call, env, headers, META, migrate } from "./helpers";

const APP = "https://app.speck.page";
const FOUNDER = "founder-test-key";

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

let nextGithub = 9000;
interface Person {
  accountId: string;
  token: string;
  csrf: string;
}
/** A person who signed in (so they have an account and a session) and no key yet. */
async function person(): Promise<Person> {
  const ctx = { principal: null, store: artifactStore(env), now: new Date() };
  const signed = await signIn({ provider: "github", subject: String(nextGithub++), name: "someone" }, ctx);
  if (!signed.ok) throw new Error("sign-in");
  const read = await readSession({ token: signed.value.token }, ctx);
  if (!read.ok) throw new Error("session");
  return { accountId: signed.value.accountId, token: signed.value.token, csrf: read.value.csrf };
}

const SECURITY = "default-src 'none'; style-src 'self'; img-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'";
const JSON_POLICY = "default-src 'none'; frame-ancestors 'none'";
async function app(path: string, init: RequestInit & { token?: string | null } = {}) {
  const { token, ...rest } = init;
  const request = new Request(APP + path, { redirect: "manual", ...rest });
  if (token) request.headers.set("Cookie", `__Host-session=${token}`);
  const response = await worker.fetch(request as never, env);
  // One of the three policies of the app's host: the server-rendered pages', the JSON routes', the React shell's.
  expect([SECURITY, JSON_POLICY].includes(response.headers.get("content-security-policy")!) || response.headers.get("content-security-policy")!.startsWith("default-src 'none'; script-src 'self'; style-src 'self' 'nonce-"), path).toBe(true);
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
/** A make over the JSON route (T-0219): the answer is `{key}` once, or a refusal. */
const make = (p: Person, name = "laptop", over: Partial<Parameters<typeof form>[1]> = {}) =>
  app("/_api/keys/make", {
    method: "POST",
    token: over.token === undefined ? p.token : over.token,
    headers: { "Content-Type": over.type ?? "application/json", ...(over.origin === null ? {} : { Origin: over.origin ?? APP }) },
    body: JSON.stringify({ ...((over.csrf ?? p.csrf) === null || over.csrf === null ? {} : { csrf: over.csrf ?? p.csrf }), name, ...over.fields }),
  });
/** The key a successful make answered. */
const madeKey = async (p: Person, name = "laptop") => {
  const response = await make(p, name);
  expect(response.status).toBe(200);
  return ((await response.json()) as { key: string }).key;
};
/** A revoke over the JSON route: `location` is where the form sent the person, by the outcome the route answered. */
const revoke = async (p: Person, keyId: string, over: Partial<Parameters<typeof form>[1]> = {}) => {
  const response = await app("/_api/keys/revoke", {
    method: "POST",
    token: over.token === undefined ? p.token : over.token,
    headers: { "Content-Type": over.type ?? "application/json", ...(over.origin === null ? {} : { Origin: over.origin ?? APP }) },
    body: JSON.stringify({ ...((over.csrf ?? p.csrf) === null || over.csrf === null ? {} : { csrf: over.csrf ?? p.csrf }), ...over.fields, keyId: over.fields?.keyId ?? keyId }),
  });
  return { status: response.status, location: response.status === 200 ? "/access?done=revoked" : response.status === 404 ? "/access?done=refused" : null };
};
interface KeyRow { id: string; name: string; createdAt: string; inUse: boolean }
/** What the screen is given: the keys by handle, name, time and state, and how many are in use. */
const keysList = async (p: Person) => {
  const response = await app("/_api/keys", { token: p.token });
  return (await response.json()) as { keys: KeyRow[]; inUse: number; max: number };
};
const keyIds = async (p: Person) =>
  (await env.DB.prepare("SELECT id FROM account_keys WHERE account_id = ? ORDER BY created_at, id").bind(p.accountId).all<{ id: string }>()).results.map((r) => r.id);
const liveCount = async (p: Person) =>
  (await env.DB.prepare("SELECT COUNT(*) AS n FROM account_keys WHERE account_id = ? AND revoked_at IS NULL").bind(p.accountId).first<{ n: number }>())!.n;

const mcp = (address: string, key: string, name: string, args: unknown) =>
  worker.fetch(
    new Request(address, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
    }) as never,
    env,
  );
const publishVia = async (address: string, key: string, title: string) => {
  const response = await mcp(address, key, "publish_artifact", { title, html: `<!doctype html>${META}<p>${title}</p>` });
  const text = await response.text();
  const data = text.startsWith("{") ? text : /^data: ([^\r\n]*)/m.exec(text)![1]!;
  return { status: response.status, message: JSON.parse(data) };
};

describe("making a key", () => {
  it("answers the key once as JSON, no-store, and a key made there publishes at /mcp and lists on /pages", async () => {
    const a = await person();
    expect((await keysList(a)).keys).toEqual([]);
    const response = await make(a);
    expect(response.status).toBe(200);
    // Not cached, no cookie, no redirect; the answer is the key and nothing else.
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("set-cookie")).toBeNull();
    expect(response.headers.get("location")).toBeNull();
    const answer = (await response.json()) as Record<string, string>;
    expect(Object.keys(answer)).toEqual(["key"]);
    const key = answer.key!;
    expect(key).toMatch(/^[a-z0-9]{52}$/);

    // The key publishes at the address on which /mcp answers for a personal key, and the person's list then shows the page.
    const published = await publishVia(`${APP}/mcp`, key, "from my laptop");
    expect(published.message.result.isError).toBe(false);
    expect(JSON.stringify(await (await app("/_api/pages", { token: a.token })).json())).toContain("from my laptop");

    // Only its SHA-256 is stored, and the key is in no other answer: not a screen, not a list.
    const rows = JSON.stringify((await env.DB.prepare("SELECT * FROM account_keys").all()).results);
    expect(rows).not.toContain(key);
    for (const path of ["/keys", "/pages", "/access", "/access?done=full", "/account", "/_api/keys", "/_api/pages", "/_api/agents", "/_api/account", "/_api/session"]) expect(await (await app(path, { token: a.token })).text(), path).not.toContain(key);
    const listed = await keysList(a);
    expect(listed.keys).toEqual([{ id: expect.any(String), name: "laptop", createdAt: expect.stringMatching(/^\d{4}-/), inUse: true, defaultSpace: null }]);
    expect(JSON.stringify(listed)).not.toContain(key);
  });

  it("writes the key to no log line, and the make answer is the only place it appears", async () => {
    const logs = [vi.spyOn(console, "log"), vi.spyOn(console, "info"), vi.spyOn(console, "warn"), vi.spyOn(console, "error")];
    const a = await person();
    const key = await madeKey(a);
    await keysList(a);
    await publishVia(`${APP}/mcp`, key, "x");
    expect(JSON.stringify(logs.flatMap((l) => l.mock.calls))).not.toContain(key);
  });

  it("answers a name that is not allowed with invalid_request and makes nothing", async () => {
    const a = await person();
    for (const name of ["", "x".repeat(65), "café", "\u{1F600}"]) {
      const response = await make(a, name);
      expect([response.status, ((await response.json()) as { error: { code: string } }).error.code], name).toEqual([400, "invalid_request"]);
    }
    expect(await keyIds(a)).toEqual([]);
    // The words for it are the dialog's (browser test, keys: "answers a name that is not allowed ...").
  });

  it("treats the name as text: markup in it is a plain string in the list and is not in the answer", async () => {
    const a = await person();
    const name = `<b>"x"</b> & <script>1</script>`;
    const response = await make(a, name);
    expect(await response.text()).not.toContain("script");
    expect((await keysList(a)).keys[0]!.name).toBe(name);
  });

  it("allows 5 keys in use, says so plainly for a sixth, and allows one more after a revoke", async () => {
    const a = await person();
    for (let i = 0; i < 5; i++) expect((await make(a, `k${i}`)).status).toBe(200);
    const sixth = await make(a, "k5");
    expect([sixth.status, ((await sixth.json()) as { error: { code: string } }).error.code]).toEqual([409, "conflict"]);
    expect(await liveCount(a)).toBe(5);
    // The screen says so and stops offering the form (browser test, access-account-react: "stops offering Make a key at five keys in use").
    expect(await keysList(a)).toMatchObject({ inUse: 5, max: 5 });
    const [first] = await keyIds(a);
    expect((await revoke(a, first!)).location).toBe("/access?done=revoked");
    expect(await keysList(a)).toMatchObject({ inUse: 4, max: 5 });
    expect((await make(a, "k5")).status).toBe(200);
    expect(await liveCount(a)).toBe(5);
  });
});

describe("revoking a key", () => {
  it("refuses the key on its next request, over /mcp and /v1, and the list says Revoked with no button", async () => {
    const a = await person();
    const key = await madeKey(a);
    expect((await publishVia(`${APP}/mcp`, key, "before")).message.result.isError).toBe(false);
    const [id] = await keyIds(a);
    expect((await revoke(a, id!)).location).toBe("/access?done=revoked");
    // Refused at the app's /mcp, where OAuth for connectors is on: the 401 that says where to sign in (oauth.test.ts).
    expect((await publishVia(`${APP}/mcp`, key, "after")).status).toBe(401);
    const v1 = await call("/v1/artifacts", { method: "POST", headers: headers(key, { "Content-Type": "application/json" }), body: "{}" });
    expect(v1.status).toBe(401);
    expect((await keysList(a)).keys).toEqual([{ id, name: "laptop", createdAt: expect.stringMatching(/^\d{4}-/), inUse: false, defaultSpace: null }]);
    // Revoking again is harmless.
    expect((await revoke(a, id!)).location).toBe("/access?done=revoked");
  });

  it("answers another account's key id, a made-up one and a malformed one identically, and changes nothing", async () => {
    const a = await person();
    const b = await person();
    const key = await madeKey(b, "bs key");
    const [bId] = await keyIds(b);
    const answers = [];
    for (const id of [bId!, crypto.randomUUID(), "not-an-id", "", "' OR 1=1 --"]) {
      const response = await revoke(a, id);
      answers.push([response.status, response.location]);
    }
    expect(new Set(answers.map((x) => JSON.stringify(x))).size).toBe(1);
    expect(answers[0]).toEqual([404, "/access?done=refused"]);
    expect(await liveCount(b)).toBe(1);
    expect((await publishVia(`${APP}/mcp`, key, "still works")).message.result.isError).toBe(false);
  });

  it("lists only the person's own keys", async () => {
    const a = await person();
    const b = await person();
    await make(a, "alpha");
    await make(b, "bravo");
    const text = JSON.stringify(await keysList(a));
    expect(text).toContain("alpha");
    expect(text).not.toContain("bravo");
  });
});

describe("a forged form makes nothing and revokes nothing", () => {
  it("refuses a wrong, missing, speck.page or look-alike Origin; a missing or another session's token; a wrong body type; an oversized body; a GET", async () => {
    // Make and Revoke are the JSON routes, whose own body type is JSON.
    const a = await person();
    const other = await person();
    await make(a, "mine");
    const [id] = await keyIds(a);
    const before = await keyIds(a);
    const bad: Array<Partial<Parameters<typeof form>[1]>> = [
      { origin: null },
      { origin: "https://speck.page" },
      { origin: "https://app.speck.page.evil.example" },
      { origin: "http://app.speck.page" },
      { origin: "null" },
      { csrf: null },
      { csrf: "" },
      { csrf: other.csrf },
      { type: "application/x-www-form-urlencoded" },
      { type: "text/plain" },
      { fields: { pad: "y".repeat(5000) } },
    ];
    for (const over of bad) expect((await make(a, "forged", over)).status, JSON.stringify(over).slice(0, 80)).toBe(403);
    for (const over of bad.filter((o) => o.type === undefined && !o.fields)) expect((await revoke(a, id!, over)).status, JSON.stringify(over).slice(0, 80)).toBe(403);
    expect((await revoke(a, id!, { type: "application/x-www-form-urlencoded" })).status).toBe(403);
    expect((await revoke(a, id!, { fields: { pad: "y".repeat(5000) } })).status).toBe(403);
    expect((await make(a, "no cookie", { token: null })).status).toBe(401);
    expect((await revoke(a, id!, { token: null })).status).toBe(401);
    // Nothing is made or revoked by a GET: the old form's address is the screen's redirect, the change's address is not a route.
    for (const [path, status] of [[`/keys?name=get&csrf=${a.csrf}`, 303], [`/_api/keys/make?name=get&csrf=${a.csrf}`, 404], [`/keys/revoke?keyId=${id}&csrf=${a.csrf}`, 404], [`/_api/keys/revoke?keyId=${id}&csrf=${a.csrf}`, 404], [`/access?name=get&csrf=${a.csrf}`, 200]] as const) {
      expect((await app(path, { token: a.token })).status, path).toBe(status);
    }
    expect(await keyIds(a)).toEqual(before);
    expect(await liveCount(a)).toBe(1);
  });

  it("is not moved by a key, and a session gives no access to /v1 or /mcp", async () => {
    const a = await person();
    const key = await madeKey(a);
    // A key in the app's Authorization header is no session.
    const withKey = await app("/keys", { headers: { Authorization: `Bearer ${key}` } });
    expect(withKey.status).toBe(303);
    const post = await app("/_api/keys/make", { method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", Origin: APP }, body: JSON.stringify({ csrf: a.csrf, name: "from key" }) });
    expect(post.status).toBe(403);
    expect(await keyIds(a)).toHaveLength(1);
    // A session cookie is no key.
    const viaCookie = await worker.fetch(
      new Request(`${APP}/mcp`, {
        method: "POST",
        headers: { Cookie: `__Host-session=${a.token}`, "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "publish_artifact", arguments: { title: "x", html: `<!doctype html>${META}<p>x</p>` } } }),
      }) as never,
      env,
    );
    expect(viaCookie.status).toBe(401);
    expect((await call("/v1/artifacts", { headers: { Cookie: `__Host-session=${a.token}` } })).status).toBe(401);
  });
});

describe("a suspended account", () => {
  it("can make no key, and its keys stay refused", async () => {
    const a = await person();
    const key = await madeKey(a);
    expect((await call(`/v1/accounts/${a.accountId}/suspend`, { method: "POST", headers: headers(FOUNDER, { "Content-Type": "application/json" }), body: "{}" })).status).toBe(200);
    const response = await make(a, "late");
    expect([401, 403]).toContain(response.status);
    expect(await keyIds(a)).toHaveLength(1);
    expect((await publishVia(`${APP}/mcp`, key, "x")).status).toBe(401);
    expect((await app("/keys", { token: a.token })).status).toBe(303);
  });
});

describe("the old form post and address", () => {
  it("has no server-rendered make form any more: POST /keys is an unknown route and makes nothing", async () => {
    const a = await person();
    const response = await form("/keys", { token: a.token, csrf: a.csrf, fields: { name: "old" } });
    expect(response.status).toBe(404);
    expect(await keyIds(a)).toEqual([]);
  });

  it("sends a person with no session from /keys to the home page", async () => {
    const response = await app("/keys");
    expect([response.status, response.headers.get("location")]).toEqual([303, "/"]);
  });
});
