// Sign in with GitHub, sessions and the app's pages (T-0063, R-0010 §6.2 and §7). One group of tests per line of
// the task's threat model. GitHub is a stand-in that answers the three real addresses and records what it was asked.
import { sha256Hex } from "@spectral/core";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../src/index";
import { call, env, headers, httpPublish, KEY, META, migrate, ORIGIN } from "./helpers";

const APP = "https://app.speck.page";
const CALLBACK = `${APP}/auth/github/callback`;
const FOUNDER = "founder-test-key";
const CLIENT_ID = "Ov23livGiGF5NZepztQF";
const SECURITY = {
  "content-security-policy": "default-src 'none'; style-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
  "cache-control": "no-store",
  "referrer-policy": "no-referrer",
  "x-content-type-options": "nosniff",
};

beforeAll(migrate);

// --- GitHub's stand-in -------------------------------------------------------------------------------------------
type Answer = { status?: number; body?: unknown; throws?: boolean };
interface Asked { url: string; method: string; headers: Headers; body: URLSearchParams | null; redirect?: string }
let asked: Asked[];
let codes: Map<string, { token?: Answer; user?: Answer }>;
const person = (id: unknown, login: unknown) => ({ user: { body: { id, login } } });

beforeEach(async () => {
  asked = [];
  codes = new Map();
  await env.DB.batch([env.DB.prepare("DELETE FROM sessions"), env.DB.prepare("DELETE FROM accounts WHERE github_id IS NOT NULL")]);
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const entry: Asked = {
      url,
      method: init?.method ?? "GET",
      headers: new Headers(init?.headers),
      body: init?.body instanceof URLSearchParams ? init.body : null,
      redirect: init?.redirect,
    };
    asked.push(entry);
    if (url === "https://github.com/login/oauth/access_token") {
      const code = entry.body?.get("code") ?? "";
      const known = codes.get(code);
      // A code works once, as at GitHub.
      codes.delete(code);
      const answer = known?.token ?? (known ? { body: { access_token: `gho_token_for_${code}`, token_type: "bearer", scope: "" } } : { body: { error: "bad_verification_code" } });
      if (answer.throws) throw new TypeError("network");
      return Response.json(answer.body, { status: answer.status ?? 200 });
    }
    if (url === "https://api.github.com/user") {
      const code = /^Bearer gho_token_for_(.+)$/.exec(entry.headers.get("authorization") ?? "")?.[1] ?? "";
      const answer = users.get(code) ?? { status: 401, body: { message: "Bad credentials" } };
      if (answer.throws) throw new TypeError("network");
      return Response.json(answer.body, { status: answer.status ?? 200 });
    }
    return new Response("no network in tests", { status: 599 });
  });
});
afterEach(() => vi.restoreAllMocks());

// What api.github.com/user answers for a token made from a code.
const users = new Map<string, Answer>();
beforeEach(() => users.clear());
function github(code: string, who: { user: Answer; token?: Answer }) {
  codes.set(code, { token: who.token });
  users.set(code, who.user);
}

// --- a tiny browser ----------------------------------------------------------------------------------------------
async function app(path: string, init: RequestInit = {}, jar?: Jar): Promise<Response> {
  const request = new Request(APP + path, { redirect: "manual", ...init });
  if (jar?.size) request.headers.set("Cookie", [...jar].map(([k, v]) => `${k}=${v}`).join("; "));
  const response = await worker.fetch(request as never, env);
  // Every answer the app gives, whatever it is, carries the same four headers and nothing cross-origin.
  for (const [name, value] of Object.entries(SECURITY)) expect(response.headers.get(name), `${path} ${name}`).toBe(value);
  expect([...response.headers.keys()].filter((h) => h.startsWith("access-control-"))).toEqual([]);
  for (const line of response.headers.getSetCookie()) {
    const [pair] = line.split(";");
    const [name, value] = [pair!.slice(0, pair!.indexOf("=")), pair!.slice(pair!.indexOf("=") + 1)];
    if (!jar) continue;
    if (/Max-Age=0/.test(line)) jar.delete(name);
    else jar.set(name, value);
  }
  return response;
}
type Jar = Map<string, string>;
const cookieLines = (r: Response) => r.headers.getSetCookie();

