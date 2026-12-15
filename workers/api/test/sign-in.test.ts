// Sign in with GitHub, sessions and the app's pages (T-0063, R-0010 §6.2 and §7). One group of tests per line of
// the task's threat model. GitHub is a stand-in that answers the three real addresses and records what it was asked.
import { sha256Hex, signIn as coreSignIn } from "@spectral/core";
import { artifactStore } from "../src/store";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../src/index";
import { call, env, headers, httpPublish, KEY, META, migrate, ORIGIN } from "./helpers";

const APP = "https://app.speck.page";
const CALLBACK = `${APP}/auth/github/callback`;
const FOUNDER = "founder-test-key";
const CLIENT_ID = "Ov23livGiGF5NZepztQF";
const SECURITY = {
  "content-security-policy": "default-src 'none'; style-src 'self'; img-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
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
  await env.DB.batch([env.DB.prepare("DELETE FROM sessions"), env.DB.prepare("DELETE FROM identities"), env.DB.prepare("DELETE FROM accounts WHERE github_id IS NOT NULL")]);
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
    if (url === "https://api.github.com/user/emails") {
      const code = /^Bearer gho_token_for_(.+)$/.exec(entry.headers.get("authorization") ?? "")?.[1] ?? "";
      // Unless a test says otherwise, GitHub has no address to give (as when the scope was not granted).
      const answer = emails.get(code) ?? { status: 404, body: { message: "Not Found" } };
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
const emails = new Map<string, Answer>();
beforeEach(() => {
  users.clear();
  emails.clear();
});
function github(code: string, who: { user: Answer; token?: Answer; emails?: Answer }) {
  codes.set(code, { token: who.token });
  users.set(code, who.user);
  if (who.emails) emails.set(code, who.emails);
}

// --- a tiny browser ----------------------------------------------------------------------------------------------
async function app(path: string, init: RequestInit = {}, jar?: Jar): Promise<Response> {
  const request = new Request(APP + path, { redirect: "manual", ...init });
  if (jar?.size) request.headers.set("Cookie", [...jar].map(([k, v]) => `${k}=${v}`).join("; "));
  const response = await worker.fetch(request as never, env);
  // Every answer the app gives, whatever it is, carries the same four headers and nothing cross-origin: the server-rendered pages' policy,
  // or (T-0113) the React shell's or the JSON routes' own, which the screens' tests pin byte for byte (app-react.test.ts).
  for (const [name, value] of Object.entries(SECURITY)) {
    if (name === "content-security-policy" && /^\/(?:pages|access|account)$|^\/_api\//.test(path.split("?")[0]!)) continue;
    expect(response.headers.get(name), `${path} ${name}`).toBe(value);
  }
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
async function signIn(jar: Jar, code: string, who: { user: Answer; token?: Answer; emails?: Answer }) {
  github(code, who);
  const state = await begin(jar);
  return app(`/auth/github/callback?code=${code}&state=${state}`, {}, jar);
}
/** The csrf token the signed-in page carries. */
async function formToken(jar: Jar) {
  return ((await (await app("/_api/session", {}, jar)).json()) as { csrf: string }).csrf;
}
/** The name the screens show for the signed-in person (`/_api/session`; the shell itself holds none). */
const nameOn = async (jar: Jar) => ((await (await app("/_api/session", {}, jar)).json()) as { name: string }).name;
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
  it("sends the browser to GitHub with our client id, the fixed callback, a state and the scope user:email; the state is kept in a __Host- cookie", async () => {
    const jar: Jar = new Map();
    const first = await app("/auth/github", {}, jar);
    const second = await app("/auth/github");
    expect(first.status).toBe(302);
    const to = new URL(first.headers.get("location")!);
    expect(`${to.origin}${to.pathname}`).toBe("https://github.com/login/oauth/authorize");
    expect([...to.searchParams.keys()].sort()).toEqual(["client_id", "redirect_uri", "scope", "state"]);
    expect(to.searchParams.get("scope")).toBe("user:email");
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
    // The shell holds no name; the screen gets it from the session route and draws it, with Sign out, in the top bar (browser test, app-react).
    expect(await nameOn(jar)).toBe("octo-cat");
    expect(text).not.toContain("octo-cat");
    expect(text).not.toMatch(/<script(?![^>]*\ssrc="\/_app\/assets\/)/i);
    // Its sign-out form posts to its own origin, which a browser marks `Origin: null` under no-referrer unless the page says otherwise.
    expect(text).toContain('<meta name="referrer" content="same-origin">');
    expect(await (await app("/")).text()).not.toContain('name="referrer"');
    expect(await accounts()).toMatchObject([{ githubId: 4242, login: "octo-cat" }]);
    const accountId = (await accounts())[0].id;

    // Sign out and in again: the same account, a new session.
    expect((await signOutWith(jar, await formToken(jar))).status).toBe(303);
    expect((await app("/pages", {}, jar)).status).toBe(303);
    await signIn(jar, "code-2", person(4242, "octo-cat"));
    expect((await accounts()).map((a: any) => a.id)).toEqual([accountId]);
    expect(await nameOn(jar)).toBe("octo-cat");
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
    // The same care for the addresses: the same token, no redirect followed.
    expect(asked[2]).toMatchObject({ url: "https://api.github.com/user/emails", method: "GET", redirect: "manual" });
    expect(asked[2]!.headers.get("authorization")).toBe("Bearer gho_token_for_code-3");
    expect(asked).toHaveLength(3);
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
    expect(await nameOn(b)).toBe("new-name");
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

describe("the core's sign-in", () => {
  it("refuses a GitHub subject that is not a safe integer, and opens no account", async () => {
    const ctx = { principal: null, store: artifactStore(env), now: new Date() };
    const before = (await env.DB.prepare("SELECT COUNT(*) AS n FROM accounts").first<{ n: number }>())!.n;
    const refused = await coreSignIn({ provider: "github", subject: "9007199254740993", name: "octo" }, ctx);
    expect(refused.ok).toBe(false);
    if (!refused.ok) expect(refused.error.code).toBe("invalid_request");
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM identities WHERE subject = '9007199254740993'").first<{ n: number }>())!.n).toBe(0);
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM accounts").first<{ n: number }>())!.n).toBe(before);
  });
});

describe("what GitHub answers is untrusted", () => {
  const refused = async (who: { user: Answer; token?: Answer; emails?: Answer }, reason = "failed") => {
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
      env.DB.prepare("INSERT INTO identities (provider, subject, account_id, display_name, created_at) VALUES ('github', '77', 'hostile', ?, ?)").bind(hostile, new Date().toISOString()),
      env.DB.prepare("INSERT INTO sessions (fingerprint, account_id, created_at, expires_at) VALUES (?, 'hostile', ?, ?)").bind(await sha256Hex(token), new Date().toISOString(), new Date(Date.now() + 1e9).toISOString()),
    ]);
    // A stranger's name is text: the JSON holds it as a string (React draws it as text, browser test), and the shell never holds it.
    const mine = new Map([["__Host-session", token]]);
    expect(await nameOn(mine)).toBe(hostile);
    const text = await (await app("/pages", {}, mine)).text();
    expect(text).not.toContain("<img");
    expect(text).not.toContain("onerror");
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
    expect(await nameOn(a)).toBe("alice");
    expect(await nameOn(b)).toBe("bob");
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
  it("sends nothing anywhere but GitHub's three addresses, whatever the request (the log itself is checked in the browser test)", async () => {
    const jar: Jar = new Map();
    await signIn(jar, "log-code-1", person(61, "logger"));
    await signOutWith(jar, await formToken(jar));
    await app("/auth/github/callback?code=log-code-2&state=" + "1".repeat(64), {}, jar);
    await app("/", {}, jar);
    expect(asked.length).toBeGreaterThan(0);
    for (const request of asked) {
      expect(["https://github.com/login/oauth/access_token", "https://api.github.com/user", "https://api.github.com/user/emails"]).toContain(request.url);
    }
  });
});

// --- identities and the verified address (T-0080, R-0012 §3 and A2) -----------------------------------------------
const identities = async () =>
  (await env.DB.prepare("SELECT provider, subject, account_id AS accountId, display_name AS name, email_hash AS hash, email_hosted AS hosted, added_how AS how FROM identities ORDER BY subject").all<any>()).results;
const hmac = async (address: string, key = "test-email-match-key") => {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return Array.from(new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(address))), (b) => b.toString(16).padStart(2, "0")).join("");
};
const entry = (email: unknown, primary: unknown = true, verified: unknown = true) => ({ email, primary, verified, visibility: "private" });
const withEmails = (id: number, login: string, body: unknown, status = 200) => ({ ...person(id, login), emails: { status, body } });

describe("identities: who an account is", () => {
  it("makes one identity for a new person and finds the same account by it, never by the account's github_id or a name", async () => {
    const jar: Jar = new Map();
    await signIn(jar, "i1", person(310, "first-name"));
    const [account] = await accounts();
    expect(await identities()).toEqual([{ provider: "github", subject: "310", accountId: account.id, name: "first-name", hash: null, hosted: 0, how: "first" }]);
    await signIn(jar, "i2", person(310, "second-name"));
    expect((await accounts()).map((a: any) => a.id)).toEqual([account.id]);
    expect(await identities()).toMatchObject([{ accountId: account.id, name: "second-name" }]);
    expect(await accounts()).toMatchObject([{ githubId: 310, login: "second-name" }]);
  });

  it("an account the old code made before the new code was deployed (a github_id, no identity) is found once, with its pages kept, and no second account is made", async () => {
    // Exactly what the code before identities wrote, after this migration had run.
    await env.DB.batch([
      env.DB.prepare("INSERT INTO accounts (id, created_at, github_id, github_login) VALUES ('old-account', '2026-12-01T00:00:00.000Z', 320, 'old-timer')"),
      env.DB.prepare("INSERT INTO account_keys (id, fingerprint, account_id, name, created_at) VALUES ('old-key', 'old-fp', 'old-account', 'laptop', '2026-12-01T00:00:00.000Z')"),
    ]);
    expect(await identities()).toEqual([]);
    const jar: Jar = new Map();
    await signIn(jar, "o1", person(320, "old-timer"));
    expect((await accounts()).map((a: any) => a.id)).toEqual(["old-account"]);
    expect(await identities()).toMatchObject([{ provider: "github", subject: "320", accountId: "old-account", name: "old-timer", how: "first" }]);
    expect(await nameOn(jar)).toBe("old-timer");
    expect((await sessions()).map((r: any) => r.account_id)).toEqual(["old-account"]);
    expect((await env.DB.prepare("SELECT id FROM account_keys WHERE account_id = 'old-account'").all()).results).toHaveLength(1);
    // The next sign-in finds the identity itself.
    await signIn(jar, "o2", person(320, "old-timer"));
    expect((await accounts()).map((a: any) => a.id)).toEqual(["old-account"]);
    expect(await identities()).toHaveLength(1);
    await env.DB.prepare("DELETE FROM account_keys WHERE id = 'old-key'").run();
  });

  it("with an identity row deleted by hand and github_id left, the person's next GitHub sign-in restores it for that same account; no other account is touched or opened", async () => {
    const a: Jar = new Map();
    const b: Jar = new Map();
    await signIn(a, "d1", person(330, "mine"));
    await signIn(b, "d2", person(331, "theirs"));
    const [mine, theirs] = await accounts();
    await env.DB.prepare("DELETE FROM identities WHERE subject = '330'").run();
    // Without a sign-in nothing opens: the session finds no identity and is not signed in.
    expect((await app("/pages", {}, new Map([["__Host-session", a.get("__Host-session")!]]))).status).toBe(303);
    await signIn(a, "d3", person(330, "mine"));
    expect((await accounts()).map((x: any) => x.id)).toEqual([mine.id, theirs.id]);
    expect(await identities()).toMatchObject([{ subject: "330", accountId: mine.id }, { subject: "331", accountId: theirs.id }]);
    expect(await nameOn(a)).toBe("mine");
  });

  it("never opens an account through its github_id when its identity belongs to another account's pair", async () => {
    // A hand-made inconsistency: the pair (github, 340) is held by account X, while account Y carries github_id 341.
    const now = new Date().toISOString();
    await env.DB.batch([
      env.DB.prepare("INSERT INTO accounts (id, created_at, github_id, github_login) VALUES ('acct-x', ?, 999999, 'x')").bind(now),
      env.DB.prepare("INSERT INTO accounts (id, created_at, github_id, github_login) VALUES ('acct-y', ?, 341, 'y')").bind(now),
      env.DB.prepare("INSERT INTO identities (provider, subject, account_id, display_name, created_at) VALUES ('github', '340', 'acct-x', 'x', ?)").bind(now),
    ]);
    const jar: Jar = new Map();
    await signIn(jar, "m1", person(340, "x"));
    expect((await sessions()).map((r: any) => r.account_id)).toEqual(["acct-x"]);
  });

  it("refuses a provider we do not know, a subject that is not text, and an empty name", async () => {
    const { signIn: core } = await import("@spectral/core");
    const { artifactStore } = await import("../src/store");
    const ctx = { principal: null, store: artifactStore(env), now: new Date() };
    for (const bad of [
      { provider: "nobody", subject: "1", name: "a" },
      { provider: "github", subject: 1, name: "a" },
      { provider: "github", subject: "0", name: "a" },
      { provider: "github", subject: "12", name: "  " },
      { provider: "github", subject: "12", name: "a b" },
    ]) {
      expect((await core(bad, ctx)).ok, JSON.stringify(bad)).toBe(false);
    }
    expect(await accounts()).toEqual([]);
  });
});

describe("the verified address", () => {
  const address = "Octo.Cat@Example.COM";
  const storedHash = async () => (await identities())[0]?.hash;

  it("stores only the keyed hash of the lower-cased verified primary address; a changed address overwrites it, none clears it; no address is in any table", async () => {
    const jar: Jar = new Map();
    await signIn(jar, "e1", withEmails(410, "hash-person", [entry("other@example.com", false, true), entry(address), entry("x@example.com", false, false)]));
    expect(await storedHash()).toBe(await hmac("octo.cat@example.com"));
    expect((await identities())[0]).toMatchObject({ hosted: 0 });
    await signIn(jar, "e2", withEmails(410, "hash-person", [entry("changed@example.com")]));
    expect(await storedHash()).toBe(await hmac("changed@example.com"));
    await signIn(jar, "e3", withEmails(410, "hash-person", [entry("changed@example.com", true, false)]));
    expect(await storedHash()).toBeNull();
    await signIn(jar, "e4", withEmails(410, "hash-person", [entry("again@example.com")]));
    await signIn(jar, "e5", person(410, "hash-person"));
    expect(await storedHash()).toBeNull();
    // Nothing readable: not in any table, not in a request to anywhere but GitHub.
    await signIn(jar, "e6", withEmails(410, "hash-person", [entry(address)]));
    const dump = JSON.stringify({
      i: (await env.DB.prepare("SELECT * FROM identities").all()).results,
      a: (await env.DB.prepare("SELECT * FROM accounts").all()).results,
      s: (await env.DB.prepare("SELECT * FROM sessions").all()).results,
    }).toLowerCase();
    for (const secret of ["octo.cat", "example.com", "changed@", "again@"]) expect(dump).not.toContain(secret);
  });

  it("a hash made with another key differs, so changing EMAIL_MATCH_KEY only stops matching until the next sign-in", async () => {
    const jar: Jar = new Map();
    await signIn(jar, "k1", withEmails(420, "keyed", [entry("a@example.com")]));
    expect(await storedHash()).not.toBe(await hmac("a@example.com", "another-key"));
  });

  it("signs in and stores no hash when the address is unusable: unverified, not primary, none, non-ASCII, over-long, two @, none at all, or two primaries", async () => {
    const long = `${"a".repeat(250)}@b.co`;
    const cases: Array<[string, unknown]> = [
      ["unverified", [entry("a@example.com", true, false)]],
      ["not primary", [entry("a@example.com", false, true)]],
      ["no entries", []],
      ["non-ASCII", [entry("jos\u00e9@example.com")]],
      ["look-alike letters", [entry("\uff41@example.com")]],
      ["over-long", [entry(long)]],
      ["two @", [entry("a@b@example.com")]],
      ["no @", [entry("example.com")]],
      ["two primaries", [entry("a@example.com"), entry("b@example.com")]],
      ["a field of the wrong type", [entry("a@example.com"), entry(5)]],
      ["a string for a boolean", [entry("a@example.com", "true", "true")]],
      ["not a list", { email: "a@example.com", primary: true, verified: true }],
    ];
    let n = 430;
    for (const [label, body] of cases) {
      const jar: Jar = new Map();
      const done = await signIn(jar, `u${n}`, withEmails(n, "degraded", body));
      expect(done.status, label).toBe(200);
      expect(cookieLines(done).join(), label).toContain("__Host-session=");
      n += 1;
    }
    expect((await identities()).map((i: any) => i.hash)).toEqual(cases.map(() => null));
  });

  it("signs in and stores no hash when GitHub does not grant the scope, fails, answers too much or throws", async () => {
    const big = Array.from({ length: 2000 }, (_, i) => entry(`person-${i}@example.com`, false, true));
    const answers: Array<[string, Answer]> = [
      ["no scope", { status: 404, body: { message: "Not Found" } }],
      ["forbidden", { status: 403, body: { message: "Forbidden" } }],
      ["server error", { status: 500, body: {} }],
      ["too large", { status: 200, body: big }],
      ["a redirect", { status: 302, body: [entry("a@example.com")] }],
      ["throws", { throws: true }],
    ];
    let n = 500;
    for (const [label, answer] of answers) {
      const jar: Jar = new Map();
      const done = await signIn(jar, `f${n}`, { ...person(n, "degraded"), emails: answer });
      expect(done.status, label).toBe(200);
      n += 1;
    }
    expect((await identities()).map((i: any) => i.hash)).toEqual(answers.map(() => null));
  });

  it("signs in and stores no hash (and clears an earlier one) when EMAIL_MATCH_KEY is not set", async () => {
    const jar: Jar = new Map();
    await signIn(jar, "n1", withEmails(600, "keyless", [entry("a@example.com")]));
    expect(await storedHash()).not.toBeNull();
    github("n2", withEmails(600, "keyless", [entry("a@example.com")]));
    const state = await begin(jar);
    for (const key of [undefined, ""]) {
      github("n2", withEmails(600, "keyless", [entry("a@example.com")]));
      const bare = { ...env, EMAIL_MATCH_KEY: key } as typeof env;
      const request = new Request(`${APP}/auth/github/callback?code=n2&state=${state}`, { redirect: "manual", headers: { Cookie: `__Host-oauth-state=${state}` } });
      const done = await worker.fetch(request as never, bare);
      expect(done.status).toBe(200);
      expect(await storedHash()).toBeNull();
      await signIn(jar, "n3", withEmails(600, "keyless", [entry("a@example.com")]));
      expect(await storedHash()).not.toBeNull();
    }
  });

  it("puts no address and no hash in any log line, any page", async () => {
    const lines: string[] = [];
    for (const method of ["log", "info", "warn", "error", "debug"] as const) vi.spyOn(console, method).mockImplementation((...args) => void lines.push(args.join(" ")));
    const jar: Jar = new Map();
    const done = await signIn(jar, "l1", withEmails(700, "quiet", [entry("quiet@example.com")]));
    const hash = await hmac("quiet@example.com");
    const shown = [await done.text(), await (await app("/pages", {}, jar)).text(), await (await app("/_api/session", {}, jar)).text(), await (await app("/_api/account", {}, jar)).text(), ...lines, ...asked.filter((a) => !a.url.startsWith("https://api.github.com") && !a.url.startsWith("https://github.com")).map((a) => a.url)].join("\n");
    expect(shown).not.toContain("quiet@example.com");
    expect(shown).not.toContain(hash);
    expect(lines.join("\n")).not.toContain("quiet@");
  });
});
