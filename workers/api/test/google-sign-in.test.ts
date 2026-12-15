// Sign in with Google and the rule that joins a new identity to the account with the same verified address (T-0089,
// R-0012 §2, §7 task 2 and A2). Google and GitHub are stand-ins that answer the real addresses; Google signs its ID
// tokens with a key of its own making and publishes it at the keys address. No test reaches the real Google.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../src/index";
import { resetFlags } from "../src/flags";
import { resetGoogleKeys } from "../src/google";
import { artifactStore } from "../src/store";
import { env, migrate } from "./helpers";

const APP = "https://app.speck.page";
const CLIENT_ID = "1234567890-test.apps.googleusercontent.com";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const KEYS_URL = "https://www.googleapis.com/oauth2/v3/certs";

beforeAll(migrate);

// --- Google's keys and tokens ------------------------------------------------------------------------------------
type Pair = { kid: string; privateKey: CryptoKey; jwk: JsonWebKey & { kid: string } };
async function makePair(kid: string): Promise<Pair> {
  const { privateKey, publicKey } = (await crypto.subtle.generateKey(
    { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
    true,
    ["sign", "verify"],
  )) as CryptoKeyPair;
  return { kid, privateKey, jwk: { ...((await crypto.subtle.exportKey("jwk", publicKey)) as JsonWebKey), kid, alg: "RS256", use: "sig" } };
}
const enc = (value: unknown) => btoa(typeof value === "string" ? value : JSON.stringify(value)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
async function jwt(pair: Pair, claims: Record<string, unknown>, header: Record<string, unknown> = {}) {
  const head = enc({ alg: "RS256", kid: pair.kid, typ: "JWT", ...header });
  const signed = `${head}.${enc(claims)}`;
  const signature = new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", pair.privateKey, new TextEncoder().encode(signed)));
  return `${signed}.${btoa(String.fromCharCode(...signature)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "")}`;
}

let published: Pair; // the key Google publishes
let stranger: Pair; // a key Google does not publish
let keysAnswer: { status?: number; cache?: string; throws?: boolean; extra?: Pair[] };
let keyRequests: number;
let tokenRequests: Array<{ body: URLSearchParams; redirect?: string }>;
let google: Map<string, { claims?: Record<string, unknown>; sign?: (c: Record<string, unknown>) => Promise<string>; status?: number; body?: unknown }>;
let github: Map<string, { id: number; login: string; email?: string }>;
let flags: Set<string>;
let posthogCalls: number;

beforeAll(async () => {
  published = await makePair("published-key");
  stranger = await makePair("published-key"); // the same id, a different key: not what Google published
});

beforeEach(async () => {
  resetFlags();
  resetGoogleKeys();
  keysAnswer = { cache: "public, max-age=0" };
  keyRequests = 0;
  tokenRequests = [];
  google = new Map();
  github = new Map();
  flags = new Set(["sign-in-google"]);
  posthogCalls = 0;
  env.GOOGLE_CLIENT_ID = CLIENT_ID;
  env.GOOGLE_CLIENT_SECRET = "test-google-secret";
  await env.DB.batch([env.DB.prepare("DELETE FROM sessions"), env.DB.prepare("DELETE FROM identities"), env.DB.prepare("DELETE FROM accounts")]);
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    if (url.startsWith("https://us.i.posthog.com/flags")) {
      posthogCalls++;
      const body = JSON.parse(init!.body as string);
      return Response.json({
        flags: Object.fromEntries(body.flag_keys_to_evaluate.map((k: string) => [k, { enabled: flags.has(k) }])),
        errorsWhileComputingFlags: false,
      });
    }
    if (url === TOKEN_URL) {
      const body = init?.body as URLSearchParams;
      tokenRequests.push({ body, redirect: init?.redirect });
      const entry = google.get(body.get("code") ?? "");
      if (!entry) return Response.json({ error: "invalid_grant" }, { status: 400 });
      if (entry.status) return Response.json(entry.body ?? {}, { status: entry.status });
      const claims = entry.claims!;
      return Response.json({ access_token: "ya29.not-used", token_type: "Bearer", id_token: await (entry.sign ?? ((c) => jwt(published, c)))(claims) });
    }
    if (url === KEYS_URL) {
      keyRequests++;
      if (keysAnswer.throws) throw new TypeError("network");
      const headers: Record<string, string> = keysAnswer.cache ? { "cache-control": keysAnswer.cache } : {};
      return Response.json({ keys: [published.jwk, ...(keysAnswer.extra ?? []).map((k) => k.jwk)] }, { status: keysAnswer.status ?? 200, headers });
    }
    if (url === "https://github.com/login/oauth/access_token") {
      const code = (init?.body as URLSearchParams).get("code") ?? "";
      return github.has(code) ? Response.json({ access_token: `gho_${code}`, token_type: "bearer", scope: "" }) : Response.json({ error: "bad_verification_code" });
    }
    if (url === "https://api.github.com/user" || url === "https://api.github.com/user/emails") {
      const code = /^Bearer gho_(.+)$/.exec(new Headers(init?.headers).get("authorization") ?? "")?.[1] ?? "";
      const who = github.get(code);
      if (!who) return Response.json({}, { status: 401 });
      if (url.endsWith("/user")) return Response.json({ id: who.id, login: who.login });
      return who.email === undefined ? Response.json({}, { status: 404 }) : Response.json([{ email: who.email, primary: true, verified: true }]);
    }
    return new Response("no network in tests", { status: 599 });
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  delete env.GOOGLE_CLIENT_ID;
  delete env.GOOGLE_CLIENT_SECRET;
});

// --- a tiny browser ----------------------------------------------------------------------------------------------
type Jar = Map<string, string>;
async function app(path: string, jar?: Jar, init: RequestInit = {}): Promise<Response> {
  const request = new Request(APP + path, { redirect: "manual", ...init });
  if (jar?.size) request.headers.set("Cookie", [...jar].map(([k, v]) => `${k}=${v}`).join("; "));
  const response = await worker.fetch(request as never, env);
  for (const line of response.headers.getSetCookie()) {
    const [pair] = line.split(";");
    const name = pair!.slice(0, pair!.indexOf("="));
    if (!jar) continue;
    if (/Max-Age=0/.test(line)) jar.delete(name);
    else jar.set(name, pair!.slice(pair!.indexOf("=") + 1));
  }
  return response;
}

const NOW = () => Math.floor(Date.now() / 1000);
type Who = { sub: string; name?: string; email?: string; verified?: unknown };
let counter = 0;
const goodClaims = (who: Who, nonce: string, over: Record<string, unknown> = {}) => ({
  iss: "https://accounts.google.com",
  aud: CLIENT_ID,
  sub: who.sub,
  exp: NOW() + 3600,
  iat: NOW(),
  nonce,
  name: who.name ?? "Gia Google",
  ...(who.email === undefined ? {} : { email: who.email, email_verified: "verified" in who ? who.verified : true }),
  ...over,
});

/** Signs in with Google through the stand-in. `claims` changes what the token says; `state` what the callback is given. */
async function withGoogle(jar: Jar, who: Who, opts: { claims?: Record<string, unknown>; nonce?: string; sign?: (c: Record<string, unknown>) => Promise<string>; state?: string | null; status?: number } = {}) {
  const started = await app("/auth/google", jar);
  const to = new URL(started.headers.get("location")!);
  const code = `4/0AeanS0${++counter}-aBcDeFgHiJkLmNoPqRs_tUvWxYz`;
  google.set(code, { claims: goodClaims(who, opts.nonce ?? to.searchParams.get("nonce")!, opts.claims), sign: opts.sign, ...(opts.status ? { status: opts.status } : {}) });
  const state = opts.state === undefined ? to.searchParams.get("state")! : opts.state;
  return app(`/auth/google/callback?code=${encodeURIComponent(code)}${state === null ? "" : `&state=${state}`}`, jar);
}
async function withGithub(jar: Jar, id: number, email?: string) {
  const code = `hcode-${++counter}`;
  github.set(code, { id, login: `person-${id}`, ...(email === undefined ? {} : { email }) });
  const started = await app("/auth/github", jar);
  const state = new URL(started.headers.get("location")!).searchParams.get("state")!;
  return app(`/auth/github/callback?code=${code}&state=${state}`, jar);
}
const signedIn = (r: Response) => r.status === 200 && r.headers.getSetCookie().some((c) => c.startsWith("__Host-session=") && !/Max-Age=0/.test(c));
const refusedWith = (r: Response, note = "failed") => r.status === 303 && r.headers.get("location") === `/?signin=${note}` && !r.headers.getSetCookie().some((c) => c.startsWith("__Host-session="));
/** The question page of R-0012 Amendment 2, if this response is one: the form token on it. */
const questionOf = async (r: Response) => {
  const text = await r.clone().text();
  return r.status === 200 && text.includes('action="/auth/join"') ? { csrf: /name="csrf" value="([0-9a-f]{64})"/.exec(text)![1]!, text } : null;
};
/** Presses a button of the question page, from the browser whose jar holds the secret. */
const answerWith = (jar: Jar, csrf: string, answer: string, origin: string | null = APP) =>
  app("/auth/join", jar, { method: "POST", headers: { ...(origin === null ? {} : { Origin: origin }), "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ csrf, answer }).toString() });
/** Signs in with Google and, if the answer is a question, presses this answer. Returns what the browser got last. */
async function googleAnswering(jar: Jar, who: Who, answer: "yes" | "no") {
  const r = await withGoogle(jar, who);
  const q = await questionOf(r);
  return q === null ? r : answerWith(jar, q.csrf, answer);
}
const identities = async () => (await env.DB.prepare("SELECT provider, subject, account_id AS accountId, display_name AS name, email_hash AS hash, email_hosted AS hosted, added_how AS how FROM identities ORDER BY provider, subject").all<any>()).results;
const accountCount = async () => (await env.DB.prepare("SELECT COUNT(*) AS n FROM accounts").first<{ n: number }>())!.n;
const sessionCount = async () => (await env.DB.prepare("SELECT COUNT(*) AS n FROM sessions").first<{ n: number }>())!.n;
const accountOf = async (provider: string, subject: string) => (await identities()).find((i: any) => i.provider === provider && i.subject === subject)?.accountId;

describe("signing in with Google", () => {
  it("sends the browser to Google with our client id, the fixed callback, the scopes, a state and a nonce, and keeps the state in a __Host- cookie", async () => {
    const jar: Jar = new Map();
    const r = await app("/auth/google", jar);
    expect(r.status).toBe(302);
    const to = new URL(r.headers.get("location")!);
    expect(`${to.origin}${to.pathname}`).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect([...to.searchParams.keys()].sort()).toEqual(["client_id", "nonce", "redirect_uri", "response_type", "scope", "state"]);
    expect(to.searchParams.get("client_id")).toBe(CLIENT_ID);
    expect(to.searchParams.get("redirect_uri")).toBe(`${APP}/auth/google/callback`);
    expect(to.searchParams.get("scope")).toBe("openid email profile");
    expect(to.searchParams.get("response_type")).toBe("code");
    expect(to.searchParams.get("state")).toMatch(/^[0-9a-f]{64}$/);
    expect(to.searchParams.get("nonce")).toMatch(/^[0-9a-f]{64}$/);
    expect(to.searchParams.get("nonce")).not.toBe(to.searchParams.get("state"));
    expect(r.headers.getSetCookie()).toEqual([`__Host-oauth-state=${to.searchParams.get("state")}; Max-Age=600; Path=/; Secure; HttpOnly; SameSite=Lax`]);
  });

  it("makes an account and a session at the first sign-in, and the same account at the next", async () => {
    const jar: Jar = new Map();
    const first = await withGoogle(jar, { sub: "1001", name: "Gia Google" });
    expect(signedIn(first)).toBe(true);
    expect(await accountCount()).toBe(1);
    expect(await identities()).toMatchObject([{ provider: "google", subject: "1001", name: "Gia Google", hash: null, how: "first" }]);
    expect((await app("/pages", jar)).status).toBe(200);
    const again = await withGoogle(new Map(), { sub: "1001", name: "Gia G" });
    expect(signedIn(again)).toBe(true);
    expect(await accountCount()).toBe(1);
    expect(await sessionCount()).toBe(2);
    expect(await identities()).toMatchObject([{ provider: "google", subject: "1001", name: "Gia G" }]);
  });

  it("shows the account's name after signing in: a Google-only account shows its Google name", async () => {
    const jar: Jar = new Map();
    await withGoogle(jar, { sub: "1002", name: "Gia <b>Google</b>" });
    const page = await (await app("/pages", jar)).text();
    expect(page).toContain("Gia &lt;b&gt;Google&lt;/b&gt;");
  });

  it("shows the button only while sign-in-google is on, and answers the route either way", async () => {
    flags = new Set();
    resetFlags();
    let home = await (await app("/")).text();
    expect(home).not.toContain("/auth/google");
    expect(home).toContain("Continue with GitHub");
    expect((await app("/auth/google")).status).toBe(302);
    flags = new Set(["sign-in-google"]);
    resetFlags();
    home = await (await app("/")).text();
    expect(home).toContain('<a class="button google" href="/auth/google">');
    expect(home).toContain("Continue with Google");
    expect(home).toContain('href="/auth/github"');
  });

  it("fails closed: no answer from PostHog means no button", async () => {
    resetFlags();
    vi.mocked(globalThis.fetch).mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (url.startsWith("https://us.i.posthog.com")) throw new TypeError("network");
      return new Response("no network", { status: 599 });
    });
    expect(await (await app("/")).text()).not.toContain("/auth/google");
  });

  it("answers as a provider that is not set up, and nothing else breaks, when the client id or the secret is missing", async () => {
    for (const missing of ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"] as const) {
      const kept = env[missing];
      delete env[missing];
      resetFlags();
      for (const path of ["/auth/google", "/auth/google/callback?code=x&state=y"]) {
        const r = await app(path);
        expect(r.status, `${missing} ${path}`).toBe(503);
        expect(await r.text()).toContain("Sign-in is not set up");
      }
      // No button for a provider that cannot work, and GitHub still signs in.
      expect(await (await app("/")).text()).not.toContain("/auth/google");
      expect(signedIn(await withGithub(new Map(), 700 + (missing === "GOOGLE_CLIENT_ID" ? 1 : 2)))).toBe(true);
      env[missing] = kept;
    }
  });

  it("sends the client secret only to Google's token address, follows no redirect, and puts no code, token or secret in the page or the cookie", async () => {
    const jar: Jar = new Map();
    const r = await withGoogle(jar, { sub: "1003" });
    expect(tokenRequests).toHaveLength(1);
    expect(tokenRequests[0]!.redirect).toBe("manual");
    expect(Object.fromEntries(tokenRequests[0]!.body)).toMatchObject({ client_id: CLIENT_ID, client_secret: "test-google-secret", grant_type: "authorization_code", redirect_uri: `${APP}/auth/google/callback` });
    const everything = (await r.text()) + r.headers.getSetCookie().join("\n") + r.headers.get("location");
    for (const secret of ["test-google-secret", "gcode-", "ya29"]) expect(everything).not.toContain(secret);
  });
});

describe("the code Google sends", () => {
  it("is traded when it has Google's real shape (4/0A..., sent as 4%2F0A...), and the token address gets the decoded code", async () => {
    expect(signedIn(await withGoogle(new Map(), { sub: "1020" }))).toBe(true);
    expect(tokenRequests).toHaveLength(1);
    expect(tokenRequests[0]!.body.get("code")).toMatch(/^4\/0AeanS0\d+-/);
  });

  it("is refused before the token address is called when it is not a code's shape", async () => {
    for (const bad of ["", "a b", "x".repeat(513), "4/0A<script>", "4/0A%00", "a\\b", "x;y"]) {
      const jar: Jar = new Map();
      const started = await app("/auth/google", jar);
      const state = new URL(started.headers.get("location")!).searchParams.get("state")!;
      expect(refusedWith(await app(`/auth/google/callback?code=${encodeURIComponent(bad)}&state=${state}`, jar)), JSON.stringify(bad)).toBe(true);
    }
    expect(tokenRequests).toEqual([]);
    expect(await accountCount()).toBe(0);
  });

  it("is checked by each provider: a slash still refuses GitHub's code", async () => {
    const jar: Jar = new Map();
    const started = await app("/auth/github", jar);
    const state = new URL(started.headers.get("location")!).searchParams.get("state")!;
    expect(refusedWith(await app(`/auth/github/callback?code=${encodeURIComponent("4/0AeanS0abc")}&state=${state}`, jar))).toBe(true);
  });
});

describe("what signs nobody in", () => {
  const refusals: Array<[string, Parameters<typeof withGoogle>[2]]> = [
    ["a wrong nonce", { nonce: "f".repeat(64) }],
    ["a token for another client (aud)", { claims: { aud: "someone-else.apps.googleusercontent.com" } }],
    ["a token with no aud", { claims: { aud: undefined } }],
    ["an aud that is a list holding ours", { claims: { aud: [CLIENT_ID] } }],
    ["another issuer", { claims: { iss: "https://evil.example" } }],
    ["an issuer that only starts like Google's", { claims: { iss: "https://accounts.google.com.evil.example" } }],
    ["an expired token", { claims: { exp: NOW() - 10 } }],
    ["a token with no expiry", { claims: { exp: undefined } }],
    ["a token with no nonce", { claims: { nonce: undefined } }],
    ["a token with no subject", { claims: { sub: undefined } }],
    ["a subject that is a number", { claims: { sub: 1004 } }],
    ["a signature by a key Google does not publish (same key id)", { sign: (c) => jwt(stranger, c) }],
    ["a key id Google does not publish", { sign: (c) => jwt({ ...stranger, kid: "unknown-key" }, c) }],
    ["the algorithm none", { sign: async (c) => `${enc({ alg: "none", kid: "published-key" })}.${enc(c)}.` }],
    ["a token whose header says HS256", { sign: async (c) => `${enc({ alg: "HS256", kid: "published-key" })}.${enc(c)}.${enc("x")}` }],
    ["a token that is not a token", { sign: async () => "not.a.jwt" }],
    ["a token with a changed body", { sign: async (c) => { const t = (await jwt(published, c)).split("."); return `${t[0]}.${enc({ ...c, sub: "9999" })}.${t[2]}`; } }],
    ["a token that is too large", { sign: async () => "a".repeat(20_000) }],
  ];
  for (const [name, opts] of refusals) {
    it(`refuses ${name}: no session, no account, no identity`, async () => {
      const r = await withGoogle(new Map(), { sub: "1004" }, opts);
      expect(refusedWith(r)).toBe(true);
      expect(await accountCount()).toBe(0);
      expect(await identities()).toEqual([]);
      expect(await sessionCount()).toBe(0);
    });
  }

  it("accepts the issuer written without the scheme, which Google also uses", async () => {
    expect(signedIn(await withGoogle(new Map(), { sub: "1005" }, { claims: { iss: "accounts.google.com" } }))).toBe(true);
  });

  it("refuses a stale, missing or foreign state, and a state used twice, before asking Google anything", async () => {
    const jar: Jar = new Map();
    const started = await app("/auth/google", jar);
    const state = new URL(started.headers.get("location")!).searchParams.get("state")!;
    google.set("c1", { claims: goodClaims({ sub: "1006" }, "x") });
    expect(refusedWith(await app(`/auth/google/callback?code=c1&state=${"0".repeat(64)}`, jar))).toBe(true);
    // The cookie is spent by any callback, right or wrong: the real state no longer works either.
    expect(refusedWith(await app(`/auth/google/callback?code=c1&state=${state}`, jar))).toBe(true);
    expect(refusedWith(await withGoogle(new Map(), { sub: "1006" }, { state: null }))).toBe(true);
    expect(refusedWith(await withGoogle(new Map(), { sub: "1006" }, { state: "a".repeat(64) }))).toBe(true);
    // No cookie at all (another browser): refused.
    expect(refusedWith(await app(`/auth/google/callback?code=c1&state=${state}`))).toBe(true);
    expect(tokenRequests).toEqual([]);
    expect(await accountCount()).toBe(0);
  });

  it("uses a token minted for one browser's nonce in no other: the nonce is bound to the state cookie", async () => {
    const a: Jar = new Map();
    const b: Jar = new Map();
    const first = new URL((await app("/auth/google", a)).headers.get("location")!).searchParams;
    await app("/auth/google", b);
    const stateB = b.get("__Host-oauth-state")!;
    google.set("c2", { claims: goodClaims({ sub: "1007" }, first.get("nonce")!) });
    // A's token and code, B's browser and state.
    expect(refusedWith(await app(`/auth/google/callback?code=c2&state=${stateB}`, b))).toBe(true);
    expect(await accountCount()).toBe(0);
  });

  it("refuses a failed or malformed answer from Google's token address, and calls it unreachable when it fails", async () => {
    expect(refusedWith(await withGoogle(new Map(), { sub: "1008" }, { status: 400, claims: {} }))).toBe(true);
    expect(refusedWith(await withGoogle(new Map(), { sub: "1008" }, { status: 200, claims: {} , sign: async () => "" }))).toBe(true);
    expect(refusedWith(await withGoogle(new Map(), { sub: "1008" }, { status: 503, claims: {} }), "unreachable-google")).toBe(true);
    expect(await accountCount()).toBe(0);
  });
});

describe("Google's keys", () => {
  it("fetches them from the fixed address, no redirect, and refuses sign-in when they cannot be had, while GitHub still works", async () => {
    keysAnswer = { throws: true };
    expect(refusedWith(await withGoogle(new Map(), { sub: "1010" }), "unreachable-google")).toBe(true);
    keysAnswer = { status: 500 };
    expect(refusedWith(await withGoogle(new Map(), { sub: "1010" }), "unreachable-google")).toBe(true);
    keysAnswer = { cache: "no-store" };
    expect(signedIn(await withGithub(new Map(), 801))).toBe(true);
    expect(signedIn(await withGoogle(new Map(), { sub: "1010" }))).toBe(true);
  });

  it("keeps them only as long as Google's max-age (less its age) allows, and not at all with no max-age or no-store", async () => {
    keysAnswer = { cache: "public, max-age=3600" };
    await withGoogle(new Map(), { sub: "1011" });
    await withGoogle(new Map(), { sub: "1012" });
    expect(keyRequests).toBe(1);
    resetGoogleKeys();
    for (const cache of ["no-store", "public, max-age=0", "private, max-age=3600", ""]) {
      keysAnswer = { cache };
      keyRequests = 0;
      await withGoogle(new Map(), { sub: "1013" });
      await withGoogle(new Map(), { sub: "1013" });
      expect(keyRequests, cache).toBe(2);
      resetGoogleKeys();
    }
  });

  it("asks again once for a key id it has not kept (a rotation), and refuses a key id Google still does not publish", async () => {
    keysAnswer = { cache: "public, max-age=3600" };
    await withGoogle(new Map(), { sub: "1014" });
    const rotated = await makePair("rotated-key");
    keysAnswer = { cache: "public, max-age=3600", extra: [rotated] };
    keyRequests = 0;
    expect(signedIn(await withGoogle(new Map(), { sub: "1015" }, { sign: (c) => jwt(rotated, c) }))).toBe(true);
    expect(keyRequests).toBe(1);
    keyRequests = 0;
    expect(refusedWith(await withGoogle(new Map(), { sub: "1016" }, { sign: (c) => jwt({ ...stranger, kid: "never-published" }, c) }))).toBe(true);
    expect(keyRequests).toBe(1);
  });
});

describe("joining a new Google identity to the account with the same verified address (R-0012 A2 rule 3)", () => {
  const GMAIL = "Some.One@Gmail.com";
  beforeEach(() => flags.add("sign-in-email-join"));

  /** A GitHub account with this address, and a Google sign-in with `google`; returns what the sign-in did. */
  async function scenario(githubAddress: string | undefined, google: Who, githubId = 4001, answer?: "yes" | "no") {
    expect(signedIn(await withGithub(new Map(), githubId, githubAddress))).toBe(true);
    const before = await accountOf("github", String(githubId));
    const r = answer === undefined ? await withGoogle(new Map(), google) : await googleAnswering(new Map(), google, answer);
    return { r, before, after: await accountOf("google", google.sub) };
  }

  it("joins the one account whose GitHub hash matches, with a verified Gmail address, once the person says yes: same account, no new one, added by email", async () => {
    const { r, before, after } = await scenario(GMAIL, { sub: "2001", email: "some.one@gmail.com" }, 4001, "yes");
    expect(signedIn(r)).toBe(true);
    expect(after).toBe(before);
    expect(await accountCount()).toBe(1);
    expect(await identities()).toMatchObject([{ provider: "github", how: "first", hosted: 0 }, { provider: "google", subject: "2001", how: "email", hosted: 1 }]);
    // Same pages: the session is the GitHub account's, which is shown by its first name.
    expect(await (await (async () => { const jar: Jar = new Map(); await googleAnswering(jar, { sub: "2001", email: "some.one@gmail.com" }, "yes"); return app("/pages", jar); })()).text()).toContain("person-4001");
  });

  it("matches addresses that differ in letter case", async () => {
    const { after, before } = await scenario("SOME.ONE@GMAIL.COM", { sub: "2002", email: "some.one@gmail.com" }, 4001, "yes");
    expect(after).toBe(before);
  });

  it("does not match addresses that differ in dots, in a plus-tag, or in googlemail.com", async () => {
    for (const [i, other] of ["someone@gmail.com", "some.one+tag@gmail.com", "some.one@googlemail.com"].entries()) {
      const { after, before } = await scenario(GMAIL, { sub: `201${i}`, email: other }, 4100 + i);
      expect(after).not.toBe(before);
    }
  });

  it("does not join when the address is not Gmail (nobody's mailbox host speaks)", async () => {
    const { r, after, before } = await scenario("some.one@example.com", { sub: "2003", email: "some.one@example.com" });
    expect(signedIn(r)).toBe(true);
    expect(after).not.toBe(before);
    expect(await accountCount()).toBe(2);
  });

  it("does not join when email_verified is false, in any form but the boolean true", async () => {
    for (const [i, verified] of [false, "true", 1, undefined].entries()) {
      const { r, after, before } = await scenario(GMAIL, { sub: `202${i}`, email: "some.one@gmail.com", verified }, 4200 + i);
      expect(signedIn(r)).toBe(true);
      expect(after).not.toBe(before);
    }
    expect((await identities()).filter((i: any) => i.provider === "google").every((i: any) => i.hash === null)).toBe(true);
  });

  it("does not join when two accounts match", async () => {
    await withGithub(new Map(), 4301, GMAIL);
    await withGithub(new Map(), 4302, GMAIL);
    const r = await withGoogle(new Map(), { sub: "2004", email: "some.one@gmail.com" });
    expect(signedIn(r)).toBe(true);
    expect(await accountCount()).toBe(3);
    expect(await accountOf("google", "2004")).not.toBe(await accountOf("github", "4301"));
    expect(await accountOf("google", "2004")).not.toBe(await accountOf("github", "4302"));
  });

  it("does not join the house account", async () => {
    const { r, after, before } = await scenario(GMAIL, { sub: "2005", email: "some.one@gmail.com" }, Number(env.HOUSE_GITHUB_ID));
    expect(signedIn(r)).toBe(true);
    expect(after).not.toBe(before);
    expect(await accountCount()).toBe(2);
  });

  it("does not join an account whose owner switched matching off", async () => {
    await withGithub(new Map(), 4401, GMAIL);
    await env.DB.prepare("UPDATE accounts SET email_join_off = 1").run();
    const r = await withGoogle(new Map(), { sub: "2006", email: "some.one@gmail.com" });
    expect(signedIn(r)).toBe(true);
    expect(await accountOf("google", "2006")).not.toBe(await accountOf("github", "4401"));
  });

  it("does not join an account that already has a Google identity", async () => {
    await withGithub(new Map(), 4501, GMAIL);
    expect(signedIn(await googleAnswering(new Map(), { sub: "2007", email: "some.one@gmail.com" }, "yes"))).toBe(true);
    expect(await accountOf("google", "2007")).toBe(await accountOf("github", "4501"));
    // A second Google account with the same address.
    expect(signedIn(await withGoogle(new Map(), { sub: "2008", email: "some.one@gmail.com" }))).toBe(true);
    expect(await accountOf("google", "2008")).not.toBe(await accountOf("github", "4501"));
    expect(await accountCount()).toBe(2);
  });

  it("does not join while sign-in-email-join is off (the default), and a new Google identity makes its own account", async () => {
    flags.delete("sign-in-email-join");
    resetFlags();
    const { r, after, before } = await scenario(GMAIL, { sub: "2009", email: "some.one@gmail.com" });
    expect(signedIn(r)).toBe(true);
    expect(after).not.toBe(before);
    expect(await accountCount()).toBe(2);
    expect(await identities()).toMatchObject([{ provider: "github", how: "first" }, { provider: "google", how: "first", hosted: 1 }]);
  });

  it("does not join while PostHog does not answer: the rule fails closed", async () => {
    await withGithub(new Map(), 4601, GMAIL);
    resetFlags();
    vi.mocked(globalThis.fetch).mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (url.startsWith("https://us.i.posthog.com")) return new Response("down", { status: 500 });
      if (url === TOKEN_URL) {
        const entry = google.get((init!.body as URLSearchParams).get("code")!)!;
        return Response.json({ id_token: await jwt(published, entry.claims!) });
      }
      if (url === KEYS_URL) return Response.json({ keys: [published.jwk] });
      return new Response("no network", { status: 599 });
    });
    expect(signedIn(await withGoogle(new Map(), { sub: "2010", email: "some.one@gmail.com" }))).toBe(true);
    expect(await accountOf("google", "2010")).not.toBe(await accountOf("github", "4601"));
  });

  it("refuses a suspended match and makes no account", async () => {
    await withGithub(new Map(), 4701, GMAIL);
    await env.DB.prepare("UPDATE accounts SET suspended_at = '2026-12-01T00:00:00.000Z'").run();
    const sessionsBefore = await sessionCount();
    const r = await withGoogle(new Map(), { sub: "2011", email: "some.one@gmail.com" });
    expect(refusedWith(r, "suspended")).toBe(true);
    expect(await accountCount()).toBe(1);
    expect(await sessionCount()).toBe(sessionsBefore);
  });

  it("leaves an existing identity in its account when its address changes, and matches under the new address only", async () => {
    // GitHub account A holds address one; then GitHub says address two.
    await withGithub(new Map(), 4801, "one@gmail.com");
    await withGithub(new Map(), 4801, "two@gmail.com");
    // The old address no longer matches: its Google identity makes its own account.
    expect(signedIn(await withGoogle(new Map(), { sub: "2012", email: "one@gmail.com" }))).toBe(true);
    expect(await accountOf("google", "2012")).not.toBe(await accountOf("github", "4801"));
    // The new one does.
    expect(signedIn(await googleAnswering(new Map(), { sub: "2013", email: "two@gmail.com" }, "yes"))).toBe(true);
    expect(await accountOf("google", "2013")).toBe(await accountOf("github", "4801"));
  });

  it("never moves an identity that exists: a Google identity whose address now matches another account stays where it is", async () => {
    flags.delete("sign-in-email-join");
    resetFlags();
    expect(signedIn(await withGoogle(new Map(), { sub: "2014", email: "old@gmail.com" }))).toBe(true);
    const own = await accountOf("google", "2014");
    await withGithub(new Map(), 4901, "new@gmail.com");
    flags.add("sign-in-email-join");
    resetFlags();
    expect(signedIn(await withGoogle(new Map(), { sub: "2014", email: "new@gmail.com" }))).toBe(true);
    expect(await accountOf("google", "2014")).toBe(own);
    expect(await accountOf("google", "2014")).not.toBe(await accountOf("github", "4901"));
    expect(await accountCount()).toBe(2);
    // The stored hash is the new address's, so the old one matches nothing.
    expect(((await identities()).find((i: any) => i.provider === "google") as any).hash).toBe(((await identities()).find((i: any) => i.provider === "github") as any).hash);
  });

  it("keeps no address: only hashes are stored, and the joined account's session is the GitHub account's", async () => {
    await scenario(GMAIL, { sub: "2015", email: "some.one@gmail.com" }, 4001, "yes");
    const rows = JSON.stringify(await identities());
    expect(rows.toLowerCase()).not.toContain("gmail");
    expect(rows).not.toContain("@");
  });
});

describe("the store re-checks the joining conditions when it writes (a change between the core's check and the write)", () => {
  const person = (accountId: string, subject: string, hash: string, hosted: boolean, join: string | null) => ({
    joinAccountId: join, houseIdentity: null, accountId, provider: "google", subject, name: "G", emailHash: hash, emailHosted: hosted,
    fingerprint: `f-${subject}`, at: "2026-12-15T00:00:00.000Z", expiresAt: "2027-01-15T00:00:00.000Z",
  });

  it("does not place an identity when a second account now has the address, or when nothing is hosted; it makes its own account", async () => {
    await env.DB.prepare("INSERT INTO accounts (id, created_at) VALUES ('a-1', 'x'), ('a-2', 'x')").run();
    await env.DB.prepare("INSERT INTO identities (provider, subject, account_id, display_name, created_at, email_hash, email_hosted) VALUES ('github','1','a-1','x','x','H',0), ('github','2','a-2','x','x','H',0)").run();
    const store = artifactStore(env);
    // Two accounts have the address now: no placement, even though the core asked for one.
    expect(await store.signIn(person("new-1", "s1", "H", true, "a-1"))).toEqual({ accountId: "new-1", joined: false });
    await env.DB.prepare("DELETE FROM identities WHERE account_id = 'a-2'").run();
    // One account, but nobody's mailbox host speaks (the new identity is not hosted, the matching one is not).
    expect(await store.signIn(person("new-2", "s2", "H", false, "a-1"))).toEqual({ accountId: "new-2", joined: false });
    // The two identities made above carry the address too; remove them so that one account has it.
    await env.DB.prepare("DELETE FROM identities WHERE provider = 'google'").run();
    // One account and the new identity is hosted: placed.
    expect(await store.signIn(person("new-3", "s3", "H", true, "a-1"))).toEqual({ accountId: "a-1", joined: true });
  });
});