/** Starts sign-in: returns the state GitHub is given. */
async function begin(jar: Jar) {
  const r = await app("/auth/github", {}, jar);
  expect(r.status).toBe(302);
  return new URL(r.headers.get("location")!).searchParams.get("state")!;
}
async function signIn(jar: Jar, code: string, who: { user: Answer; token?: Answer }) {
  github(code, who);
  const state = await begin(jar);
  return app(`/auth/github/callback?code=${code}&state=${state}`, {}, jar);
}
/** The csrf token the signed-in page carries. */
async function formToken(jar: Jar) {
  const page = await (await app("/pages", {}, jar)).text();
  return /name="csrf" value="([0-9a-f]{64})"/.exec(page)![1]!;
}
const signOutWith = (jar: Jar, csrf: string | null, origin: string | null = APP, type = "application/x-www-form-urlencoded") =>
  app("/auth/sign-out", {
    method: "POST",
    headers: { "Content-Type": type, ...(origin === null ? {} : { Origin: origin }) },
    body: csrf === null ? "" : new URLSearchParams({ csrf }).toString(),
  }, jar);
const accounts = async () => (await env.DB.prepare("SELECT id, github_id AS githubId, github_login AS login, suspended_at AS suspendedAt FROM accounts WHERE github_id IS NOT NULL ORDER BY github_id").all<any>()).results;
const sessions = async () => (await env.DB.prepare("SELECT * FROM sessions").all<any>()).results;
const suspend = (accountId: string, verb: "suspend" | "restore" = "suspend") =>
  call(`/v1/accounts/${accountId}/${verb}`, { method: "POST", headers: headers(FOUNDER, { "Content-Type": "application/json" }), body: "{}" });

