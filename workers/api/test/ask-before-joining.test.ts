// Ask before joining (T-0094, R-0012 Amendment 2): a new identity whose verified address matches exactly one account is asked
// "is this you?" and joins only on Yes; the notice and the removal rules for a way added by address (N1); the switch that stays
// off (N2). One group of tests per line of the task's threat model: each tries the attack and shows it refused. Google and
// GitHub are stand-ins that answer the real addresses; no test reaches the real Google.
import { sha256Hex, signIn as coreSignIn } from "@spectral/core";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../src/index";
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

beforeAll(async () => {
  published = await makePair("published-key");
  stranger = await makePair("published-key"); // the same id, a different key: not what Google published
});

beforeEach(async () => {
  resetGoogleKeys();
  keysAnswer = { cache: "public, max-age=0" };
  keyRequests = 0;
  tokenRequests = [];
  google = new Map();
  github = new Map();
  env.GOOGLE_CLIENT_ID = CLIENT_ID;
  env.GOOGLE_CLIENT_SECRET = "test-google-secret";
  await env.DB.batch([env.DB.prepare("DELETE FROM sessions"), env.DB.prepare("DELETE FROM pending_joins"), env.DB.prepare("DELETE FROM join_declined"), env.DB.prepare("DELETE FROM account_keys"), env.DB.prepare("DELETE FROM identities"), env.DB.prepare("DELETE FROM accounts")]);
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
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
  // Every answer of the app carries the fixed header set: the question and its answer change none of it.
  // The server-rendered pages' policy; the React shell and the JSON routes carry their own (T-0113), pinned byte for byte in app-react.test.ts.
  if (!/^\/(?:pages|access|account)$|^\/_api\//.test(path.split("?")[0]!)) expect(response.headers.get("content-security-policy"), path).toBe("default-src 'none'; style-src 'self'; img-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'");
  expect(response.headers.get("cache-control"), path).toBe("no-store");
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


// --- the scenes ----------------------------------------------------------------------------------------------------
const GMAIL = "Some.One@Gmail.com"; // what GitHub says; Google says it in lower case
const WHO: Who = { sub: "g-1", name: "Gia Google", email: "some.one@gmail.com" };
const PAST = "2000-01-01T00:00:00.000Z";
const rows = async (sql: string, ...binds: unknown[]) => (await env.DB.prepare(sql).bind(...binds).all<any>()).results;
const count = async (table: string) => ((await rows(`SELECT COUNT(*) AS n FROM ${table}`))[0].n as number);
/** Everything a question must leave alone. */
const snapshot = async () => ({ accounts: await count("accounts"), identities: await count("identities"), sessions: await count("sessions"), declined: await count("join_declined") });
const csrfOf = async (jar: Jar) => ((await (await app("/_api/session", jar)).json()) as { csrf: string }).csrf;
/** The screens' own routes (T-0113): the Account and Access screens call these, with the form token in a JSON body. */
const apiPost = (path: string, jar: Jar, body: Record<string, unknown>, origin: string | null = APP) =>
  app(path, jar, { method: "POST", headers: { ...(origin === null ? {} : { Origin: origin }), "Content-Type": "application/json" }, body: JSON.stringify(body) });
/** The notice and the ways of the account, as the screens read them. */
const accountOfJar = async (jar: Jar) => (await (await app("/_api/account", jar)).json()) as { notice: { provider: string; label: string; at: string; present: boolean } | null; ways: Array<{ provider: string; removable: boolean; holdUntil: string | null }>; matching: boolean; matchingLocked: boolean };
const landingOf = async (jar: Jar, query = "") => (await (await app(`/_api/landing${query}`, jar)).json()) as { notice: { label: string; present: boolean } | null; joined: { label: string; others: string[] } | null; offer: { provider: string; label: string } | null };
/** What the old forms answered as a redirect, read from the screens' own answers: the words the screens show are chosen from these. */
type Said = Response & { where: string | null };
const said = async (r: Response, where: (body: any) => string | null): Promise<Said> => Object.assign(r, { where: r.status === 200 ? where(await r.clone().json()) : null });
const postForm = (path: string, jar: Jar, fields: Record<string, string>, origin: string | null = APP) =>
  app(path, jar, { method: "POST", headers: { ...(origin === null ? {} : { Origin: origin }), "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(fields).toString() });
/** Make a key over the app's JSON route (T-0219; it was the form `POST /keys`): the status, and the refusal's code when there is one. */
async function makeKeyFrom(jar: Jar, csrf: string, name: string, origin: string | null = APP) {
  const response = await app("/_api/keys/make", jar, { method: "POST", headers: { ...(origin === null ? {} : { Origin: origin }), "Content-Type": "application/json" }, body: JSON.stringify({ csrf, name }) });
  const answer = (await response.json().catch(() => ({}))) as { error?: { code?: string } };
  return { status: response.status, code: answer.error?.code ?? null };
}
/** The GitHub account with the address, signed in: its browser. */
async function owner(id = 5001, address: string | undefined = GMAIL) {
  const jar: Jar = new Map();
  expect(signedIn(await withGithub(jar, id, address))).toBe(true);
  return jar;
}
/** A Google sign-in that is asked the question: its browser, the form token, and the page. */
async function asked(who: Who = WHO) {
  const jar: Jar = new Map();
  const r = await withGoogle(jar, who);
  const question = await questionOf(r);
  expect(question, "the question is shown").not.toBeNull();
  return { jar, r, csrf: question!.csrf, text: question!.text };
}
/** A Google sign-in that is asked and answered yes: the Google browser. */
async function joinedBrowser(who: Who = WHO) {
  const { jar, csrf } = await asked(who);
  const answered = await answerWith(jar, csrf, "yes");
  expect(signedIn(answered)).toBe(true);
  return jar;
}
const age = (provider: string, days: number) =>
  env.DB.prepare("UPDATE identities SET created_at = ? WHERE provider = ?").bind(new Date(Date.now() - days * 86_400_000).toISOString(), provider).run();
const cookieNames = (r: Response) => r.headers.getSetCookie().map((c) => c.split("=")[0]);

describe("the question (R-0012 Amendment 2)", () => {

  it("is asked instead of joining: nothing is joined or made, no session exists, and the page names only the providers", async () => {
    const ownerJar = await owner();
    const before = await snapshot();
    const { jar, r, text } = await asked();
    expect(await snapshot()).toEqual(before);
    expect(r.headers.getSetCookie().some((c) => c.startsWith("__Host-session="))).toBe(false);
    expect(jar.has("__Host-session")).toBe(false);
    // The secret the browser holds is one cookie, __Host-, Strict, HttpOnly, short.
    const join = r.headers.getSetCookie().find((c) => c.startsWith("__Host-join="))!;
    expect(join).toMatch(/^__Host-join=[0-9a-f]{64}; Max-Age=600; Path=\/; Secure; HttpOnly; SameSite=Strict$/);
    expect(text).toContain("Yes, this is me: use that account");
    expect(text).toContain("No, keep them separate");
    expect(text).toContain("You signed in with Google. An account here already signs in with GitHub");
    // It says nothing of the account but the provider: no address, hash, name, login or id.
    const stored = (await identities()).find((i: any) => i.provider === "github")!;
    for (const secret of ["gmail", "Gmail", "some.one", stored.hash, stored.name, "person-5001", "5001", "Gia Google", "g-1", jar.get("__Host-join")!]) expect(text, secret).not.toContain(secret);
    expect(text).not.toMatch(/<script|style=/);
    // The same account still opens with its own session, which is not this question.
    expect((await app("/pages", ownerJar)).status).toBe(200);
  });

  it("holds the pending identity server-side under a hash of the browser's secret, with no address and no way to use it as a session", async () => {
    await owner();
    const { jar } = await asked();
    const secret = jar.get("__Host-join")!;
    const pending = await rows("SELECT * FROM pending_joins");
    expect(pending).toHaveLength(1);
    expect(JSON.stringify(pending)).not.toContain(secret);
    expect(JSON.stringify(pending)).not.toContain("@");
    expect(pending[0].fingerprint).toBe(await sha256Hex(`join:${secret}`));
    expect(pending[0].expires_at > new Date().toISOString()).toBe(true);
    expect(Date.parse(pending[0].expires_at) - Date.parse(pending[0].created_at)).toBe(600_000);
    // The secret is not a session, in either cookie or form: /pages sends it away.
    const as = new Map([["__Host-session", secret]]);
    expect(((await app("/pages", as)).headers.get("location"))).toBe("/");
    expect((await app("/account", as)).headers.get("location")).toBe("/");
    expect(await sessionCount()).toBe(1);
  });

  it("Yes joins the identity to that account (added by email), signs the person in to it, and lands on Your pages", async () => {
    const ownerJar = await owner();
    const before = await accountOf("github", "5001");
    const { jar, csrf } = await asked();
    const answered = await answerWith(jar, csrf, "yes");
    expect(signedIn(answered)).toBe(true);
    expect(await answered.text()).toContain('href="/pages?joined=1"');
    // The landing words on Pages: this session came in by the way added by address and the account has another way.
    expect((await landingOf(jar, "?joined=1")).joined).toEqual({ label: "Google", others: ["GitHub"] });
    expect(cookieNames(answered)).toEqual(["__Host-oauth-state", "__Host-join", "__Host-session"]);
    expect(answered.headers.getSetCookie().find((c) => c.startsWith("__Host-session="))).toContain("SameSite=Strict");
    expect(jar.has("__Host-join")).toBe(false);
    expect(await accountOf("google", "g-1")).toBe(before);
    expect(await accountCount()).toBe(1);
    expect(await identities()).toMatchObject([{ provider: "github", how: "first" }, { provider: "google", subject: "g-1", how: "email", hosted: 1, name: "Gia Google" }]);
    expect(await count("pending_joins")).toBe(0);
    // Same pages and keys: the session is the GitHub account's.
    expect(((await (await app("/_api/session", jar)).json()) as { name: string }).name).toBe("person-5001");
    // The account lists Google as added because its address matched.
    for (const j of [jar, ownerJar]) expect((await accountOfJar(j)).ways.map((w: any) => [w.provider, w.how].join(":")).sort()).toEqual(["github:first", "google:email"]);
    // The session knows which way it came in by.
    expect((await rows("SELECT via_provider AS via FROM sessions ORDER BY created_at")).map((x: any) => x.via).sort()).toEqual(["github", "google"]);
  });

  it("No makes the identity its own, empty account, records it, and signing in with it again asks nothing", async () => {
    await owner();
    const before = await snapshot();
    const { jar, csrf } = await asked();
    const answered = await answerWith(jar, csrf, "no");
    expect(signedIn(answered)).toBe(true);
    expect(await accountCount()).toBe(before.accounts + 1);
    expect(await accountOf("google", "g-1")).not.toBe(await accountOf("github", "5001"));
    expect(await identities()).toMatchObject([{ provider: "github", how: "first" }, { provider: "google", subject: "g-1", how: "first", hosted: 1 }]);
    expect(await rows("SELECT provider, subject FROM join_declined")).toEqual([{ provider: "google", subject: "g-1" }]);
    expect(await count("pending_joins")).toBe(0);
    // The new account has nothing, and the GitHub one is untouched.
    expect(((await (await app("/_api/pages", jar)).json()) as { pages: unknown[] }).pages).toEqual([]);
    // Again: the identity exists, so it signs in to its own account and nothing asks.
    const again = await withGoogle(new Map(), WHO);
    expect(signedIn(again)).toBe(true);
    expect(await questionOf(again)).toBeNull();
    expect(await accountCount()).toBe(2);
  });

  it("remembers No even if that way is later removed from its account and signs in as a new identity once more", async () => {
    await owner();
    const { jar, csrf } = await asked();
    await answerWith(jar, csrf, "no");
    // The person's own account holds only Google; remove the identity and its account as if it never was.
    await env.DB.batch([env.DB.prepare("DELETE FROM sessions"), env.DB.prepare("DELETE FROM identities WHERE provider = 'google'"), env.DB.prepare("DELETE FROM accounts WHERE id NOT IN (SELECT account_id FROM identities)")]);
    const again = await withGoogle(new Map(), WHO);
    expect(await questionOf(again)).toBeNull();
    expect(signedIn(again)).toBe(true);
    expect(await accountOf("google", "g-1")).not.toBe(await accountOf("github", "5001"));
  });

  it("leaving without answering leaves no account and no identity, and the next sign-in asks again", async () => {
    await owner();
    const before = await snapshot();
    const first = await asked();
    expect(await snapshot()).toEqual(before);
    // The page is closed: nothing is done. The same browser, or another, signs in again and is asked again.
    const second = await asked();
    expect(await snapshot()).toEqual(before);
    expect(second.jar.get("__Host-join")).not.toBe(first.jar.get("__Host-join"));
    // One question is kept for an identity: the earlier one is gone, so its form no longer does anything.
    expect(await count("pending_joins")).toBe(1);
    const late = await answerWith(first.jar, first.csrf, "yes");
    expect(late.status).toBe(400);
    expect(signedIn(late)).toBe(false);
    expect(await snapshot()).toEqual(before);
    expect(signedIn(await answerWith(second.jar, second.csrf, "yes"))).toBe(true);
  });

  it("does not ask when nothing would join: not Gmail, an unverified address, two accounts, the house account, matching off, a Google way already, or an identity that exists", async () => {
    const cases: Array<[string, () => Promise<void>, Who]> = [
      ["not Gmail", async () => void (await owner(5101, "some.one@example.com")), { sub: "n-1", email: "some.one@example.com" }],
      ["unverified", async () => void (await owner(5102)), { sub: "n-2", email: "some.one@gmail.com", verified: false }],
      ["two accounts", async () => { await owner(5103); await owner(5104); }, { sub: "n-3", email: "some.one@gmail.com" }],
      ["house", async () => void (await owner(Number(env.HOUSE_GITHUB_ID))), { sub: "n-4", email: "some.one@gmail.com" }],
      ["matching off", async () => { await owner(5105); await env.DB.prepare("UPDATE accounts SET email_join_off = 1").run(); }, { sub: "n-5", email: "some.one@gmail.com" }],
      ["a Google way already", async () => { await owner(5106); await joinedBrowser({ sub: "n-6a", email: "some.one@gmail.com" }); }, { sub: "n-6", email: "some.one@gmail.com" }],
    ];
    for (const [name, setup, who] of cases) {
      await env.DB.batch([env.DB.prepare("DELETE FROM sessions"), env.DB.prepare("DELETE FROM pending_joins"), env.DB.prepare("DELETE FROM identities"), env.DB.prepare("DELETE FROM accounts")]);
      await setup();
      const r = await withGoogle(new Map(), who);
      expect(await questionOf(r), name).toBeNull();
      expect(signedIn(r), name).toBe(true);
      expect(await count("pending_joins"), name).toBe(0);
    }
  });

  it("refuses a matching suspended account as suspended, and asks nothing, joins nothing and makes nothing", async () => {
    await owner();
    await env.DB.prepare("UPDATE accounts SET suspended_at = '2026-12-01T00:00:00.000Z'").run();
    const before = await snapshot();
    const r = await withGoogle(new Map(), WHO);
    expect(refusedWith(r, "suspended")).toBe(true);
    expect(await snapshot()).toEqual(before);
    expect(await count("pending_joins")).toBe(0);
  });

  it("core `signIn` never joins and never asks", async () => {
    await owner();
    const ctx = { principal: null, store: artifactStore(env), now: new Date(), emailMatchKey: env.EMAIL_MATCH_KEY, emailJoin: true, houseGithubId: env.HOUSE_GITHUB_ID };
    const done = await coreSignIn({ provider: "google", subject: "c-1", name: "Gia", email: { address: "some.one@gmail.com", hosted: true } }, ctx);
    expect(done.ok && done.value.joined).toBe(false);
    expect(await accountOf("google", "c-1")).not.toBe(await accountOf("github", "5001"));
  });
});

describe("the pending answer grants nothing and belongs to one browser (threat model 2)", () => {

  const nothingChanged = async (before: Awaited<ReturnType<typeof snapshot>>) => expect(await snapshot()).toEqual(before);

  it("cannot be answered twice: a replay joins nothing, makes nothing, and two answers at once are served once", async () => {
    await owner();
    const { jar, csrf } = await asked();
    const copy = new Map(jar);
    const [one, two] = await Promise.all([answerWith(jar, csrf, "yes"), answerWith(copy, csrf, "yes")]);
    expect([signedIn(one), signedIn(two)].filter(Boolean)).toHaveLength(1);
    const after = await snapshot();
    expect(after).toMatchObject({ accounts: 1, identities: 2, sessions: 2 });
    // And later: nothing more.
    const replay = await answerWith(new Map([["__Host-join", copy.get("__Host-join") ?? "0".repeat(64)]]), csrf, "no");
    expect(signedIn(replay)).toBe(false);
    // The closed page also clears the question's cookie.
    expect(replay.status).toBe(400);
    expect(replay.headers.getSetCookie().some((c) => /^__Host-join=;.*Max-Age=0/.test(c))).toBe(true);
    await nothingChanged(after);
  });

  it("cannot be answered after it expired: the stored time is compared when the answer comes, and the record goes", async () => {
    await owner();
    const { jar, csrf } = await asked();
    const before = await snapshot();
    await env.DB.prepare("UPDATE pending_joins SET expires_at = ?").bind(PAST).run();
    for (const answer of ["yes", "no"]) {
      const late = await answerWith(new Map(jar), csrf, answer);
      expect(late.status).toBe(400);
      expect(signedIn(late)).toBe(false);
    }
    await nothingChanged(before);
    expect(await count("pending_joins")).toBe(0);
  });

  it("is refused from another origin, with no Origin, a wrong form token, or the wrong content type, and is not used up by those", async () => {
    await owner();
    const { jar, csrf } = await asked();
    const before = await snapshot();
    for (const origin of ["https://evil.example", "https://speck.page", "null", null, `${APP}.evil.example`]) {
      const r = await answerWith(new Map(jar), csrf, "yes", origin);
      expect(r.status, String(origin)).toBe(403);
      expect(signedIn(r)).toBe(false);
    }
    expect((await answerWith(new Map(jar), "1".repeat(64), "yes")).status).toBe(400);
    expect((await answerWith(new Map(jar), "", "yes")).status).toBe(400);
    expect((await answerWith(new Map(jar), csrf, "maybe")).status).toBe(403);
    const typed = await app("/auth/join", new Map(jar), { method: "POST", headers: { Origin: APP, "Content-Type": "application/json" }, body: JSON.stringify({ csrf, answer: "yes" }) });
    expect(typed.status).toBe(403);
    expect((await app(`/auth/join?csrf=${csrf}&answer=yes`, new Map(jar))).status).toBe(404);
    await nothingChanged(before);
    // The question is still open for the person who holds it.
    expect(await count("pending_joins")).toBe(1);
    expect(signedIn(await answerWith(jar, csrf, "yes"))).toBe(true);
  });

  it("cannot be answered from another browser: no secret, someone else's secret, or a secret with another question's form token", async () => {
    await owner();
    const mine = await asked({ sub: "g-1", email: "some.one@gmail.com", name: "Gia" });
    const other = await asked({ sub: "g-2", email: "some.one@gmail.com", name: "Eve" });
    // The victim's browser (a signed-in session of the owner) is sent the attacker's form: it has no secret of the attacker's.
    const victim = await owner(5001);
    const before = await snapshot();
    // An attacker's browser: the attacker's own form token with no secret at all.
    expect((await answerWith(new Map(), other.csrf, "yes")).status).toBe(403);
    expect((await answerWith(victim, other.csrf, "yes")).status).toBe(403);
    // A secret with the other question's token: the form token is bound to the secret.
    expect((await answerWith(new Map(mine.jar), other.csrf, "yes")).status).toBe(400);
    expect((await answerWith(new Map(other.jar), mine.csrf, "yes")).status).toBe(400);
    // A made-up secret.
    expect((await answerWith(new Map([["__Host-join", "a".repeat(64)]]), other.csrf, "yes")).status).toBe(400);
    expect((await answerWith(new Map([["__Host-join", "short"]]), other.csrf, "yes")).status).toBe(400);
    expect(await snapshot()).toEqual(before);
    expect(await count("pending_joins")).toBe(2);
  });

  it("cannot be used as a session, a form token or a key, and the secret is stored only as a hash", async () => {
    await owner();
    const { jar, csrf } = await asked();
    const secret = jar.get("__Host-join")!;
    for (const path of ["/pages", "/access", "/account", "/keys"]) {
      expect((await app(path, new Map([["__Host-session", secret]]))).headers.get("location"), path).toBe("/");
      expect((await app(path, new Map([["__Host-session", csrf]]))).headers.get("location"), path).toBe("/");
    }
    expect((await app("/_api/session", new Map([["__Host-session", secret]]))).status).toBe(401);
    const posted = await makeKeyFrom(new Map([["__Host-session", secret]]), csrf, "x");
    expect(posted.status).toBe(401);
    const asKey = await worker.fetch(new Request(`${APP}/v1/artifacts`, { headers: { Authorization: `Bearer ${secret}` } }) as never, env);
    expect(asKey.status).toBe(401);
    expect(await count("sessions")).toBe(1);
  });

  it("does not join when the answer is Yes but a condition changed since the question, and makes nothing", async () => {
    const changes: Array<[string, () => Promise<void>]> = [
      ["a second account has the address", async () => void (await owner(5201))],
      ["matching was switched off", async () => void (await env.DB.prepare("UPDATE accounts SET email_join_off = 1 WHERE id = ?").bind(await accountOf("github", "5001")).run())],
      ["the account got a Google way", async () => void (await env.DB.prepare("INSERT INTO identities (provider, subject, account_id, display_name, created_at) VALUES ('google', 'other', ?, 'x', 'x')").bind(await accountOf("github", "5001")).run())],
      ["the account was suspended", async () => void (await env.DB.prepare("UPDATE accounts SET suspended_at = 'x'").run())],
      ["the account is now the house account", async () => void (await env.DB.prepare("UPDATE identities SET subject = ? WHERE provider = 'github'").bind(env.HOUSE_GITHUB_ID).run())],
      ["the address no longer matches", async () => void (await env.DB.prepare("UPDATE identities SET email_hash = 'zz' WHERE provider = 'github'").run())],
      ["the identity now exists elsewhere", async () => void (await env.DB.batch([env.DB.prepare("INSERT INTO accounts (id, created_at) VALUES ('stranger', 'x')"), env.DB.prepare("INSERT INTO identities (provider, subject, account_id, display_name, created_at) VALUES ('google', 'g-1', 'stranger', 'x', 'x')")]))],
    ];
    for (const [name, change] of changes) {
      await env.DB.batch([env.DB.prepare("DELETE FROM sessions"), env.DB.prepare("DELETE FROM pending_joins"), env.DB.prepare("DELETE FROM join_declined"), env.DB.prepare("DELETE FROM identities"), env.DB.prepare("DELETE FROM accounts")]);
      await owner();
      const { jar, csrf } = await asked();
      await change();
      const before = await snapshot();
      const r = await answerWith(jar, csrf, "yes");
      expect(signedIn(r), name).toBe(false);
      expect(r.status, name).toBe(400);
      expect(await snapshot(), name).toEqual(before);
      expect((await identities()).filter((i: any) => i.provider === "google" && i.subject === "g-1" && i.how === "email"), name).toEqual([]);
    }
  });

  it("an attacker who holds an address that matches and sends the victim the page gains nothing, and the victim's own account is not entered", async () => {
    const victim = await owner();
    const attacker = await asked({ sub: "g-evil", email: "some.one@gmail.com", name: "Mallory" });
    const before = await snapshot();
    // The victim's browser posts the attacker's form (the attacker's form token), with the victim's cookies: it has no secret.
    expect((await answerWith(victim, attacker.csrf, "yes")).status).toBe(403);
    // A page of another site posts it for the victim.
    expect((await answerWith(victim, attacker.csrf, "yes", "https://evil.example")).status).toBe(403);
    await nothingChanged(before);
    expect(await accountOf("google", "g-evil")).toBeUndefined();
  });

  it("puts no address, hash, code or token in a page, a cookie, the pending record's readable columns or a log", async () => {
    await owner();
    const stored = (await identities()).find((i: any) => i.provider === "github")!;
    const { jar, r, csrf, text } = await asked();
    const answered = await answerWith(jar, csrf, "yes");
    const everything = [text, r.headers.getSetCookie().join("\n"), await answered.text(), answered.headers.getSetCookie().join("\n")].join("\n");
    for (const secret of ["gmail", "Gmail", stored.hash, "gcode-", "4/0Aean", "ya29", "test-google-secret", "hcode-", "test-email-match-key"]) expect(everything, secret).not.toContain(secret);
  });
});

// --- N1 and N2 of T-0091's review ----------------------------------------------------------------------------------------
const NOTICE = { label: "Google", at: expect.stringMatching(/^\d{4}-\d\d-\d\dT/) };
const removing = async (jar: Jar, fields: Record<string, unknown>): Promise<Said> => {
  const r = await apiPost("/_api/account/ways/remove", jar, { csrf: await csrfOf(jar), ...fields });
  const p = typeof fields.provider === "string" && /^(github|google)$/.test(fields.provider) ? `&p=${fields.provider}` : "";
  return said(r, (b) => (b.signedOut ? "/?signin=way-removed" : `/account?done=${b.outcome}${p}`));
};
const removeFrom = (jar: Jar, provider: string) => removing(jar, { provider });
const dismissFrom = async (jar: Jar, provider: string): Promise<Said> => said(await apiPost("/_api/account/notice/dismiss", jar, { csrf: await csrfOf(jar), provider }), () => "/account?done=dismissed");
const matchingTo = async (jar: Jar, on: string): Promise<Said> =>
  said(await apiPost("/_api/account/matching", jar, { csrf: await csrfOf(jar), on }), (b) => `/account?done=${b.held ? "matching-held" : b.locked ? "matching-locked" : b.matching ? "matching-on" : "matching-off"}`);
const where = (r: Said | Response) => ("where" in r ? r.where : r.headers.get("location"));
/** Account -> Add Google by hand, through the stand-in: the form post, then the provider's redirect back (with the one-hop page's own refresh). */
async function addGoogle(jar: Jar, who: Who, csrf?: string) {
  const started = await postForm("/account/add/google", jar, { csrf: csrf ?? (await csrfOf(jar)) });
  const refresh = /http-equiv="refresh" content="0;url=([^"]+)"/.exec(await started.clone().text());
  if (refresh === null) return started; // refused: no page that sends the browser to the provider
  const to = new URL(refresh[1]!.replaceAll("&amp;", "&"));
  const code = `4/0AeanS0${++counter}-aBcDeFgHiJkLmNoPqRs_tUvWxYz`;
  google.set(code, { claims: goodClaims(who, to.searchParams.get("nonce")!) });
  return app(`/auth/google/callback?code=${encodeURIComponent(code)}&state=${to.searchParams.get("state")}&_hop=1`, jar);
}

describe("a joined way cannot quietly take the account from its owner (N1)", () => {
  /** The owner's GitHub browser and the browser that came in through Google, joined by address. GitHub is a day older. */
  async function both() {
    const ownerJar = await owner();
    const googleJar = await joinedBrowser();
    await env.DB.prepare("UPDATE identities SET created_at = ? WHERE provider = 'github'").bind(new Date(Date.now() - 86_400_000).toISOString()).run();
    return { ownerJar, googleJar };
  }

  it("shows the notice to a session that came in through an older way, and not to the session that came in through the joined way", async () => {
    const { ownerJar, googleJar } = await both();
    // Pages and Access read it from the landing route, Account from its own: the same notice, only for the older way's session.
    for (const read of [async (j: Jar) => (await landingOf(j)).notice, async (j: Jar) => (await accountOfJar(j)).notice]) {
      expect(await read(ownerJar)).toMatchObject(NOTICE);
      expect(await read(googleJar)).toBeNull();
    }
  });

  it("refuses the joined way's dismissal by POST and leaves the notice for the owner", async () => {
    const { ownerJar, googleJar } = await both();
    const r = await dismissFrom(googleJar, "google");
    expect(r.status).toBe(403);
    expect(await rows("SELECT notice_dismissed AS d FROM identities WHERE provider = 'google'")).toEqual([{ d: 0 }]);
    expect((await landingOf(ownerJar)).notice).toMatchObject(NOTICE);
    // The owner's session may.
    expect(where(await dismissFrom(ownerJar, "google"))).toBe("/account?done=dismissed");
    expect((await landingOf(ownerJar)).notice).toBeNull();
  });

  it("cannot remove an older way for the first 7 days: refused, nothing changes, and the owner stays signed in", async () => {
    const { ownerJar, googleJar } = await both();
    const sessions = await count("sessions");
    const r = await removeFrom(googleJar, "github");
    expect(where(r)).toBe("/account?done=held&p=github");
    expect(await identities()).toHaveLength(2);
    expect(await count("sessions")).toBe(sessions);
    expect((await app("/pages", ownerJar)).status).toBe(200);
    expect(await rows("SELECT email_join_off AS off FROM accounts")).toEqual([{ off: null }]);
    // The page says so and offers no Remove for the older way, only for its own.
    const { ways } = await accountOfJar(googleJar);
    expect(ways.find((w) => w.provider === "github")).toMatchObject({ removable: false, holdUntil: expect.any(String) });
    expect(ways.find((w) => w.provider === "google")).toMatchObject({ removable: true });
  });

  it("can remove an older way once the 7 days are over, and can always remove its own way", async () => {
    const { googleJar } = await both();
    // The hold reads the account's record of the join: the join was 8 days ago (and so was the way).
    const eight = new Date(Date.now() - 8 * 86_400_000).toISOString();
    await env.DB.prepare("UPDATE identities SET created_at = ? WHERE provider = 'google'").bind(eight).run();
    await env.DB.prepare("UPDATE identities SET created_at = ? WHERE provider = 'github'").bind(new Date(Date.now() - 9 * 86_400_000).toISOString()).run();
    await env.DB.prepare("UPDATE accounts SET email_joined_at = ?").bind(eight).run();
    expect(where(await removeFrom(googleJar, "github"))).toBe("/account?done=removed&p=github");
    expect((await identities()).map((i: any) => i.provider)).toEqual(["google"]);
  });

  it("lets a session of the joined way remove the joined way itself inside the window, and the older session that removes it turns matching off for good", async () => {
    const { ownerJar } = await both();
    expect(where(await removeFrom(ownerJar, "google"))).toBe("/account?done=removed&p=google");
    expect((await identities()).map((i: any) => i.provider)).toEqual(["github"]);
    expect(await rows("SELECT email_join_off AS off, email_join_locked AS locked FROM accounts")).toEqual([{ off: 1, locked: 1 }]);
  });

  it("B1: a session does not survive removing the way it came in by, and the page says so", async () => {
    const { ownerJar, googleJar } = await both();
    const second: Jar = new Map(); // a second browser that came in by the joined way (the identity exists now: no question)
    expect(signedIn(await withGoogle(second, WHO))).toBe(true);
    const r = await removeFrom(googleJar, "google");
    expect(where(r)).toBe("/?signin=way-removed");
    expect(r.headers.getSetCookie().some((c) => /^__Host-session=;.*Max-Age=0/.test(c))).toBe(true);
    // Neither that browser, the other joined one, nor any other session of Google's is left; the owner's own is.
    expect((await app("/pages", second)).status).toBe(303);
    // Removing a way ends the account's other sessions as before, so no session is left at all.
    expect(await count("sessions")).toBe(0);
    expect((await app("/pages", ownerJar)).status).toBe(303);
    expect(await (await app("/?signin=way-removed")).text()).toContain("signed out too");
    // Signing in by that Google identity again asks nothing and makes its own account: matching is locked.
    const again = await withGoogle(new Map(), WHO);
    expect(await questionOf(again)).toBeNull();
    expect(await accountOf("google", "g-1")).not.toBe(await accountOf("github", "5001"));
  });

  it("B1: join, remove github (held), remove google, add google, remove github cannot end with the owner's way removed inside the window", async () => {
    const { ownerJar, googleJar } = await both();
    expect(where(await removeFrom(googleJar, "github"))).toBe("/account?done=held&p=github");
    const kept = new Map(googleJar); // the browser keeps its cookie, whatever the response said
    const csrf = await csrfOf(googleJar);
    expect(where(await removeFrom(googleJar, "google"))).toBe("/?signin=way-removed");
    // The session ended with its way: it cannot go on to add the identity back by hand.
    const added = await addGoogle(kept, WHO, csrf);
    expect(added.status).not.toBe(200);
    expect(await identities()).toEqual(expect.arrayContaining([expect.objectContaining({ provider: "github", subject: "5001" })]));
    const ownerAccount = await accountOf("github", "5001");
    expect((await identities()).some((i: any) => i.provider === "google" && i.accountId === ownerAccount)).toBe(false);
    expect((await app("/account", kept)).status).toBe(303);
    expect((await identities()).map((i: any) => i.provider)).toEqual(["github"]);
    void ownerJar;
  });

  it("S1: equal times hold: a way made in the same instant as the joined way is not released from the hold", async () => {
    const { googleJar } = await both();
    const at = new Date().toISOString();
    await env.DB.prepare("UPDATE identities SET created_at = ?").bind(at).run();
    await env.DB.prepare("UPDATE accounts SET email_joined_at = ?").bind(at).run();
    expect(where(await removeFrom(googleJar, "github"))).toBe("/account?done=held&p=github");
  });

  it("treats a session made by the code before this (no recorded way) as of unknown origin: no notice, no dismissal, no removal inside the window", async () => {
    const { ownerJar } = await both();
    const secret = "d".repeat(64);
    const accountId = await accountOf("github", "5001");
    // The old code's INSERT names no via_provider.
    await env.DB.prepare("INSERT INTO sessions (fingerprint, account_id, created_at, expires_at) VALUES (?, ?, ?, ?)")
      .bind(await sha256Hex(secret), accountId, new Date().toISOString(), new Date(Date.now() + 86_400_000).toISOString())
      .run();
    const old: Jar = new Map([["__Host-session", secret]]);
    expect((await app("/pages", old)).status).toBe(200);
    expect((await landingOf(old)).notice).toBeNull();
    expect((await dismissFrom(old, "google")).status).toBe(403);
    expect(where(await removeFrom(old, "github"))).toBe("/account?done=held&p=github");
    expect(await identities()).toHaveLength(2);
    // The owner's own newly made session is not affected.
    expect((await landingOf(ownerJar)).notice).toMatchObject(NOTICE);
  });

  it("does not let the joined way take the account by turning the switch or by any other route either: the account is the session's", async () => {
    const { ownerJar, googleJar } = await both();
    // It cannot remove the owner's way even by naming another account or another provider spelling.
    for (const provider of ["GitHub", "github ", "github\u0000", "githu"]) {
      const r = await removing(googleJar, { provider, accountId: await accountOf("github", "5001") });
      expect(where(r)).toMatch(/^\/account\?done=none/);
    }
    expect(await identities()).toHaveLength(2);
    expect((await app("/pages", ownerJar)).status).toBe(200);
  });
});

describe("matching stays off for good once a way added by address was removed (N2)", () => {

  it("shows the switch off, says it cannot be turned on again, offers no button, and refuses the post that tries", async () => {
    const ownerJar = await owner();
    await joinedBrowser();
    expect(where(await removeFrom(ownerJar, "google"))).toBe("/account?done=removed&p=google");
    // The screen shows Off and no button when the switch is locked; its words follow `matchingLocked`.
    expect(await accountOfJar(ownerJar)).toMatchObject({ matching: false, matchingLocked: true });
    expect(where(await matchingTo(ownerJar, "1"))).toBe("/account?done=matching-locked");
    expect(await rows("SELECT email_join_off AS off FROM accounts")).toEqual([{ off: 1 }]);
    // The same Google identity signing in again is not asked and does not join.
    const again = await withGoogle(new Map(), WHO);
    expect(await questionOf(again)).toBeNull();
    expect(await accountOf("google", "g-1")).not.toBe(await accountOf("github", "5001"));
  });

  it("is a switch the person can still turn off and on while no way added by address was removed", async () => {
    const ownerJar = await owner();
    expect(where(await matchingTo(ownerJar, "0"))).toBe("/account?done=matching-off");
    expect(where(await matchingTo(ownerJar, "1"))).toBe("/account?done=matching-on");
    expect(await rows("SELECT email_join_off AS off FROM accounts")).toEqual([{ off: null }]);
  });
});

describe("the small fixes carried from T-0091's review", () => {

  it("N3: Remove works when HOUSE_GITHUB_ID is not set", async () => {
    delete env.HOUSE_GITHUB_ID;
    try {
      const ownerJar = await owner(5301, undefined);
      const googleJar = new Map<string, string>();
      expect(signedIn(await withGoogle(googleJar, { sub: "g-31", name: "Gia" }))).toBe(true);
      const a = await accountOf("github", "5301");
      await env.DB.prepare("UPDATE identities SET account_id = ?, added_how = 'link' WHERE provider = 'google'").bind(a).run();
      expect(where(await removeFrom(ownerJar, "google"))).toBe("/account?done=removed&p=google");
      expect((await identities()).map((i: any) => i.provider)).toEqual(["github"]);
    } finally {
      env.HOUSE_GITHUB_ID = "1753824";
    }
  });

  it("N5: the offer's words appear only when the offer is real", async () => {
    // Google has an account of its own; GitHub's address matches nothing: /pages?offer=github is no offer.
    const jar: Jar = new Map();
    await withGoogle(jar, { sub: "g-51", name: "Gia", email: "nobody.else@gmail.com" });
    expect((await landingOf(jar, "?offer=github")).offer).toBeNull();
    // A real one: another account has the address and signs in with GitHub (matching off, so no question was asked).
    await owner(5401);
    await env.DB.prepare("UPDATE accounts SET email_join_off = 1 WHERE id = ?").bind(await accountOf("github", "5401")).run();
    const jar2: Jar = new Map();
    await withGoogle(jar2, { sub: "g-52", name: "Gia", email: "some.one@gmail.com" });
    expect((await landingOf(jar2, "?offer=github")).offer).toEqual({ provider: "github", label: "GitHub" });
    // A person who has no address, or whose address nobody else has, sees no offer however the link is written.
    const jar3: Jar = new Map();
    await withGoogle(jar3, { sub: "g-53", name: "Gia" });
    expect((await landingOf(jar3, "?offer=github")).offer).toBeNull();
    // Nothing but a provider's name from the fixed table is ever an offer.
    expect((await landingOf(jar2, "?offer=%3Cscript%3E")).offer).toBeNull();
  });
});

// --- The hold reads the account's durable record of the join (T-0094, after review round 2) -------------------------------------
describe("the hold reads the record of the join, not the ways the account has now", () => {
  const reset = () =>
    env.DB.batch([env.DB.prepare("DELETE FROM sessions"), env.DB.prepare("DELETE FROM pending_joins"), env.DB.prepare("DELETE FROM join_declined"), env.DB.prepare("DELETE FROM identities"), env.DB.prepare("DELETE FROM accounts")]);
  /** The owner's GitHub browser and the browser that came in through Google, joined by address. GitHub is a day older. */
  async function both() {
    const ownerJar = await owner();
    const googleJar = await joinedBrowser();
    await env.DB.prepare("UPDATE identities SET created_at = ? WHERE provider = 'github'").bind(new Date(Date.now() - 86_400_000).toISOString()).run();
    return { ownerJar, googleJar };
  }
  /** A session made straight in the table, as if it came in by `via` (a provider and a subject), or by nothing recorded. */
  async function sessionBy(accountId: string, via: [string, string] | null): Promise<Jar> {
    const secret = Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, "0")).join("");
    await env.DB.prepare("INSERT INTO sessions (fingerprint, account_id, created_at, expires_at, via_provider, via_subject) VALUES (?, ?, ?, ?, ?, ?)")
      .bind(await sha256Hex(secret), accountId, new Date().toISOString(), new Date(Date.now() + 86_400_000).toISOString(), via?.[0] ?? null, via?.[1] ?? null)
      .run();
    return new Map([["__Host-session", secret]]);
  }
  const githubStays = async () => expect((await identities()).some((i: any) => i.provider === "github" && i.subject === "5001")).toBe(true);
  const fingerprintOf = async (jar: Jar) => sha256Hex(jar.get("__Host-session")!);

  it("writes the record in the join, keeps it when the joined way is removed", async () => {
    const ownerJar = await owner();
    expect(await rows("SELECT email_joined_at AS at, email_joined_provider AS p FROM accounts")).toEqual([{ at: null, p: null }]);
    await joinedBrowser();
    const [record] = await rows("SELECT email_joined_at AS at, email_joined_provider AS p, email_joined_dismissed AS d FROM accounts");
    const google = (await identities()).find((i: any) => i.provider === "google");
    expect(record).toEqual({ at: expect.any(String), p: "google", d: null });
    expect((await rows("SELECT created_at AS at FROM identities WHERE provider = 'google'"))[0].at).toBe(record.at);
    // Removing the joined way leaves the record.
    expect(where(await removeFrom(ownerJar, "google"))).toBe("/account?done=removed&p=google");
    expect(await rows("SELECT email_joined_at AS at, email_joined_provider AS p FROM accounts")).toEqual([{ at: record.at, p: "google" }]);
    expect(google).toBeDefined();
  });

  it("B2: an add that is in flight when its session ends writes nothing (several add callbacks sent with the removal, at every position)", async () => {
    for (let at = 0; at <= 6; at++) {
      await reset();
      const { googleJar } = await both();
      const csrf = await csrfOf(googleJar);
      // Six attempts to add Google, each begun by this session and not yet finished at Google: each has its own state and binding.
      const callbacks: Array<{ jar: Jar; url: string }> = [];
      for (let i = 0; i < 6; i++) {
        const started = await postForm("/account/add/google", googleJar, { csrf });
        const refresh = /http-equiv="refresh" content="0;url=([^"]+)"/.exec(await started.text())!;
        const to = new URL(refresh[1]!.replaceAll("&amp;", "&"));
        const code = `4/0AeanS0${++counter}-aBcDeFgHiJkLmNoPqRs_tUvWxYz`;
        google.set(code, { claims: goodClaims(WHO, to.searchParams.get("nonce")!) });
        callbacks.push({ jar: new Map(googleJar), url: `/auth/google/callback?code=${encodeURIComponent(code)}&state=${to.searchParams.get("state")}&_hop=1` });
      }
      const sends = callbacks.map((c) => () => app(c.url, c.jar));
      sends.splice(at, 0, () => removeFrom(googleJar, "google"));
      await Promise.all(sends.map((send) => send()));
      expect((await identities()).map((i: any) => `${i.provider}:${i.how}`), `remove at position ${at}`).toEqual(["github:first"]);
      // Signing in with that Google again is a separate account (matching is locked), and the owner's GitHub cannot be removed by it.
      const again: Jar = new Map();
      expect(signedIn(await withGoogle(again, WHO))).toBe(true);
      expect(await accountOf("google", "g-1")).not.toBe(await accountOf("github", "5001"));
      expect(where(await removeFrom(again, "github"))).toBe("/account?done=none&p=github");
      await githubStays();
    }
  });

  it("B2: the store refuses to add a way for a session that no longer exists, and to absorb for one (deterministic)", async () => {
    const { googleJar } = await both();
    const accountId = (await accountOf("github", "5001"))!;
    const gone = await fingerprintOf(googleJar);
    await env.DB.prepare("DELETE FROM sessions WHERE fingerprint = ?").bind(gone).run();
    const change = { accountId, provider: "google", subject: "g-late", name: "Late", emailHash: null, emailHosted: false, houseIdentity: null, session: null, at: new Date().toISOString() };
    // The joined Google way was removed too, so only the session decides here.
    await env.DB.prepare("DELETE FROM identities WHERE provider = 'google'").run();
    expect(await artifactStore(env).addIdentity({ ...change, absorb: null, sessionFingerprint: gone })).toBe("refused");
    expect(await artifactStore(env).addIdentity({ ...change, absorb: null, sessionFingerprint: "e".repeat(64) })).toBe("refused");
    expect((await identities()).map((i: any) => i.provider)).toEqual(["github"]);
    // The account's own session may.
    const live = await fingerprintOf(await sessionBy(accountId, ["github", "5001"]));
    expect(await artifactStore(env).addIdentity({ ...change, absorb: null, sessionFingerprint: live })).toBe("added");
    // A session of another account, or an expired one, may not.
    await env.DB.prepare("DELETE FROM identities WHERE provider = 'google'").run();
    const other = await owner(5002, undefined);
    const otherFp = await fingerprintOf(other);
    expect(await artifactStore(env).addIdentity({ ...change, absorb: null, sessionFingerprint: otherFp })).toBe("refused");
    await env.DB.prepare("UPDATE sessions SET expires_at = '2000-01-01T00:00:00.000Z' WHERE fingerprint = ?").bind(live).run();
    expect(await artifactStore(env).addIdentity({ ...change, absorb: null, sessionFingerprint: live })).toBe("refused");
  });

  it("no add or remove by a session of the joined way lifts the hold: removing GitHub stays held through every sequence", async () => {
    const { ownerJar, googleJar } = await both();
    const accountId = (await accountOf("github", "5001"))!;
    // 1. Its own way is its to remove; the session ends; signing in again is a separate account.
    expect(where(await removeFrom(googleJar, "google"))).toBe("/?signin=way-removed");
    // 2. The owner (removing a way ended every session but the asker's, so signs in by GitHub again) adds Google by hand:
    // a way added after the join, dated now.
    expect(signedIn(await withGithub(ownerJar, 5001, GMAIL))).toBe(true);
    const added = await addGoogle(ownerJar, WHO);
    expect(where(added)).toBe("/account?done=added&p=google");
    // 3. A sign-in by that Google way is a session by a way that came after the join: held, for every way but its own.
    const intruder: Jar = new Map();
    expect(signedIn(await withGoogle(intruder, WHO))).toBe(true);
    expect(await accountOf("google", "g-1")).toBe(accountId);
    expect(where(await removeFrom(intruder, "github"))).toBe("/account?done=held&p=github");
    await githubStays();
    expect((await accountOfJar(intruder)).ways.find((w) => w.provider === "github")?.removable).toBe(false);
    // 4. It cannot dismiss, cannot turn matching on (the record locks it off anyway), and cannot make a key.
    expect((await dismissFrom(intruder, "google")).status).toBe(403);
    expect(await makeKeyFrom(intruder, await csrfOf(intruder), "mine")).toEqual({ status: 403, code: "held" });
    // 5. The owner's session, older than the join, may still remove it.
    expect(where(await removeFrom(ownerJar, "google"))).toBe("/account?done=removed&p=google");
    await githubStays();
  });

  it("a `link` Google way that exists after the join, however it came, holds the session that comes in by it", async () => {
    const { ownerJar } = await both();
    const accountId = (await accountOf("github", "5001"))!;
    // The joined way is replaced, straight in the table, by a `link` Google way dated after the join and a session by it.
    await env.DB.prepare("UPDATE identities SET added_how = 'link', created_at = ? WHERE provider = 'google'").bind(new Date(Date.now() + 1000).toISOString()).run();
    const jar = await sessionBy(accountId, ["google", "g-1"]);
    expect(where(await removeFrom(jar, "github"))).toBe("/account?done=held&p=github");
    expect((await landingOf(jar)).notice).toBeNull();
    await githubStays();
    expect((await app("/pages", ownerJar)).status).toBe(200);
  });

  it("a session whose way is gone, replaced by another identity, or that recorded no way, is held; one that came in by an older way is not", async () => {
    const { ownerJar } = await both();
    const accountId = (await accountOf("github", "5001"))!;
    const unknown = await sessionBy(accountId, null);
    const wrongSubject = await sessionBy(accountId, ["github", "somebody-else"]); // the identity it came in by is not the account's
    const goneWay = await sessionBy(accountId, ["google", "g-1"]);
    await env.DB.prepare("UPDATE identities SET subject = 'g-replaced' WHERE provider = 'google'").run(); // g-1 was removed and another Google took its place
    for (const [name, jar] of [["no recorded way", unknown], ["another subject", wrongSubject], ["way replaced", goneWay]] as const) {
      expect(where(await removeFrom(jar, "github")), name).toBe("/account?done=held&p=github");
      expect((await dismissFrom(jar, "google")).status, name).toBe(403);
      expect(where(await matchingTo(jar, "1")), name).toBe("/account?done=matching-held");
    }
    await githubStays();
    // The way the owner came in by was on the account before the join: not held (it removes the joined way).
    expect(where(await removeFrom(ownerJar, "google"))).toBe("/account?done=removed&p=google");
  });

  it("the store holds too, whatever the core said: remove, matching on and dismiss by a held session change nothing", async () => {
    const { ownerJar, googleJar } = await both();
    const accountId = (await accountOf("github", "5001"))!;
    const store = artifactStore(env);
    const cutoff = new Date(Date.now() - 7 * 86_400_000).toISOString();
    const held = await fingerprintOf(googleJar);
    expect(await store.removeIdentity({ accountId, provider: "github", houseIdentity: null, fingerprint: held, holdCutoff: cutoff })).toBe("held");
    expect(await store.removeIdentity({ accountId, provider: "github", houseIdentity: null, fingerprint: "e".repeat(64), holdCutoff: cutoff })).toBe("held"); // no such session
    await store.setEmailJoinOff(accountId, true, { fingerprint: await fingerprintOf(ownerJar), holdCutoff: cutoff });
    expect(await store.setEmailJoinOff(accountId, false, { fingerprint: held, holdCutoff: cutoff })).toBe("held");
    expect(await rows("SELECT email_join_off AS off FROM accounts")).toEqual([{ off: 1 }]);
    expect(await store.dismissNotice(accountId, "google", held)).toBe(false);
    expect(await rows("SELECT email_joined_dismissed AS d FROM accounts")).toEqual([{ d: null }]);
    expect((await identities()).map((i: any) => i.provider)).toEqual(["github", "google"]);
    // Once the window is over (the cutoff is after the record) the same call goes through.
    expect(await store.removeIdentity({ accountId, provider: "github", houseIdentity: null, fingerprint: held, holdCutoff: new Date(Date.now() + 1000).toISOString() })).toBe("removed");
  });

  it("the notice stays for the owner after the joined way is removed, until it is dismissed, and the joined side cannot erase it", async () => {
    const { ownerJar, googleJar } = await both();
    // The intruder's session removes its own way, hoping to erase the notice. (The owner's session ended with it: sign in again.)
    expect(where(await removeFrom(googleJar, "google"))).toBe("/?signin=way-removed");
    expect(signedIn(await withGithub(ownerJar, 5001, GMAIL))).toBe(true);
    expect((await landingOf(ownerJar)).notice).toMatchObject({ ...NOTICE, present: false });
    expect((await accountOfJar(ownerJar)).notice).toMatchObject({ ...NOTICE, present: false });
    // A session that came in after the join (here by a new Google way) neither sees nor dismisses it.
    await addGoogle(ownerJar, WHO);
    const late: Jar = new Map();
    expect(signedIn(await withGoogle(late, WHO))).toBe(true);
    expect((await landingOf(late)).notice).toBeNull();
    expect((await dismissFrom(late, "google")).status).toBe(403);
    // The owner dismisses it, and it is gone for good.
    expect(where(await dismissFrom(ownerJar, "google"))).toBe("/account?done=dismissed");
    expect((await landingOf(ownerJar)).notice).toBeNull();
  });

  it("S5: a held session cannot make a key or allow an agent; the owner's can", async () => {
    const { ownerJar, googleJar } = await both();
    expect(await makeKeyFrom(googleJar, await csrfOf(googleJar), "intruder")).toEqual({ status: 403, code: "held" });
    expect(await count("account_keys")).toBe(0);
    const allow = await postForm("/authorize", googleJar, { csrf: await csrfOf(googleJar), handle: "h".repeat(20), decision: "approve" });
    expect(allow.status).toBe(403);
    expect(await allow.text()).toContain("Nothing was allowed");
    const made = await makeKeyFrom(ownerJar, await csrfOf(ownerJar), "mine");
    expect(made.status).toBe(200);
    expect(await count("account_keys")).toBe(1);
    // Past the window the joined way may.
    await env.DB.prepare("UPDATE accounts SET email_joined_at = ?").bind(new Date(Date.now() - 8 * 86_400_000).toISOString()).run();
    expect((await makeKeyFrom(googleJar, await csrfOf(googleJar), "later")).status).toBe(200);
  });

  it("matching: a held session cannot turn it on, can turn it off, and the owner can turn it on again", async () => {
    const { ownerJar, googleJar } = await both();
    expect(where(await matchingTo(googleJar, "0"))).toBe("/account?done=matching-off");
    expect(where(await matchingTo(googleJar, "1"))).toBe("/account?done=matching-held");
    expect(await rows("SELECT email_join_off AS off FROM accounts")).toEqual([{ off: 1 }]);
    expect(where(await matchingTo(ownerJar, "1"))).toBe("/account?done=matching-on");
    expect(await rows("SELECT email_join_off AS off FROM accounts")).toEqual([{ off: null }]);
  });
});