describe("signing in", () => {
  it("sends the browser to GitHub with our client id, the fixed callback, a state and no scope; the state is kept in a __Host- cookie", async () => {
    const jar: Jar = new Map();
    const first = await app("/auth/github", {}, jar);
    const second = await app("/auth/github");
    expect(first.status).toBe(302);
    const to = new URL(first.headers.get("location")!);
    expect(`${to.origin}${to.pathname}`).toBe("https://github.com/login/oauth/authorize");
    expect([...to.searchParams.keys()].sort()).toEqual(["client_id", "redirect_uri", "state"]);
    expect(to.searchParams.get("client_id")).toBe(CLIENT_ID);
    expect(to.searchParams.get("redirect_uri")).toBe(CALLBACK);
    const state = to.searchParams.get("state")!;
    expect(state).toMatch(/^[0-9a-f]{64}$/);
    expect(new URL(second.headers.get("location")!).searchParams.get("state")).not.toBe(state);
    expect(cookieLines(first)).toEqual([`__Host-oauth-state=${state}; Max-Age=600; Path=/; Secure; HttpOnly; SameSite=Lax`]);
    expect(asked).toEqual([]);
  });

  it("makes an account for a new person, signs them in, and shows their GitHub name on /pages; again later it is the same account", async () => {
    const jar: Jar = new Map();
    const done = await signIn(jar, "code-1", person(4242, "octo-cat"));
    // The callback answers a page (not a redirect: SameSite=Strict) that hands over to /pages by a refresh, and sets the cookie.
    expect(done.status).toBe(200);
    expect(done.headers.get("location")).toBeNull();
    const handover = await done.text();
    expect(handover).toContain('<meta http-equiv="refresh" content="0;url=/pages">');
    expect(handover).toContain('href="/pages">Continue</a>');
    expect(handover).not.toMatch(/<script/i);
    const lines = cookieLines(done);
    const session = lines.find((l) => l.startsWith("__Host-session="))!;
    expect(session).toMatch(/^__Host-session=[0-9a-f]{64}; Max-Age=2592000; Path=\/; Secure; HttpOnly; SameSite=Strict$/);
    expect(lines).toContain("__Host-oauth-state=; Max-Age=0; Path=/; Secure; HttpOnly; SameSite=Lax");

    const pages = await app("/pages", {}, jar);
    expect(pages.status).toBe(200);
    const text = await pages.text();
    expect(text).toContain("octo-cat");
    expect(text).toContain("Sign out");
    expect(text).not.toMatch(/<script/i);
    // Its form posts to its own origin, which a browser marks `Origin: null` under no-referrer unless the page says otherwise.
    expect(text).toContain('<meta name="referrer" content="same-origin">');
    expect(await (await app("/")).text()).not.toContain('name="referrer"');
    expect(await accounts()).toMatchObject([{ githubId: 4242, login: "octo-cat" }]);
    const accountId = (await accounts())[0].id;

    // Sign out and in again: the same account, a new session.
    expect((await signOutWith(jar, await formToken(jar))).status).toBe(303);
    expect((await app("/pages", {}, jar)).status).toBe(303);
    await signIn(jar, "code-2", person(4242, "octo-cat"));
    expect((await accounts()).map((a: any) => a.id)).toEqual([accountId]);
    expect(await (await app("/pages", {}, jar)).text()).toContain("octo-cat");
  });

  it("asked GitHub exactly as documented: the code, the client secret and the callback to the token address; the access token to the user address", async () => {
    const jar: Jar = new Map();
    await signIn(jar, "code-3", person(7, "abc"));
    const [exchange, who] = asked;
    expect(exchange).toMatchObject({ url: "https://github.com/login/oauth/access_token", method: "POST", redirect: "manual" });
    expect(exchange!.headers.get("accept")).toBe("application/json");
    expect(Object.fromEntries(exchange!.body!)).toEqual({
      client_id: CLIENT_ID,
      client_secret: "test-client-secret",
      code: "code-3",
      redirect_uri: CALLBACK,
    });
    expect(who).toMatchObject({ url: "https://api.github.com/user", method: "GET", redirect: "manual" });
    expect(who!.headers.get("authorization")).toBe("Bearer gho_token_for_code-3");
    expect(who!.headers.get("accept")).toBe("application/vnd.github+json");
    expect(who!.headers.get("user-agent")).toBeTruthy();
    expect(asked).toHaveLength(2);
  });

  it("keys the account by GitHub's number, never by user name: a changed name updates it, a reused name is another account", async () => {
    const a: Jar = new Map();
    const b: Jar = new Map();
    await signIn(a, "c1", person(100, "old-name"));
    await signIn(a, "c2", person(100, "new-name"));
    expect(await accounts()).toMatchObject([{ githubId: 100, login: "new-name" }]);
    // Someone else now has the name that was 100's.
    await signIn(b, "c3", person(200, "new-name"));
    const rows = await accounts();
    expect(rows).toHaveLength(2);
    expect(rows[0].id).not.toBe(rows[1].id);
    // Each session is its own person's.
    expect(await (await app("/pages", {}, b)).text()).toContain("new-name");
  });

  it("stores only the SHA-256 of the session, and nothing of the code or the access token", async () => {
    const jar: Jar = new Map();
    await signIn(jar, "code-secret-xyz", person(55, "someone"));
    const token = jar.get("__Host-session")!;
    const rows = await sessions();
    expect(rows).toHaveLength(1);
    expect(rows[0].fingerprint).toBe(await sha256Hex(token));
    const dump = JSON.stringify({
      sessions: rows,
      accounts: (await env.DB.prepare("SELECT * FROM accounts").all()).results,
    });
    for (const secret of [token, "code-secret-xyz", "gho_token_for", "test-client-secret"]) expect(dump).not.toContain(secret);
    // 30 days.
    expect(Date.parse(rows[0].expires_at) - Date.parse(rows[0].created_at)).toBe(30 * 86_400_000);
  });
});

describe("a sign-in that is forged or replayed", () => {
  const callback = (jar: Jar, query: string) => app(`/auth/github/callback${query}`, {}, jar);
  const nobody = async () => {
    expect(await sessions()).toEqual([]);
    expect(await accounts()).toEqual([]);
  };

  it("signs nobody in on a wrong, missing or empty state, or with no state cookie", async () => {
    const jar: Jar = new Map();
    github("c", person(1, "a"));
    const state = await begin(jar);
    for (const query of [`?code=c&state=${"0".repeat(64)}`, "?code=c", "?code=c&state=", `?code=c&state=${state}x`]) {
      const r = await callback(new Map(jar), query);
      expect(r.status, query).toBe(303);
      expect(r.headers.get("location")).toBe("/?signin=failed");
      expect(cookieLines(r).join()).not.toContain("__Host-session");
    }
    // The right state, but no cookie: a state the browser never held (login CSRF).
    const bare = await callback(new Map(), `?code=c&state=${state}`);
    expect(bare.headers.get("location")).toBe("/?signin=failed");
    // A cookie with another state: someone else's flow.
    const other = await callback(new Map([["__Host-oauth-state", "f".repeat(64)]]), `?code=c&state=${state}`);
    expect(other.headers.get("location")).toBe("/?signin=failed");
    // GitHub was never asked, and the code is still unused.
    expect(asked).toEqual([]);
    await nobody();
  });

  it("uses a state once: the first answer clears it, so the same callback again signs nobody in", async () => {
    const jar: Jar = new Map();
    github("once", person(9, "nine"));
    const state = await begin(jar);
    const stateCookie = jar.get("__Host-oauth-state")!;
    const first = await callback(jar, `?code=once&state=${state}`);
    expect(first.status).toBe(200);
    expect(jar.has("__Host-oauth-state")).toBe(false);
    await env.DB.prepare("DELETE FROM sessions").run();
    // Replayed by a browser that no longer holds the cookie.
    const replay = await callback(new Map(), `?code=once&state=${state}`);
    expect(replay.headers.get("location")).toBe("/?signin=failed");
    // Even holding the cookie, GitHub has used the code up: nobody is signed in.
    const again = await callback(new Map([["__Host-oauth-state", stateCookie]]), `?code=once&state=${state}`);
    expect(again.headers.get("location")).toBe("/?signin=failed");
    expect(await sessions()).toEqual([]);
  });

  it("refuses a callback GitHub sent with an error, or with a code that is not a code, and clears the state either way", async () => {
    const jar: Jar = new Map();
    for (const query of ["&error=access_denied", "&code=", "&code=" + "a".repeat(300), "&code=a%20b"]) {
      const state = await begin(jar);
      const r = await callback(jar, `?state=${state}${query}`);
      expect(r.headers.get("location"), query).toBe("/?signin=failed");
      expect(jar.has("__Host-oauth-state")).toBe(false);
    }
    expect(asked).toEqual([]);
  });

  it("has no 'return to' parameter: the callback and the sign-in start ignore one", async () => {
    const jar: Jar = new Map();
    github("rt", person(3, "three"));
    const start = await app("/auth/github?next=https://evil.example&return_to=/x&redirect_uri=https://evil.example", {}, jar);
    const to = new URL(start.headers.get("location")!);
    expect(to.searchParams.get("redirect_uri")).toBe(CALLBACK);
    expect(start.headers.get("location")).not.toContain("evil");
    const done = await callback(jar, `?code=rt&state=${to.searchParams.get("state")}&next=https://evil.example&redirect=https://evil.example`);
    expect(done.status).toBe(200);
  });
});

describe("what GitHub answers is untrusted", () => {
  const refused = async (who: { user: Answer; token?: Answer }, reason = "failed") => {
    const jar: Jar = new Map();
    const r = await signIn(jar, "bad", who);
    expect(r.headers.get("location")).toBe(`/?signin=${reason}`);
    expect(cookieLines(r).join()).not.toContain("__Host-session=");
    expect(await sessions()).toEqual([]);
    expect(await accounts()).toEqual([]);
  };

  it.each([
    ["a number given as text", person("123", "abc")],
    ["a number that is not whole", person(1.5, "abc")],
    ["zero", person(0, "abc")],
    ["a negative number", person(-4, "abc")],
    ["a number too large to be exact", person(2 ** 60, "abc")],
    ["no number", { user: { body: { login: "abc" } } }],
    ["a user name that is not text", person(5, { x: 1 })],
    ["a user name with markup", person(5, "<script>alert(1)</script>")],
    ["a user name that is too long", person(5, "a".repeat(40))],
    ["an empty user name", person(5, "")],
    ["a body that is not an object", { user: { body: [1, 2] } }],
    ["a body that is null", { user: { body: null } }],
    ["a user answer that fails", { user: { status: 403, body: { message: "no" } } }],
    ["a user answer that redirects", { user: { status: 302, body: {} } }],
    ["no access token", { user: { body: { id: 1, login: "a" } }, token: { body: { token_type: "bearer" } } }],
    ["an access token that is not text", { user: { body: { id: 1, login: "a" } }, token: { body: { access_token: 12, token_type: "bearer" } } }],
    ["a token of another type", { user: { body: { id: 1, login: "a" } }, token: { body: { access_token: "gho_x", token_type: "mac" } } }],
    ["an error in place of a token", { user: { body: { id: 1, login: "a" } }, token: { body: { error: "bad_verification_code" } } }],
    ["a token request that fails", { user: { body: { id: 1, login: "a" } }, token: { status: 401, body: {} } }],
    ["a token answer that redirects", { user: { body: { id: 1, login: "a" } }, token: { status: 307, body: {} } }],
  ])("signs nobody in on %s", async (_name, who) => {
    await refused(who as { user: Answer; token?: Answer });
  });

  it("says GitHub did not answer, and signs nobody in, when the network fails or GitHub errors", async () => {
    await refused({ user: { throws: true }, token: { body: { access_token: "gho_token_for_bad", token_type: "bearer" } } }, "unreachable");
    await refused({ user: { body: {} }, token: { throws: true } }, "unreachable");
    await refused({ user: { body: {} }, token: { status: 502, body: {} } }, "unreachable");
    await refused({ user: { status: 503, body: {} } }, "unreachable");
  });

  it("escapes a user name wherever it is put in a page", async () => {
    // GitHub's own names cannot hold markup, and the core refuses one that does; a row written by hand shows the escaping too.
    const hostile = `<img src=x onerror=alert(1)>"'&`;
    const token = "a".repeat(64);
    await env.DB.batch([
      env.DB.prepare("INSERT INTO accounts (id, created_at, github_id, github_login) VALUES ('hostile', ?, 77, ?)").bind(new Date().toISOString(), hostile),
      env.DB.prepare("INSERT INTO sessions (fingerprint, account_id, created_at, expires_at) VALUES (?, 'hostile', ?, ?)").bind(await sha256Hex(token), new Date().toISOString(), new Date(Date.now() + 1e9).toISOString()),
    ]);
    const text = await (await app("/pages", {}, new Map([["__Host-session", token]]))).text();
    expect(text).not.toContain("<img");
    expect(text).toContain("&lt;img src=x onerror=alert(1)&gt;&quot;&#39;&amp;");
  });

  it("puts nothing from the address in the home page but a fixed sentence", async () => {
    const text = await (await app("/?signin=<script>alert(1)</script>")).text();
    expect(text).not.toMatch(/<script|alert/);
    expect(await (await app("/?signin=failed")).text()).toContain("Sign-in did not complete");
  });
});

describe("a forged request from another site", () => {
  async function signedIn() {
    const jar: Jar = new Map();
    await signIn(jar, `c${Math.random()}`, person(300 + Math.floor(Math.random() * 1e6), "victim"));
    return jar;
  }
  const stillSignedIn = async (jar: Jar) => expect((await app("/pages", {}, jar)).status).toBe(200);

  it("refuses a sign-out with a wrong or missing Origin, even from the same site (a page on speck.page), and the session still works", async () => {
    const jar = await signedIn();
    const csrf = await formToken(jar);
    for (const origin of [null, "https://speck.page", "https://evil.example", "http://app.speck.page", "https://app.speck.page.evil.example", "https://app.speck.page:8443", "null", `${APP}/`, "https://APP.speck.page"]) {
      const r = await signOutWith(jar, csrf, origin);
      expect(r.status, String(origin)).toBe(403);
      expect(cookieLines(r)).toEqual([]);
      await stillSignedIn(jar);
    }
    expect(await sessions()).toHaveLength(1);
  });

  it("refuses a sign-out without the session's form token, with another session's, or with the wrong body type", async () => {
    const jar = await signedIn();
    const other = await signedIn();
    for (const csrf of [null, "", "0".repeat(64), await formToken(other), (await formToken(jar)).toUpperCase()]) {
      expect((await signOutWith(jar, csrf)).status).toBe(403);
      await stillSignedIn(jar);
    }
    expect((await signOutWith(jar, await formToken(jar), APP, "text/plain")).status).toBe(403);
    expect((await signOutWith(jar, await formToken(jar), APP, "application/json")).status).toBe(403);
    // A request with no session cookie at all.
    expect((await signOutWith(new Map(), await formToken(jar))).status).toBe(403);
    await stillSignedIn(jar);
    await stillSignedIn(other);
  });

  it("does not sign out by GET, and changes nothing on any GET", async () => {
    const jar = await signedIn();
    const before = JSON.stringify(await sessions());
    for (const path of ["/auth/sign-out", "/auth/sign-out?csrf=" + (await formToken(jar))]) {
      expect((await app(path, {}, jar)).status).toBe(404);
    }
    for (const path of ["/", "/pages", "/app.css", "/nothing-here"]) await app(path, {}, jar);
    expect(JSON.stringify(await sessions())).toBe(before);
    await stillSignedIn(jar);
  });

  it("signs out with the right Origin and token: the row is deleted, the cookie cleared, and the old cookie is worth nothing", async () => {
    const jar = await signedIn();
    const old = jar.get("__Host-session")!;
    const csrf = await formToken(jar);
    const r = await signOutWith(jar, csrf);
    expect(r.status).toBe(303);
    expect(r.headers.get("location")).toBe("/");
    expect(cookieLines(r)).toEqual(["__Host-session=; Max-Age=0; Path=/; Secure; HttpOnly; SameSite=Strict"]);
    expect(await sessions()).toEqual([]);
    const replay = await app("/pages", {}, new Map([["__Host-session", old]]));
    expect(replay.status).toBe(303);
    expect(replay.headers.get("location")).toBe("/");
  });
});

describe("a stolen, replayed or mixed-up session", () => {
  it("is not signed in with a made-up, malformed, duplicated or expired session", async () => {
    const jar: Jar = new Map();
    await signIn(jar, "k1", person(11, "eleven"));
    const real = jar.get("__Host-session")!;
    for (const token of ["f".repeat(64), "abc", real.toUpperCase(), real + "0"]) {
      const r = await app("/pages", {}, new Map([["__Host-session", token]]));
      expect(r.status, token).toBe(303);
    }
    // Two cookies of the same name (a tossed one beside the real one) are trusted for neither.
    const twice = new Request(`${APP}/pages`, { redirect: "manual", headers: { Cookie: `__Host-session=${"e".repeat(64)}; __Host-session=${real}` } });
    expect((await worker.fetch(twice as never, env)).status).toBe(303);
    // Only the plain name: a cookie without the prefix is not ours.
    const plain = new Request(`${APP}/pages`, { redirect: "manual", headers: { Cookie: `session=${real}` } });
    expect((await worker.fetch(plain as never, env)).status).toBe(303);
    // The session's end is in the database: past it, the cookie is refused.
    await env.DB.prepare("UPDATE sessions SET expires_at = ?").bind(new Date(Date.now() - 1000).toISOString()).run();
    expect((await app("/pages", {}, jar)).status).toBe(303);
  });

  it("never acts as another account: each session shows and signs out only its own", async () => {
    const a: Jar = new Map();
    const b: Jar = new Map();
    await signIn(a, "ka", person(21, "alice"));
    await signIn(b, "kb", person(22, "bob"));
    expect(await (await app("/pages", {}, a)).text()).toContain("alice");
    expect(await (await app("/pages", {}, b)).text()).toContain("bob");
    // Alice's cookie with Bob's form token does nothing to Bob.
    expect((await signOutWith(a, await formToken(b))).status).toBe(403);
    expect((await signOutWith(a, await formToken(a))).status).toBe(303);
    expect((await app("/pages", {}, b)).status).toBe(200);
    expect(await sessions()).toHaveLength(1);
  });
});

describe("a suspended account", () => {
  const idOf = async (githubId: number) => (await env.DB.prepare("SELECT id FROM accounts WHERE github_id = ?").bind(githubId).first<{ id: string }>())!.id;

  it("cannot sign in, and a session it already had stops on the next request, for good", async () => {
    const jar: Jar = new Map();
    await signIn(jar, "s1", person(31, "thirty-one"));
    expect((await app("/pages", {}, jar)).status).toBe(200);
    const id = await idOf(31);
    expect((await suspend(id)).status).toBe(200);

    expect((await app("/pages", {}, jar)).status).toBe(303);
    expect(await sessions()).toEqual([]);
    const refused = await signIn(new Map(), "s2", person(31, "thirty-one"));
    expect(refused.headers.get("location")).toBe("/?signin=suspended");
    expect(cookieLines(refused).join()).not.toContain("__Host-session=");
    expect(await sessions()).toEqual([]);
    expect(await (await app("/?signin=suspended")).text()).toContain("suspended");

    // Restored: the old cookie stays dead; signing in again works.
    expect((await suspend(id, "restore")).status).toBe(200);
    expect((await app("/pages", {}, jar)).status).toBe(303);
    await signIn(jar, "s3", person(31, "thirty-one"));
    expect((await app("/pages", {}, jar)).status).toBe(200);
  });

  it("ends a session even if its row was left behind, because every request asks the account", async () => {
    const jar: Jar = new Map();
    await signIn(jar, "s4", person(32, "thirty-two"));
    await env.DB.prepare("UPDATE accounts SET suspended_at = ? WHERE github_id = 32").bind(new Date().toISOString()).run();
    expect(await sessions()).toHaveLength(1);
    expect((await app("/pages", {}, jar)).status).toBe(303);
    expect((await signOutWith(jar, "0".repeat(64))).status).toBe(403);
  });
});

describe("the boundaries that were closed stay closed", () => {
  it("gives a session cookie no access to /v1 or /mcp, and answers them exactly as before on the app's host too", async () => {
    const jar: Jar = new Map();
    await signIn(jar, "b1", person(41, "forty-one"));
    const cookie = `__Host-session=${jar.get("__Host-session")}`;
    for (const base of [ORIGIN, APP]) {
      const whoami = await worker.fetch(new Request(`${base}/v1/whoami`, { headers: { Cookie: cookie } }) as never, env);
      expect(whoami.status).toBe(401);
      expect(whoami.headers.getSetCookie()).toEqual([]);
      const list = await worker.fetch(new Request(`${base}/v1/artifacts`, { headers: { Cookie: cookie } }) as never, env);
      expect(list.status).toBe(401);
      const publish = await worker.fetch(
        new Request(`${base}/v1/artifacts`, { method: "POST", headers: { Cookie: cookie, "Content-Type": "application/json" }, body: JSON.stringify({ title: "t", html: `<!doctype html>${META}<p>x</p>` }) }),
        env,
      );
      expect(publish.status).toBe(401);
      const mcp = await worker.fetch(
        new Request(`${base}/mcp`, { method: "POST", headers: { Cookie: cookie, "Content-Type": "application/json", Accept: "application/json, text/event-stream" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "list_artifacts", arguments: {} } }) }),
        env,
      );
      expect((await mcp.text()).toLowerCase()).toContain("unauthorized");
      // The key still works on both hosts, as it always did.
      const keyed = await worker.fetch(new Request(`${base}/v1/whoami`, { headers: headers(KEY) }) as never, env);
      expect(keyed.status).toBe(200);
      expect((await worker.fetch(new Request(`${base}/healthz`) as never, env)).status).toBe(200);
    }
    expect((await httpPublish({ title: "t", html: `<!doctype html>${META}<p>x</p>` })).status).toBe(201);
  });

  it("gives a publish key no access to the cookie routes", async () => {
    const jar: Jar = new Map();
    await signIn(jar, "b2", person(42, "forty-two"));
    const csrf = await formToken(jar);
    const keyed = { Authorization: `Bearer ${KEY}` };
    const pages = await app("/pages", { headers: keyed });
    expect(pages.status).toBe(303);
    expect(pages.headers.get("location")).toBe("/");
    const out = await app("/auth/sign-out", {
      method: "POST",
      headers: { ...keyed, Origin: APP, "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ csrf }).toString(),
    });
    expect(out.status).toBe(403);
    await app("/auth/github", { headers: keyed });
    expect(await sessions()).toHaveLength(1);
    // The founder key neither reads a session nor ends one here.
    expect((await app("/pages", { headers: { Authorization: `Bearer ${FOUNDER}` } })).status).toBe(303);
  });

  it("answers the app's routes as unknown routes on any other host, and on lookalike hosts", async () => {
    for (const [method, path] of [["GET", "/"], ["GET", "/pages"], ["GET", "/auth/github"], ["GET", "/auth/github/callback?code=x&state=y"], ["POST", "/auth/sign-out"], ["GET", "/app.css"]] as const) {
      const response = await call(path, { method, headers: { Origin: APP } });
      expect(response.status, `${method} ${path}`).toBe(404);
      expect(await response.json()).toEqual({ error: { code: "not_found", message: "no such route" } });
    }
    for (const base of ["https://app.speck.page.evil.example", "https://speck.page", "https://xapp.speck.page", "http://localhost:8787"]) {
      const response = await worker.fetch(new Request(`${base}/pages`) as never, env);
      expect(response.status, base).toBe(404);
      expect(response.headers.getSetCookie()).toEqual([]);
    }
    expect(asked).toEqual([]);
  });

  it("serves nothing else of the API's as an app page, and an unknown app path is a plain 404 page with the header set", async () => {
    const r = await app("/v1x");
    expect(r.status).toBe(404);
    expect(r.headers.get("content-type")).toContain("text/html");
    expect(await (await app("/nothing")).text()).toContain("Not found");
    expect((await app("/", { method: "POST" })).status).toBe(404);
  });
});

describe("when sign-in is not set up", () => {
  it("answers a plain page with 503 for the two sign-in routes, keeps the rest working, and talks to nobody", async () => {
    const bare = { ...env, GITHUB_CLIENT_SECRET: undefined } as typeof env;
    const ask = (path: string) => worker.fetch(new Request(APP + path, { redirect: "manual" }) as never, bare);
    for (const path of ["/auth/github", "/auth/github/callback?code=x&state=y"]) {
      const r = await ask(path);
      expect(r.status).toBe(503);
      expect(await r.text()).toContain("Sign-in is not set up");
      expect(r.headers.get("content-security-policy")).toBe(SECURITY["content-security-policy"]);
      expect(r.headers.getSetCookie()).toEqual([]);
    }
    expect((await ask("/")).status).toBe(200);
    expect((await worker.fetch(new Request(`${ORIGIN}/healthz`) as never, bare)).status).toBe(200);
    expect((await worker.fetch(new Request(`${APP}/v1/whoami`, { headers: headers(KEY) }) as never, bare)).status).toBe(200);
    expect(asked).toEqual([]);
  });
});

describe("what is sent away", () => {
  it("sends nothing to PostHog or anywhere but GitHub's two addresses, whatever the request (the log itself is checked in the browser test)", async () => {
    const jar: Jar = new Map();
    await signIn(jar, "log-code-1", person(61, "logger"));
    await signOutWith(jar, await formToken(jar));
    await app("/auth/github/callback?code=log-code-2&state=" + "1".repeat(64), {}, jar);
    await app("/", {}, jar);
    expect(asked.length).toBeGreaterThan(0);
    for (const request of asked) {
      expect(["https://github.com/login/oauth/access_token", "https://api.github.com/user"]).toContain(request.url);
    }
  });
});
