// The Account page: add a way to sign in, remove one, absorb an empty account, the notice and the switch (T-0091,
// R-0012 §4, A2, A5, A6). GitHub and Google are stand-ins that answer the real addresses. One group of tests per line of
// the task's threat model: each tries the attack and shows it refused. A person's account and session are made with
// the core's own sign-in; the add flow itself is driven over HTTP, the way a browser does it.
import { listMyWays, readSession, removeWay, signIn as coreSignIn, type AgentGrants } from "@spectral/core";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../src/index";
import { resetFlags } from "../src/flags";
import { resetGoogleKeys } from "../src/google";
import { icon } from "../src/icons";
import { agentGrants, authorizationServer } from "../src/oauth";
import { artifactStore } from "../src/store";
import { env, httpPublish, META, migrate } from "./helpers";

const APP = "https://app.speck.page";
const CLIENT_ID = "1234567890-test.apps.googleusercontent.com";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const KEYS_URL = "https://www.googleapis.com/oauth2/v3/certs";
const REDIRECT = "http://127.0.0.1:8123/callback";
const HOUSE = "1753824";
const SECURITY = "default-src 'none'; style-src 'self'; img-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'";

beforeAll(migrate);

// --- Google's keys and tokens (as in google-sign-in.test.ts) -----------------------------------------------------
const enc = (value: unknown) => btoa(typeof value === "string" ? value : JSON.stringify(value)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
let pair: { privateKey: CryptoKey; jwk: JsonWebKey & { kid: string } };
beforeAll(async () => {
  const { privateKey, publicKey } = (await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"])) as CryptoKeyPair;
  pair = { privateKey, jwk: { ...((await crypto.subtle.exportKey("jwk", publicKey)) as JsonWebKey), kid: "k1", alg: "RS256", use: "sig" } };
});
async function jwt(claims: Record<string, unknown>) {
  const signed = `${enc({ alg: "RS256", kid: "k1", typ: "JWT" })}.${enc(claims)}`;
  const signature = new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", pair.privateKey, new TextEncoder().encode(signed)));
  return `${signed}.${btoa(String.fromCharCode(...signature)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "")}`;
}

// --- the stand-ins -----------------------------------------------------------------------------------------------
let flags: Set<string>;
let googleCodes: Map<string, Record<string, unknown>>;
let githubCodes: Map<string, { id: number; login: string; email?: string }>;
let tokenRequests: string[];
const NOW = () => Math.floor(Date.now() / 1000);

const wipe = () =>
  env.DB.batch([
    env.DB.prepare("DELETE FROM sessions"),
    env.DB.prepare("DELETE FROM identities"),
    env.DB.prepare("DELETE FROM account_keys"),
    env.DB.prepare("DELETE FROM takedowns"),
    env.DB.prepare("DELETE FROM links"),
    env.DB.prepare("DELETE FROM versions"),
    env.DB.prepare("DELETE FROM artifacts"),
    env.DB.prepare("DELETE FROM accounts"),
  ]);
beforeEach(async () => {
  resetFlags();
  resetGoogleKeys();
  flags = new Set(["sign-in-google"]);
  googleCodes = new Map();
  githubCodes = new Map();
  tokenRequests = [];
  env.GOOGLE_CLIENT_ID = CLIENT_ID;
  env.GOOGLE_CLIENT_SECRET = "test-google-secret";
  await wipe();
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    if (url.startsWith("https://us.i.posthog.com/flags")) {
      const body = JSON.parse(init!.body as string);
      return Response.json({ flags: Object.fromEntries(body.flag_keys_to_evaluate.map((k: string) => [k, { enabled: flags.has(k) }])), errorsWhileComputingFlags: false });
    }
    if (url === TOKEN_URL) {
      const code = (init?.body as URLSearchParams).get("code") ?? "";
      tokenRequests.push(code);
      const claims = googleCodes.get(code);
      if (!claims) return Response.json({ error: "invalid_grant" }, { status: 400 });
      return Response.json({ access_token: "ya29.not-used", token_type: "Bearer", id_token: await jwt(claims) });
    }
    if (url === KEYS_URL) return Response.json({ keys: [pair.jwk] }, { headers: { "cache-control": "public, max-age=0" } });
    if (url === "https://github.com/login/oauth/access_token") {
      const code = (init?.body as URLSearchParams).get("code") ?? "";
      tokenRequests.push(code);
      return githubCodes.has(code) ? Response.json({ access_token: `gho_${code}`, token_type: "bearer", scope: "" }) : Response.json({ error: "bad_verification_code" });
    }
    if (url === "https://api.github.com/user" || url === "https://api.github.com/user/emails") {
      const who = githubCodes.get(/^Bearer gho_(.+)$/.exec(new Headers(init?.headers).get("authorization") ?? "")?.[1] ?? "");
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
  env.HOUSE_GITHUB_ID = HOUSE;
});

// --- a tiny browser ----------------------------------------------------------------------------------------------
type Jar = Map<string, string>;
async function app(path: string, jar: Jar, init: RequestInit = {}, without: string[] = []): Promise<Response> {
  const request = new Request(APP + path, { redirect: "manual", ...init });
  const sent = [...jar].filter(([k]) => !without.includes(k));
  if (sent.length) request.headers.set("Cookie", sent.map(([k, v]) => `${k}=${v}`).join("; "));
  const response = await worker.fetch(request as never, env);
  expect(response.headers.get("content-security-policy"), path).toBe(SECURITY);
  expect(response.headers.get("cache-control"), path).toBe("no-store");
  for (const line of response.headers.getSetCookie()) {
    const [pair_] = line.split(";");
    const name = pair_!.slice(0, pair_!.indexOf("="));
    if (/Max-Age=0/.test(line)) jar.delete(name);
    else jar.set(name, pair_!.slice(pair_!.indexOf("=") + 1));
  }
  return response;
}
const form = (path: string, jar: Jar, fields: Record<string, string>, over: { origin?: string | null; type?: string } = {}) =>
  app(path, jar, {
    method: "POST",
    headers: { "Content-Type": over.type ?? "application/x-www-form-urlencoded", ...(over.origin === null ? {} : { Origin: over.origin ?? APP }) },
    body: new URLSearchParams(fields).toString(),
  });
const csrfOf = async (jar: Jar) => /name="csrf" value="([0-9a-f]{64})"/.exec(await (await app("/account", jar)).text())![1]!;
const post = async (path: string, jar: Jar, fields: Record<string, string> = {}, over: { origin?: string | null } = {}) =>
  form(path, jar, { csrf: await csrfOf(jar), ...fields }, over);

const ctx = () => ({ principal: null, store: artifactStore(env), now: new Date(), emailMatchKey: "test-email-match-key", emailJoin: flags.has("sign-in-email-join"), houseGithubId: env.HOUSE_GITHUB_ID });
interface Person { accountId: string; token: string; jar: Jar }
let counter = 0;
/** An account and a signed-in session, made by the core's own sign-in (the HTTP sign-in flows are covered elsewhere). */
async function person(provider: "github" | "google", subject: string, name = provider === "github" ? `gh-${subject}` : "Gia Google", email?: string): Promise<Person> {
  const signed = await coreSignIn({ provider, subject, name, ...(email === undefined ? {} : { email: { address: email, hosted: provider === "google" && email.endsWith("@gmail.com") } }) }, ctx());
  if (!signed.ok) throw new Error(`sign-in: ${signed.error.message}`);
  return { accountId: signed.value.accountId, token: signed.value.token, jar: new Map([["__Host-session", signed.value.token]]) };
}
const rows = async (sql: string, ...binds: unknown[]) => (await env.DB.prepare(sql).bind(...binds).all<any>()).results;
const identities = () => rows("SELECT provider, subject, account_id AS accountId, display_name AS name, added_how AS how, email_hash AS hash FROM identities ORDER BY provider, subject");
const identitiesOf = async (accountId: string) => (await identities()).filter((i: any) => i.accountId === accountId).map((i: any) => `${i.provider}:${i.subject}`);
const account = async (id: string) => (await rows("SELECT id, github_id AS githubId, github_login AS login, email_join_off AS off, absorbed_into AS absorbedInto FROM accounts WHERE id = ?", id))[0];
const sessionCount = async (accountId: string) => (await rows("SELECT COUNT(*) AS n FROM sessions WHERE account_id = ?", accountId))[0].n as number;
const addPage = (owner: string, id = `page-${++counter}`, taken = false) =>
  env.DB.batch([
    env.DB.prepare("INSERT INTO artifacts (id, title, current_version, created_at, created_by, owner) VALUES (?, 'A page', 1, 'x', 'agent', ?)").bind(id, owner),
    env.DB.prepare("INSERT INTO versions (artifact_id, version, r2_key, sha256, bytes, created_at, created_by) VALUES (?, 1, 'k', 's', 1, 'x', 'agent')").bind(id),
    env.DB.prepare("INSERT INTO links (link_hash, artifact_id, created_at, revoked_at) VALUES (?, ?, 'x', ?)").bind(`h-${id}`, id, taken ? "y" : null),
  ]);
const addKey = (owner: string, revoked = false) =>
  env.DB.prepare("INSERT INTO account_keys (id, fingerprint, account_id, name, created_at, revoked_at) VALUES (?, ?, ?, 'laptop', 'x', ?)").bind(`k-${++counter}`, `f-${counter}`, owner, revoked ? "y" : null).run();
const b64url = (bytes: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
async function allowAgent(accountId: string) {
  const api = authorizationServer(env).getOAuthApi(env);
  const clientId = (await api.createClient({ redirectUris: [REDIRECT], clientName: "Test client", tokenEndpointAuthMethod: "none" })).clientId;
  const challenge = b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("v".repeat(43))));
  const authorize = new URL(`${APP}/authorize`);
  for (const [k, v] of Object.entries({ response_type: "code", client_id: clientId, redirect_uri: REDIRECT, state: "s", code_challenge: challenge, code_challenge_method: "S256", resource: `${APP}/mcp` })) authorize.searchParams.set(k, v);
  const request = await api.parseAuthRequest(new Request(authorize));
  await api.completeAuthorization({ request, userId: accountId, metadata: { clientName: "Test client" }, scope: [], props: {}, revokeExistingGrants: false });
}

/** Presses "Add <provider>": the form post. Returns where the browser is sent, the state, the nonce, and the response. */
async function begin(person: Person, provider: "github" | "google") {
  const response = await post(`/account/add/${provider}`, person.jar);
  const text = await response.text();
  const to = /http-equiv="refresh" content="0;url=([^"]+)"/.exec(text)?.[1]?.replaceAll("&amp;", "&");
  if (!to) return { response, text, state: "", nonce: "" };
  const url = new URL(to);
  return { response, text, state: url.searchParams.get("state")!, nonce: url.searchParams.get("nonce") ?? "" };
}
/** What the provider vouches for, behind a code. */
function vouch(provider: "github" | "google", subject: string, over: { name?: string; email?: string; nonce?: string } = {}) {
  const code = provider === "github" ? `hcode-${++counter}` : `4/0AeanS0${++counter}-aBcDeFgHiJkLmNoPqRs_tUvWxYz`;
  if (provider === "github") githubCodes.set(code, { id: Number(subject), login: over.name ?? `gh-${subject}`, ...(over.email === undefined ? {} : { email: over.email }) });
  else
    googleCodes.set(code, {
      iss: "https://accounts.google.com", aud: CLIENT_ID, sub: subject, exp: NOW() + 3600, iat: NOW(), nonce: over.nonce, name: over.name ?? "Gia Google",
      ...(over.email === undefined ? {} : { email: over.email, email_verified: true }),
    });
  return code;
}
const callbackPath = (provider: string, code: string, state: string, hop = false) => `/auth/${provider}/callback?code=${encodeURIComponent(code)}&state=${state}${hop ? "&_hop=1" : ""}`;
/**
 * The provider's redirect back, as a browser does it: first a cross-site request, which carries no `Strict` session cookie,
 * answers the one-hop page; then the page's own refresh, which carries it. Returns the second answer.
 */
async function arrive(person: Person, provider: "github" | "google", code: string, state: string) {
  const before = new Map(person.jar);
  const spent = tokenRequests.length;
  const first = await app(callbackPath(provider, code, state), person.jar, {}, ["__Host-session"]);
  // The hop page does not clear the state or the binding, does not set a cookie and does not spend the code.
  expect(first.status).toBe(200);
  expect(first.headers.getSetCookie()).toEqual([]);
  expect(tokenRequests.length).toBe(spent);
  expect(person.jar).toEqual(before);
  expect(await first.text()).toContain("_hop=1");
  return app(callbackPath(provider, code, state, true), person.jar);
}
/** The whole of adding a way, through the stand-in provider. */
async function addWay(p: Person, provider: "github" | "google", subject: string, over: { name?: string; email?: string } = {}) {
  const started = await begin(p, provider);
  const code = vouch(provider, subject, { ...over, nonce: started.nonce });
  return arrive(p, provider, code, started.state);
}
const where = (r: Response) => r.headers.get("location");
/** The question page of R-0012 Amendment 2, if this response is one: the form token on it. */
const questionOf = async (r: Response) => {
  const text = await r.clone().text();
  return r.status === 200 && text.includes('action="/auth/join"') ? { csrf: /name="csrf" value="([0-9a-f]{64})"/.exec(text)![1]!, text } : null;
};
/** Presses a button of the question page. `over` changes what the form carries. */
const answerWith = (jar: Jar, csrf: string, answer: string, over: { origin?: string | null } = {}) =>
  app("/auth/join", jar, {
    method: "POST",
    headers: { ...(over.origin === null ? {} : { Origin: over.origin ?? APP }), "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ csrf, answer }).toString(),
  });
/** Signs in with Google through the callback, as a browser does; presses `answer` if the page asks. Returns the last answer and the first. */
async function googleHttp(jar: Jar, subject: string, email: string | undefined, answer?: "yes" | "no") {
  const start = await app("/auth/google", jar);
  const to = new URL(start.headers.get("location")!);
  const code = vouch("google", subject, { nonce: to.searchParams.get("nonce")!, ...(email === undefined ? {} : { email }) });
  const first = await app(callbackPath("google", code, to.searchParams.get("state")!), jar);
  const q = await questionOf(first);
  return { first, question: q, last: q !== null && answer !== undefined ? await answerWith(jar, q.csrf, answer) : first };
}
const accountOfProvider = async (provider: string, subject: string, _after?: unknown) => (await identities()).find((i: any) => i.provider === provider && i.subject === subject)?.accountId;
const notAdded = async () => (await identities()).length;
const OTHER_ACCOUNT = "That Google account already signs in to a different account here.";

describe("adding a way (R-0012 §4 steps 2 to 5)", () => {
  it("sets the state cookie and a second short __Host- cookie, sends the person to the provider, and adds nothing yet", async () => {
    const a = await person("github", "201");
    const started = await begin(a, "google");
    expect(started.response.status).toBe(200);
    expect(started.state).toMatch(/^[0-9a-f]{64}$/);
    const lines = started.response.headers.getSetCookie();
    expect(lines).toContain(`__Host-oauth-state=${started.state}; Max-Age=600; Path=/; Secure; HttpOnly; SameSite=Lax`);
    const link = lines.find((l) => l.startsWith("__Host-link-bind="))!;
    expect(link).toMatch(/^__Host-link-bind=[0-9a-f]{64}; Max-Age=600; Path=\/; Secure; HttpOnly; SameSite=Lax$/);
    // The binding is not the state, and not the session's secret.
    expect(link).not.toContain(started.state);
    expect(link).not.toContain(a.token);
    expect(await identitiesOf(a.accountId)).toEqual(["github:201"]);
  });

  it("adds the identity to the account of the session, as 'added by you', and the name of the account stays the first way's", async () => {
    const a = await person("github", "202", "octo-cat");
    const done = await addWay(a, "google", "g-202", { name: "Gia Google" });
    expect(done.status).toBe(303);
    expect(where(done)).toBe("/account?done=added&p=google");
    expect(await identities()).toMatchObject([
      { provider: "github", subject: "202", accountId: a.accountId, how: "first" },
      { provider: "google", subject: "g-202", accountId: a.accountId, how: "link", name: "Gia Google" },
    ]);
    // Both cookies are spent.
    expect([...a.jar.keys()]).toEqual(["__Host-session"]);
    const page = await (await app("/account?done=added&p=google", a.jar)).text();
    expect(page).toContain("Google was added");
    expect(page).toContain("octo-cat");
    expect(await (await app("/pages", a.jar)).text()).toContain("Signed in as <strong>octo-cat</strong>");
  });

  it("end to end: add Google to a GitHub account that has a page and a key, sign out, sign in with Google: the same pages and keys", async () => {
    const a = await person("github", "203", "octo-cat");
    const made = await (await post("/keys", a.jar, { name: "laptop" })).text();
    const key = /<pre>([^<]+)<\/pre>/.exec(made)![1]!;
    const published = await httpPublish({ title: "Mine", html: `<!doctype html>${META}<p>mine</p>` }, key);
    expect(published.status).toBe(201);
    expect(where(await addWay(a, "google", "g-203"))).toBe("/account?done=added&p=google");
    expect(where(await post("/auth/sign-out", a.jar))).toBe("/");
    // Sign in with Google through the stand-in's whole flow.
    const jar: Jar = new Map();
    const start = await app("/auth/google", jar);
    const to = new URL(start.headers.get("location")!);
    const code = vouch("google", "g-203", { nonce: to.searchParams.get("nonce")! });
    const signedIn = await app(callbackPath("google", code, to.searchParams.get("state")!), jar);
    expect(signedIn.status).toBe(200);
    expect(await (await app("/pages", jar)).text()).toContain("Mine");
    expect(await (await app("/keys", jar)).text()).toContain("laptop");
    expect((await readSession({ token: jar.get("__Host-session") }, ctx()) as any).value.accountId).toBe(a.accountId);
  });

  it("lists the ways on Account with the name each had, when added and how, and no address or hash anywhere", async () => {
    const a = await person("github", "204", "octo-cat", "someone@gmail.com");
    await addWay(a, "google", "g-204", { name: "Gia <b>Google</b>", email: "someone@gmail.com" });
    const page = await (await app("/account", a.jar)).text();
    expect(page).toContain("Called <strong>octo-cat</strong>");
    expect(page).toContain("Called <strong>Gia &lt;b&gt;Google&lt;/b&gt;</strong>");
    expect(page).toContain("made this account");
    expect(page).toContain("added by you");
    expect(page).toMatch(/Added \d{1,2} [A-Z][a-z]+ 20\d\d/);
    expect(page).not.toMatch(/<script|style=|someone@gmail/i);
    for (const row of await identities()) if (row.hash) expect(page).not.toContain(row.hash);
    // Remove on both, add for neither (both providers are on the account).
    expect(page.match(/action="\/account\/remove"/g)).toHaveLength(2);
    expect(page).toContain(icon("unlink"));
    expect(page).not.toContain("/account/add/");
  });

  it("offers Add for each set-up provider not yet on the account, Google only while its flag is on, and needs a session", async () => {
    const a = await person("github", "205");
    expect(await (await app("/account", a.jar)).text()).toContain('action="/account/add/google"');
    flags = new Set();
    resetFlags();
    const page = await (await app("/account", a.jar)).text();
    expect(page).not.toContain("/account/add/google");
    expect(page).not.toContain("/account/add/github");
    const out = await app("/account", new Map());
    expect([out.status, where(out)]).toEqual([303, "/"]);
  });

  it("adds a GitHub identity to a Google-first account and gives the account that GitHub number", async () => {
    const g = await person("google", "g-206");
    expect(where(await addWay(g, "github", "206"))).toBe("/account?done=added&p=github");
    expect(await account(g.accountId)).toMatchObject({ githubId: 206, login: "gh-206" });
    expect(await identitiesOf(g.accountId)).toEqual(["github:206", "google:g-206"]);
  });

  it("refuses a second identity of a provider the account already has, and says so", async () => {
    const a = await person("github", "207");
    await addWay(a, "google", "g-207a");
    expect(where(await addWay(a, "google", "g-207b"))).toBe("/account?done=has&p=google");
    expect(await identitiesOf(a.accountId)).toEqual(["github:207", "google:g-207a"]);
    // The same identity again: nothing to add.
    expect(where(await addWay(a, "google", "g-207a"))).toBe("/account?done=already&p=google");
    // The core says the same without the page.
    const text = await (await app("/account?done=has&p=google", a.jar)).text();
    expect(text).toContain("already has a Google way to sign in");
  });

  it("sees an account the code before identities made (a GitHub number and no identity row) as the owner of that identity", async () => {
    const g = await person("google", "g-208");
    await env.DB.prepare("INSERT INTO accounts (id, created_at, github_id, github_login) VALUES ('legacy-1', 'x', 208, 'old-208')").run();
    // The legacy account is empty: absorbed, and its identity is made on the way.
    expect(where(await addWay(g, "github", "208", { name: "old-208" }))).toBe("/account?done=absorbed&p=github");
    expect(await identitiesOf(g.accountId)).toEqual(["github:208", "google:g-208"]);
    expect(await account(g.accountId)).toMatchObject({ githubId: 208 });
    expect(await account("legacy-1")).toMatchObject({ githubId: null, absorbedInto: g.accountId });
    // With a page it is refused, and nothing moves.
    const h = await person("google", "g-209");
    await env.DB.batch([env.DB.prepare("INSERT INTO accounts (id, created_at, github_id, github_login) VALUES ('legacy-2', 'x', 209, 'old-209')")]);
    await addPage("legacy-2");
    await addPage(h.accountId);
    const refused = await addWay(h, "github", "209", { name: "old-209" });
    expect(where(refused)).toBe("/account?done=refused&p=github");
    expect(await identitiesOf(h.accountId)).toEqual(["google:g-209"]);
    expect(await account("legacy-2")).toMatchObject({ githubId: 209, absorbedInto: null });
  });
});

describe("an empty account is absorbed (A6): the founder's case", () => {
  it("moves the empty account's Google identity into the GitHub account, ends the empty account's sessions, keeps its row, and signing in with Google then opens the GitHub account", async () => {
    const gh = await person("github", "301", "octo-cat");
    await addPage(gh.accountId);
    await addKey(gh.accountId);
    const empty = await person("google", "g-301");
    const second = await person("google", "g-301"); // a second session of the empty account
    expect(second.accountId).toBe(empty.accountId);
    expect(await sessionCount(empty.accountId)).toBe(2);
    const done = await addWay(gh, "google", "g-301");
    expect(where(done)).toBe("/account?done=absorbed&p=google");
    // The identity moved, as "added by you"; the GitHub account keeps its own name; nothing else changed hands.
    expect(await identitiesOf(gh.accountId)).toEqual(["github:301", "google:g-301"]);
    expect(await identitiesOf(empty.accountId)).toEqual([]);
    expect((await identities()).find((i: any) => i.provider === "google")).toMatchObject({ how: "link" });
    expect(await account(empty.accountId)).toMatchObject({ id: empty.accountId, absorbedInto: gh.accountId });
    expect(await sessionCount(empty.accountId)).toBe(0);
    // The empty account's browsers are signed out; the GitHub session goes on.
    expect(where(await app("/pages", empty.jar))).toBe("/");
    expect((await app("/pages", gh.jar)).status).toBe(200);
    // Signing in with Google now opens the GitHub account.
    const signed = await coreSignIn({ provider: "google", subject: "g-301", name: "Gia Google" }, ctx());
    expect(signed.ok && signed.value.accountId).toBe(gh.accountId);
    expect(await sessionCount(gh.accountId)).toBe(2);
  });

  it("continues in the surviving account when the person's own account is the empty one, with a new session, and its GitHub number moves", async () => {
    const owner = await person("google", "g-302");
    await addPage(owner.accountId);
    const empty = await person("github", "302", "octo-cat");
    expect(await account(empty.accountId)).toMatchObject({ githubId: 302 });
    const done = await addWay(empty, "google", "g-302");
    expect(where(done)).toBe("/account?done=absorbed&p=google");
    // A new session cookie for the survivor replaces the old one.
    const cookie = done.headers.getSetCookie().find((c) => c.startsWith("__Host-session="))!;
    expect(cookie).toContain("SameSite=Strict");
    expect(empty.jar.get("__Host-session")).not.toBe(empty.token);
    expect(await sessionCount(empty.accountId)).toBe(0);
    expect(await identitiesOf(owner.accountId)).toEqual(["github:302", "google:g-302"]);
    expect(await account(owner.accountId)).toMatchObject({ githubId: 302, login: "octo-cat" });
    expect(await account(empty.accountId)).toMatchObject({ githubId: null, absorbedInto: owner.accountId });
    const page = await (await app("/pages", empty.jar)).text();
    expect(page).toContain("A page");
    // The old session no longer works anywhere.
    expect(where(await app("/pages", new Map([["__Host-session", empty.token]])))).toBe("/");
    // Signing in with GitHub now opens the survivor.
    const signed = await coreSignIn({ provider: "github", subject: "302", name: "octo-cat" }, ctx());
    expect(signed.ok && signed.value.accountId).toBe(owner.accountId);
  });

  it("refuses it, with the stated words and nothing moved, when both accounts hold something: a page, a key or an agent on each side", async () => {
    const holds: Array<[string, (id: string) => Promise<unknown>]> = [
      ["a page", (id) => addPage(id)],
      ["a page that is taken down", (id) => addPage(id, undefined, true)],
      ["a key", (id) => addKey(id)],
      ["a key that was revoked", (id) => addKey(id, true)],
      ["an allowed agent", (id) => allowAgent(id)],
    ];
    let n = 0;
    for (const [mineName, mine] of holds) {
      for (const [theirName, theirs] of holds) {
        const gh = await person("github", `${310 + ++n}`);
        const other = await person("google", `g-${310 + n}`);
        await mine(gh.accountId);
        await theirs(other.accountId);
        const before = JSON.stringify(await identities());
        const done = await addWay(gh, "google", `g-${310 + n}`);
        expect(where(done), `${mineName} / ${theirName}`).toBe("/account?done=refused&p=google");
        expect(JSON.stringify(await identities()), `${mineName} / ${theirName}`).toBe(before);
        expect(await sessionCount(other.accountId)).toBe(1);
        expect((await app("/pages", other.jar)).status).toBe(200);
        expect(await (await app("/account?done=refused&p=google", gh.jar)).text()).toContain(OTHER_ACCOUNT);
      }
    }
  });

  it("counts an allowed agent as something held: the empty-looking account with an agent is not absorbed", async () => {
    const gh = await person("github", "330");
    await addPage(gh.accountId);
    const other = await person("google", "g-330");
    await allowAgent(other.accountId);
    expect(where(await addWay(gh, "google", "g-330"))).toBe("/account?done=refused&p=google");
    expect(await identitiesOf(other.accountId)).toEqual(["google:g-330"]);
    expect((await account(other.accountId)).absorbedInto).toBeNull();
  });

  it("does not absorb when it cannot tell whether an agent is held: it says so and moves nothing", async () => {
    const gh = await person("github", "331");
    await addPage(gh.accountId);
    const other = await person("google", "g-331");
    const started = await begin(gh, "google");
    const code = vouch("google", "g-331", { nonce: started.nonce });
    const broken = { ...env, OAUTH_KV: new Proxy(env.OAUTH_KV!, { get: () => () => { throw new Error("KV is not answering"); } }) } as typeof env;
    const request = new Request(APP + callbackPath("google", code, started.state, true), { redirect: "manual", headers: { Cookie: [...gh.jar].map(([k, v]) => `${k}=${v}`).join("; ") } });
    expect(where(await worker.fetch(request as never, broken))).toBe("/account?done=add-unavailable");
    expect(await identitiesOf(other.accountId)).toEqual(["google:g-331"]);
    expect(await identitiesOf(gh.accountId)).toEqual(["github:331"]);
    expect(await sessionCount(other.accountId)).toBe(1);
  });

  it("never absorbs a suspended account, and is not absorbed into one", async () => {
    const gh = await person("github", "340");
    await addPage(gh.accountId);
    const empty = await person("google", "g-340");
    await env.DB.prepare("UPDATE accounts SET suspended_at = 'now' WHERE id = ?").bind(empty.accountId).run();
    expect(where(await addWay(gh, "google", "g-340"))).toBe("/account?done=refused&p=google");
    expect(await identitiesOf(empty.accountId)).toEqual(["google:g-340"]);
    // The other way: the person's own account is empty and the owner of the identity is suspended.
    const mine = await person("github", "341");
    const theirs = await person("google", "g-341");
    await addPage(theirs.accountId);
    await env.DB.prepare("UPDATE accounts SET suspended_at = 'now' WHERE id = ?").bind(theirs.accountId).run();
    expect(where(await addWay(mine, "github", "341"))).toBe("/account?done=already&p=github");
    expect(where(await addWay(mine, "google", "g-341"))).toBe("/account?done=refused&p=google");
    expect(await identitiesOf(mine.accountId)).toEqual(["github:341"]);
    // A suspended person has no session: nothing can be added from it at all.
    const suspended = await person("github", "342");
    const started = await begin(suspended, "google");
    await env.DB.prepare("UPDATE accounts SET suspended_at = 'now' WHERE id = ?").bind(suspended.accountId).run();
    await env.DB.prepare("DELETE FROM sessions WHERE account_id = ?").bind(suspended.accountId).run();
    const done = await app(callbackPath("google", vouch("google", "g-342", { nonce: started.nonce }), started.state, true), suspended.jar);
    expect(where(done)).toBe("/?signin=failed");
    expect(await identitiesOf(suspended.accountId)).toEqual(["github:342"]);
  });

  it("never absorbs the house account, in either direction, though it holds no page of its own", async () => {
    const houseGh = await person("github", HOUSE, "founder");
    expect(await sessionCount(houseGh.accountId)).toBe(1);
    // A person with a page proves the house's GitHub: the house account is empty, but it is the house.
    const other = await person("google", "g-350");
    await addPage(other.accountId);
    expect(where(await addWay(other, "github", HOUSE, { name: "founder" }))).toBe("/account?done=refused&p=github");
    expect(await identitiesOf(houseGh.accountId)).toEqual([`github:${HOUSE}`]);
    expect((await account(houseGh.accountId)).absorbedInto).toBeNull();
    // The house account's own session adds an identity of an empty account: that one is absorbed, the house survives.
    const empty = await person("google", "g-351");
    expect(where(await addWay(houseGh, "google", "g-351"))).toBe("/account?done=absorbed&p=google");
    expect(await identitiesOf(houseGh.accountId)).toEqual([`github:${HOUSE}`, "google:g-351"]);
    // The house account's session adds an identity of a non-empty account: refused, and the house account is not absorbed
    // into it even though it is empty.
    const full = await person("google", "g-352");
    await addPage(full.accountId);
    expect(where(await addWay(houseGh, "google", "g-352"))).toBe("/account?done=refused&p=google");
    expect(empty.accountId).not.toBe(full.accountId);
    const houseOnly = await person("github", "353");
    expect(houseOnly.accountId).not.toBe(houseGh.accountId);
  });

  it("never absorbs the house account when the person's own account is the empty house account and the other holds something", async () => {
    env.HOUSE_GITHUB_ID = "354";
    const house = await person("github", "354", "founder");
    const full = await person("google", "g-354");
    await addPage(full.accountId);
    expect(where(await addWay(house, "google", "g-354"))).toBe("/account?done=refused&p=google");
    expect(await identitiesOf(house.accountId)).toEqual(["github:354"]);
    expect(await identitiesOf(full.accountId)).toEqual(["google:g-354"]);
    expect((await account(house.accountId)).absorbedInto).toBeNull();
  });

  it("keeps one identity for each provider: an empty account with a second GitHub is not absorbed into an account that has one", async () => {
    const mine = await person("github", "360");
    await addWay(mine, "google", "g-360a");
    const empty = await person("google", "g-360b");
    await addWay(empty, "github", "361"); // the empty account has GitHub 361 as well as Google g-360b
    expect(await identitiesOf(empty.accountId)).toEqual(["github:361", "google:g-360b"]);
    // Mine would take a second Google (its own, and g-360b) and a second GitHub: refused.
    const done = await addWay(mine, "github", "361");
    expect(where(done)).toBe("/account?done=refused&p=github");
    expect(await identitiesOf(mine.accountId)).toEqual(["github:360", "google:g-360a"]);
    expect(await identitiesOf(empty.accountId)).toEqual(["github:361", "google:g-360b"]);
  });
});

describe("the store checks again when it writes (the core's decision is not trusted)", () => {
  const house = { provider: "github", subject: HOUSE };
  async function pair() {
    const survivor = await person("github", "401");
    const absorbed = await person("google", "g-401");
    return { survivor, absorbed };
  }
  // The session that began the add must exist when the store writes (T-0094, B2): the account's own.
  const change = async (accountId: string, absorb: { survivor: string; absorbed: string } | null, over: Record<string, unknown> = {}) => ({
    accountId, provider: "google", subject: "g-401", name: "Gia", emailHash: null, emailHosted: false, houseIdentity: house, absorb, session: null, at: new Date().toISOString(),
    sessionFingerprint: (await env.DB.prepare("SELECT fingerprint FROM sessions WHERE account_id = ? LIMIT 1").bind(accountId).first<{ fingerprint: string }>())?.fingerprint ?? "no-session", ...over,
  });
  const store = () => artifactStore(env);
  const unchanged = async (ids: string[]) => {
    for (const id of ids) expect((await account(id)).absorbedInto).toBeNull();
    expect(await identitiesOf(ids[1]!)).toEqual(["google:g-401"]);
  };

  it("absorbs an empty account when every condition holds", async () => {
    const { survivor, absorbed } = await pair();
    expect(await store().addIdentity(await change(survivor.accountId, { survivor: survivor.accountId, absorbed: absorbed.accountId }))).toBe("absorbed");
  });

  it("refuses to absorb an account that has a page in any state, a key (revoked too), or that is suspended or the house account", async () => {
    const holds: Array<[string, (id: string) => Promise<unknown>]> = [
      ["a page", (id) => addPage(id)],
      ["a page taken down", (id) => addPage(id, undefined, true)],
      ["a key", (id) => addKey(id)],
      ["a revoked key", (id) => addKey(id, true)],
    ];
    for (const [why, hold] of holds) {
      const { survivor, absorbed } = await pair();
      // Written after the core would have decided: the account holds something now.
      await hold(absorbed.accountId);
      expect(await store().addIdentity(await change(survivor.accountId, { survivor: survivor.accountId, absorbed: absorbed.accountId })), why).toBe("refused");
      await unchanged([survivor.accountId, absorbed.accountId]);
      await wipe();
    }
    const { survivor, absorbed } = await pair();
    await env.DB.prepare("UPDATE accounts SET suspended_at = 'x' WHERE id = ?").bind(absorbed.accountId).run();
    expect(await store().addIdentity(await change(survivor.accountId, { survivor: survivor.accountId, absorbed: absorbed.accountId }))).toBe("refused");
    await unchanged([survivor.accountId, absorbed.accountId]);
    await env.DB.prepare("UPDATE accounts SET suspended_at = NULL WHERE id = ?").bind(absorbed.accountId).run();
    await env.DB.prepare("UPDATE accounts SET suspended_at = 'x' WHERE id = ?").bind(survivor.accountId).run();
    expect(await store().addIdentity(await change(survivor.accountId, { survivor: survivor.accountId, absorbed: absorbed.accountId }))).toBe("refused");
    await unchanged([survivor.accountId, absorbed.accountId]);
  });

  it("refuses to absorb the house account, whatever the core asked", async () => {
    const survivor = await person("google", "g-401");
    const houseAccount = await person("github", HOUSE);
    const ask = await change(survivor.accountId, { survivor: survivor.accountId, absorbed: houseAccount.accountId }, { provider: "github", subject: HOUSE });
    expect(await store().addIdentity(ask)).toBe("refused");
    expect(await identitiesOf(houseAccount.accountId)).toEqual([`github:${HOUSE}`]);
    expect((await account(houseAccount.accountId)).absorbedInto).toBeNull();
  });

  it("refuses a plan that does not name the caller's account, names one account twice, or points at an identity the other account does not hold", async () => {
    const { survivor, absorbed } = await pair();
    const third = await person("github", "402");
    expect(await store().addIdentity(await change(third.accountId, { survivor: survivor.accountId, absorbed: absorbed.accountId }))).toBe("refused");
    expect(await store().addIdentity(await change(survivor.accountId, { survivor: survivor.accountId, absorbed: survivor.accountId }))).toBe("refused");
    // The identity named is the third account's, not the absorbed one's.
    expect(await store().addIdentity(await change(survivor.accountId, { survivor: survivor.accountId, absorbed: absorbed.accountId }, { subject: "g-none" }))).toBe("refused");
    await unchanged([survivor.accountId, absorbed.accountId]);
  });

  it("refuses a second identity of a provider, and a new identity for a suspended account", async () => {
    const a = await person("github", "403");
    await addWay(a, "google", "g-403");
    expect(await store().addIdentity(await change(a.accountId, null, { subject: "g-403b" }))).toBe("refused");
    const s = await person("github", "404");
    await env.DB.prepare("UPDATE accounts SET suspended_at = 'x' WHERE id = ?").bind(s.accountId).run();
    expect(await store().addIdentity(await change(s.accountId, null, { subject: "g-404" }))).toBe("refused");
    expect(await identitiesOf(s.accountId)).toEqual(["github:404"]);
  });

  it("does not place an identity somebody holds: a plain add of an existing (provider, subject) is refused", async () => {
    const { survivor, absorbed } = await pair();
    expect(await store().addIdentity(await change(survivor.accountId, null))).toBe("refused");
    await unchanged([survivor.accountId, absorbed.accountId]);
  });
});

describe("what adds nothing (the linking attack)", () => {
  it("refuses a callback without the binding cookie: it is a plain sign-in, which adds no identity to the account the browser is signed in to", async () => {
    const a = await person("github", "501");
    // The attacker's own account and code; the victim's browser is sent to the callback with the attacker's state? It has none.
    const jar = a.jar;
    const code = vouch("google", "g-attacker", { nonce: "n".repeat(64) });
    const r = await app(callbackPath("google", code, "a".repeat(64), true), jar);
    expect(where(r)).toBe("/?signin=failed");
    expect(await identitiesOf(a.accountId)).toEqual(["github:501"]);
    expect(tokenRequests).toEqual([]);
    // With a valid plain sign-in of its own (state cookie, no binding): it signs in as the Google identity and that
    // makes an account of its own. The GitHub account gets no identity.
    const start = await app("/auth/google", jar);
    const to = new URL(start.headers.get("location")!);
    const ok = vouch("google", "g-attacker", { nonce: to.searchParams.get("nonce")! });
    const signed = await app(callbackPath("google", ok, to.searchParams.get("state")!), jar);
    expect(signed.status).toBe(200);
    expect(await identitiesOf(a.accountId)).toEqual(["github:501"]);
    expect((await identities()).find((i: any) => i.subject === "g-attacker")!.accountId).not.toBe(a.accountId);
  });

  it("refuses a callback with another session's binding: nothing is added, the provider's code is not spent, and the attempt's cookies are cleared", async () => {
    const a = await person("github", "502");
    const b = await person("github", "503");
    const startedA = await begin(a, "google");
    const startedB = await begin(b, "google");
    // The attacker could only offer the victim a binding made for another session.
    a.jar.set("__Host-link-bind", b.jar.get("__Host-link-bind")!);
    a.jar.set("__Host-oauth-state", startedB.state);
    const code = vouch("google", "g-attacker-2", { nonce: startedB.nonce });
    const r = await app(callbackPath("google", code, startedB.state, true), a.jar);
    expect(where(r)).toBe("/account?done=add-failed");
    expect(tokenRequests).toEqual([]);
    expect(a.jar.has("__Host-link-bind") || a.jar.has("__Host-oauth-state")).toBe(false);
    expect(await identitiesOf(a.accountId)).toEqual(["github:502"]);
    expect(await identitiesOf(b.accountId)).toEqual(["github:503"]);
    expect(startedA.state).not.toBe(startedB.state);
  });

  it("refuses a binding made for another state or another provider, or one that is not a hash at all", async () => {
    const a = await person("github", "504");
    const first = await begin(a, "google");
    const bindingForFirst = a.jar.get("__Host-link-bind")!;
    const second = await begin(a, "google");
    for (const [why, binding, state, provider] of [
      ["an earlier state's binding", bindingForFirst, second.state, "google"],
      ["a made-up binding", "0".repeat(64), second.state, "google"],
      ["an empty binding", "", second.state, "google"],
      ["a binding that is not hex", "z".repeat(64), second.state, "google"],
    ] as const) {
      a.jar.set("__Host-link-bind", binding);
      a.jar.set("__Host-oauth-state", state);
      const code = vouch(provider, "g-504", { nonce: second.nonce });
      expect(where(await app(callbackPath(provider, code, state, true), a.jar)), why).toBe("/account?done=add-failed");
      expect(await identitiesOf(a.accountId), why).toEqual(["github:504"]);
    }
    expect(first.state).not.toBe(second.state);
    expect(tokenRequests).toEqual([]);
  });

  it("refuses the binding of a Google attempt at GitHub's callback", async () => {
    const a = await person("github", "505");
    const g = await person("google", "g-505");
    const started = await begin(a, "google");
    const code = vouch("github", "9505");
    const r = await app(callbackPath("github", code, started.state, true), a.jar);
    expect(where(r)).toBe("/account?done=add-failed");
    expect(tokenRequests).toEqual([]);
    expect(await identitiesOf(g.accountId)).toEqual(["google:g-505"]);
    expect(await identitiesOf(a.accountId)).toEqual(["github:505"]);
  });

  it("refuses a stale or replayed state: the callback spends the attempt, so the same one again adds nothing", async () => {
    const a = await person("github", "506");
    const started = await begin(a, "google");
    const code = vouch("google", "g-506", { nonce: started.nonce });
    const kept = new Map(a.jar);
    expect(where(await arrive(a, "google", code, started.state))).toBe("/account?done=added&p=google");
    // Replayed in the same browser: both cookies are gone, so this is a plain callback with no state: refused.
    expect(where(await app(callbackPath("google", code, started.state, true), a.jar))).toBe("/?signin=failed");
    // Replayed with the old cookies put back (a stale copy): the identity is already added, the code is spent at the provider.
    await env.DB.prepare("DELETE FROM identities WHERE provider = 'google'").run();
    const replay = new Map(kept);
    replay.set("__Host-session", a.token);
    googleCodes.delete(code);
    const r = await app(callbackPath("google", code, started.state, true), replay);
    expect(where(r)).toBe("/account?done=add-failed");
    expect(await identitiesOf(a.accountId)).toEqual(["github:506"]);
  });

  it("refuses a callback whose state is not the state cookie's, or is missing, or the provider reports an error, and spends nothing", async () => {
    const a = await person("github", "507");
    for (const [why, query] of [
      ["a foreign state", (c: string, s: string) => `?code=${encodeURIComponent(c)}&state=${"f".repeat(64)}&_hop=1`],
      ["no state", (c: string) => `?code=${encodeURIComponent(c)}&_hop=1`],
      ["a provider error", (c: string, s: string) => `?error=access_denied&state=${s}&_hop=1`],
      ["no code", (_c: string, s: string) => `?state=${s}&_hop=1`],
      ["a code of the wrong shape", (_c: string, s: string) => `?code=a%20b&state=${s}&_hop=1`],
    ] as const) {
      const started = await begin(a, "google");
      const code = vouch("google", "g-507", { nonce: started.nonce });
      const r = await app(`/auth/google/callback${query(code, started.state)}`, a.jar);
      expect(where(r), why).toBe("/account?done=add-failed");
      expect(a.jar.has("__Host-link-bind") || a.jar.has("__Host-oauth-state"), why).toBe(false);
    }
    expect(tokenRequests).toEqual([]);
    expect(await identitiesOf(a.accountId)).toEqual(["github:507"]);
  });

  it("refuses a callback that reaches the second request with no session (signed out, or expired between the two), and clears the attempt", async () => {
    const a = await person("github", "508");
    const started = await begin(a, "google");
    const code = vouch("google", "g-508", { nonce: started.nonce });
    a.jar.delete("__Host-session");
    const r = await app(callbackPath("google", code, started.state, true), a.jar);
    expect(where(r)).toBe("/?signin=failed");
    expect(a.jar.has("__Host-link-bind")).toBe(false);
    expect(tokenRequests).toEqual([]);
    expect(await identities()).toHaveLength(1);
  });

  it("answers the first, cross-site request with the one-hop page: nothing is cleared, nothing is spent, and the attempt can still finish", async () => {
    const a = await person("github", "509");
    const started = await begin(a, "google");
    const code = vouch("google", "g-509", { nonce: started.nonce });
    const first = await app(callbackPath("google", code, started.state), a.jar, {}, ["__Host-session"]);
    expect(first.status).toBe(200);
    expect(first.headers.getSetCookie()).toEqual([]);
    expect(tokenRequests).toEqual([]);
    expect(a.jar.has("__Host-link-bind") && a.jar.has("__Host-oauth-state")).toBe(true);
    // A browser that does say the request is cross-site gets the same page; one that says same-origin is processed at once.
    const sameOrigin = await app(callbackPath("google", code, started.state), a.jar, { headers: { "Sec-Fetch-Site": "same-origin" } });
    expect(where(sameOrigin)).toBe("/account?done=added&p=google");
    expect(tokenRequests).toEqual([code]);
  });

  it("starts an attempt only from a form post with the exact Origin and the session's form token; anything else sets no cookie and starts nothing", async () => {
    const a = await person("github", "510");
    const other = await person("github", "511");
    const csrf = await csrfOf(a.jar);
    const otherCsrf = await csrfOf(other.jar);
    const attempts: Array<[string, () => Promise<Response>]> = [
      ["no origin", () => form("/account/add/google", a.jar, { csrf }, { origin: null })],
      ["a sibling site's origin", () => form("/account/add/google", a.jar, { csrf }, { origin: "https://speck.page" })],
      ["another origin", () => form("/account/add/google", a.jar, { csrf }, { origin: "https://evil.example" })],
      ["no form token", () => form("/account/add/google", a.jar, {})],
      ["a wrong form token", () => form("/account/add/google", a.jar, { csrf: "0".repeat(64) })],
      ["another session's form token", () => form("/account/add/google", a.jar, { csrf: otherCsrf })],
      ["a JSON body", () => form("/account/add/google", a.jar, { csrf }, { type: "application/json" })],
      ["no session", () => form("/account/add/google", new Map(), { csrf })],
      ["a GET", () => app("/account/add/google", a.jar)],
    ];
    for (const [why, run] of attempts) {
      const r = await run();
      expect(r.headers.getSetCookie(), why).toEqual([]);
      expect([403, 404], why).toContain(r.status);
    }
    expect(a.jar.has("__Host-link-bind")).toBe(false);
    // A provider that does not exist is an unknown route.
    expect((await post("/account/add/twitter", a.jar)).status).toBe(404);
  });

  it("a plain sign-in start ends a half-made attempt, so its binding cannot turn the next sign-in into one", async () => {
    const a = await person("github", "512");
    await begin(a, "google");
    expect(a.jar.has("__Host-link-bind")).toBe(true);
    const start = await app("/auth/google", a.jar);
    expect(start.headers.getSetCookie().some((c) => c.startsWith("__Host-link-bind=;") && /Max-Age=0/.test(c))).toBe(true);
    expect(a.jar.has("__Host-link-bind")).toBe(false);
  });

  it("puts no code, token, state, binding, secret or hash in a response or a log", async () => {
    const lines: string[] = [];
    for (const level of ["log", "info", "warn", "error", "debug"] as const) vi.spyOn(console, level).mockImplementation((...args: unknown[]) => void lines.push(args.map(String).join(" ")));
    const a = await person("github", "513", "octo-cat", "someone@gmail.com");
    const started = await begin(a, "google");
    const binding = a.jar.get("__Host-link-bind")!;
    const code = vouch("google", "g-513", { nonce: started.nonce, email: "someone@gmail.com" });
    const first = await app(callbackPath("google", code, started.state), a.jar, {}, ["__Host-session"]);
    const done = await app(callbackPath("google", code, started.state, true), a.jar);
    const everything = [await first.text(), await done.text(), done.headers.get("location"), ...done.headers.getSetCookie(), ...lines].join("\n");
    const hashes = (await identities()).map((i: any) => i.hash).filter(Boolean);
    expect(hashes.length).toBeGreaterThan(0);
    for (const secret of ["test-google-secret", "ya29", a.token, binding, "someone@gmail.com", ...hashes]) expect(everything, secret).not.toContain(secret);
    // The code and the state are in the hop page's address (the provider put them there) and nowhere else.
    expect([await (await app("/account", a.jar)).text(), ...lines].join("\n")).not.toContain(code);
    expect(lines.join("\n")).not.toContain(started.state);
  });
});

describe("removing a way", () => {
  const home = "/account";
  it("removes one while another remains, ends the account's other sessions and keeps the one that asked", async () => {
    const a = await person("github", "601");
    await addWay(a, "google", "g-601");
    const second = await person("github", "601");
    const third = await person("google", "g-601");
    expect(await sessionCount(a.accountId)).toBe(3);
    const done = await post("/account/remove", a.jar, { provider: "google" });
    expect(where(done)).toBe("/account?done=removed&p=google");
    expect(await identitiesOf(a.accountId)).toEqual(["github:601"]);
    expect(await sessionCount(a.accountId)).toBe(1);
    expect((await app("/pages", a.jar)).status).toBe(200);
    expect(where(await app("/pages", second.jar))).toBe("/");
    expect(where(await app("/pages", third.jar))).toBe("/");
    expect(await (await app(home + "?done=removed&p=google", a.jar)).text()).toContain("your other sessions were ended");
  });

  it("never removes the last way: refused in the core, and by the store's own statement", async () => {
    const a = await person("github", "602");
    const r = await post("/account/remove", a.jar, { provider: "github" });
    expect(where(r)).toBe("/account?done=last&p=github");
    expect(await identitiesOf(a.accountId)).toEqual(["github:602"]);
    // The page offers no Remove for it.
    expect(await (await app("/account", a.jar)).text()).not.toContain('action="/account/remove"');
    // The core, called as an adapter would.
    const core = await removeWay({ token: a.token, csrf: (await readSession({ token: a.token }, ctx()) as any).value.csrf, provider: "github" }, ctx());
    expect(core).toEqual({ ok: true, value: { outcome: "last" } });
    // The store alone, asked to remove it whatever the core said.
    expect(await artifactStore(env).removeIdentity({ accountId: a.accountId, provider: "github", houseIdentity: null, fingerprint: "x", holdCutoff: "2000-01-01T00:00:00.000Z" })).toBe("last");
    expect(await identitiesOf(a.accountId)).toEqual(["github:602"]);
    expect(await sessionCount(a.accountId)).toBe(1);
  });

  it("never removes the identity HOUSE_GITHUB_ID names, in the core and in the store, and shows no Remove for it", async () => {
    const house = await person("github", HOUSE, "founder");
    await addWay(house, "google", "g-603");
    const page = await (await app("/account", house.jar)).text();
    expect(page.match(/action="\/account\/remove"/g)).toHaveLength(1);
    expect(page).toContain('value="google"');
    const r = await post("/account/remove", house.jar, { provider: "github" });
    expect(where(r)).toBe("/account?done=house&p=github");
    expect(await identitiesOf(house.accountId)).toEqual([`github:${HOUSE}`, "google:g-603"]);
    const csrf = (await readSession({ token: house.token }, ctx()) as any).value.csrf;
    expect(await removeWay({ token: house.token, csrf, provider: "github" }, ctx())).toEqual({ ok: true, value: { outcome: "house" } });
    expect(await artifactStore(env).removeIdentity({ accountId: house.accountId, provider: "github", houseIdentity: { provider: "github", subject: HOUSE }, fingerprint: "x", holdCutoff: "2000-01-01T00:00:00.000Z" })).toBe("house");
    expect(await identitiesOf(house.accountId)).toEqual([`github:${HOUSE}`, "google:g-603"]);
    expect(await account(house.accountId)).toMatchObject({ githubId: Number(HOUSE) });
    // The other way is allowed (the house account may drop a Google way).
    expect(where(await post("/account/remove", house.jar, { provider: "google" }))).toBe("/account?done=removed&p=google");
  });

  it("clears accounts.github_id with the GitHub way, and a later GitHub sign-in makes a new, empty account (new store query and the old one)", async () => {
    const g = await person("google", "g-604");
    await addWay(g, "github", "604", { name: "octo-cat" });
    expect(await account(g.accountId)).toMatchObject({ githubId: 604, login: "octo-cat" });
    expect(where(await post("/account/remove", g.jar, { provider: "github" }))).toBe("/account?done=removed&p=github");
    expect(await account(g.accountId)).toMatchObject({ githubId: null, login: null });
    // The code before identities finds an account by the number alone: nobody.
    expect(await rows("SELECT id FROM accounts WHERE github_id = 604")).toEqual([]);
    const again = await coreSignIn({ provider: "github", subject: "604", name: "octo-cat" }, ctx());
    expect(again.ok && again.value.accountId).not.toBe(g.accountId);
    expect(await identitiesOf(g.accountId)).toEqual(["google:g-604"]);
    expect(await (await rows("SELECT COUNT(*) AS n FROM accounts WHERE github_id = 604"))[0].n).toBe(1);
  });

  it("refuses a way that is not on the account, a made-up provider, and every forged request, changing nothing", async () => {
    const a = await person("github", "605");
    await addWay(a, "google", "g-605");
    const other = await person("google", "g-606");
    await addWay(other, "github", "606");
    expect(where(await post("/account/remove", a.jar, { provider: "twitter" }))).toBe("/account?done=none");
    expect(where(await post("/account/remove", a.jar, { provider: "" }))).toBe("/account?done=none");
    const csrf = await csrfOf(a.jar);
    for (const r of [
      await form("/account/remove", a.jar, { csrf, provider: "google" }, { origin: null }),
      await form("/account/remove", a.jar, { csrf, provider: "google" }, { origin: "https://speck.page" }),
      await form("/account/remove", a.jar, { provider: "google" }),
      await form("/account/remove", a.jar, { csrf: "1".repeat(64), provider: "google" }),
      await form("/account/remove", new Map(), { csrf, provider: "google" }),
      await app("/account/remove?provider=google", a.jar),
    ]) expect([403, 404]).toContain(r.status);
    expect(await identitiesOf(a.accountId)).toEqual(["github:605", "google:g-605"]);
    expect(await identitiesOf(other.accountId)).toEqual(["github:606", "google:g-606"]);
  });

  it("switches matching off for good when the way removed was added because its address matched, and it does not join again", async () => {
    flags.add("sign-in-email-join");
    resetFlags();
    const gh = await person("github", "607", "octo-cat", "match@gmail.com");
    // The person is asked, and says yes (T-0094: the silent join of T-0091 is now this question).
    expect(await accountOfProvider("google", "g-607", await googleHttp(new Map(), "g-607", "match@gmail.com", "yes"))).toBe(gh.accountId);
    expect((await identities()).find((i: any) => i.provider === "google")).toMatchObject({ how: "email" });
    expect((await account(gh.accountId)).off).toBeNull();
    expect(where(await post("/account/remove", gh.jar, { provider: "google" }))).toBe("/account?done=removed&p=google");
    expect((await account(gh.accountId)).off).toBe(1);
    // Signing in with that Google identity again asks nothing (matching is off) and makes its own account.
    const again = await googleHttp(new Map(), "g-607", "match@gmail.com");
    expect(again.question).toBeNull();
    expect(await accountOfProvider("google", "g-607")).not.toBe(gh.accountId);
    expect(await identitiesOf(gh.accountId)).toEqual(["github:607"]);
  });

  it("leaves matching on when the way removed was added by the person", async () => {
    const a = await person("github", "608");
    await addWay(a, "google", "g-608");
    await post("/account/remove", a.jar, { provider: "google" });
    expect((await account(a.accountId)).off).toBeNull();
  });
});

describe("the notice (A5) and the switch", () => {
  const gmail = "match@gmail.com";
  async function joined() {
    flags.add("sign-in-email-join");
    resetFlags();
    const gh = await person("github", "701", "octo-cat", gmail);
    await addPage(gh.accountId);
    // Sign in with Google through the whole flow: the callback asks, and the person says yes.
    const jar: Jar = new Map();
    const { last: landed } = await googleHttp(jar, "g-701", gmail, "yes");
    return { gh, jar, landed };
  }

  it("says so once on the page landed on after a join, and again at the next sign-in through an older way until dismissed", async () => {
    const { gh, jar, landed } = await joined();
    expect(await identitiesOf(gh.accountId)).toEqual(["github:701", "google:g-701"]);
    expect((await identities()).find((i: any) => i.provider === "google")).toMatchObject({ how: "email" });
    expect(await landed.text()).toContain('href="/pages?joined=1"');
    const landing = await (await app("/pages?joined=1", jar)).text();
    expect(landing).toContain("Google now signs in to this account too, with the same pages and keys as your GitHub sign-in. You can remove it on <a href=\"/account\">Account</a>.");
    // The landing words are not the later notice, and nothing else about the page changed.
    expect(landing).not.toContain("was added to this account on");
    expect(landing).toContain("A page");
    // The next sign-in through the older way (GitHub): the notice, with the date, until dismissed.
    const older = await person("github", "701", "octo-cat", gmail);
    const text = await (await app("/pages", older.jar)).text();
    expect(text).toMatch(/Google was added to this account on \d{1,2} [A-Z][a-z]+ because its address matched\./);
    expect(await (await app("/keys", older.jar)).text()).toContain("was added to this account on");
    expect(await (await app("/account", older.jar)).text()).toContain("was added to this account on");
    expect(where(await post("/account/dismiss", older.jar, { provider: "google" }))).toBe("/account?done=dismissed");
    for (const path of ["/pages", "/keys", "/account"]) expect(await (await app(path, older.jar)).text(), path).not.toContain("was added to this account on");
    // The way itself is still listed as added because its address matched.
    expect(await (await app("/account", older.jar)).text()).toContain("added because its address matched");
  });

  it("shows the landing words only for a way that was added by address, whatever the address says", async () => {
    const a = await person("github", "702");
    expect(await (await app("/pages?joined=1", a.jar)).text()).not.toContain("You signed in with");
    await addWay(a, "google", "g-702");
    expect(await (await app("/pages?joined=1", a.jar)).text()).not.toContain("You signed in with");
  });

  it("dismisses only the session's own account's notice, and only with the form token and Origin", async () => {
    const { gh } = await joined();
    const stranger = await person("github", "703");
    const older = await person("github", "701", "octo-cat", gmail);
    const csrf = await csrfOf(older.jar);
    for (const r of [await form("/account/dismiss", older.jar, { provider: "google" }), await form("/account/dismiss", older.jar, { csrf, provider: "google" }, { origin: null })]) expect(r.status).toBe(403);
    await post("/account/dismiss", stranger.jar, { provider: "google" });
    expect(await (await app("/pages", older.jar)).text()).toContain("was added to this account on");
    expect(gh.accountId).toBe(older.accountId);
  });

  it("with sign-in-email-join off, nothing joins and no notice or offer appears", async () => {
    const gh = await person("github", "704", "octo-cat", gmail);
    const jar: Jar = new Map();
    const start = await app("/auth/google", jar);
    const to = new URL(start.headers.get("location")!);
    const code = vouch("google", "g-704", { nonce: to.searchParams.get("nonce")!, email: gmail });
    const landed = await app(callbackPath("google", code, to.searchParams.get("state")!), jar);
    expect(await landed.text()).toContain('href="/pages"');
    expect(await identitiesOf(gh.accountId)).toEqual(["github:704"]);
    const text = await (await app("/pages", jar)).text();
    expect(text).not.toContain("same address");
  });

  it("offers, after rule 4, to make the two accounts one, and the offer leads through the add flow: the empty new account is absorbed", async () => {
    flags.add("sign-in-email-join");
    resetFlags();
    const gh = await person("github", "705", "octo-cat", gmail);
    await addPage(gh.accountId);
    // The owner switched matching off, so a Google sign-in with the same address makes its own account (rule 4).
    await env.DB.prepare("UPDATE accounts SET email_join_off = 1 WHERE id = ?").bind(gh.accountId).run();
    const jar: Jar = new Map();
    const start = await app("/auth/google", jar);
    const to = new URL(start.headers.get("location")!);
    const code = vouch("google", "g-705", { nonce: to.searchParams.get("nonce")!, email: gmail });
    const landed = await app(callbackPath("google", code, to.searchParams.get("state")!), jar);
    expect(await landed.text()).toContain('href="/pages?offer=github"');
    const mine: Person = { accountId: "", token: jar.get("__Host-session")!, jar };
    expect(await identities()).toHaveLength(2);
    const landing = await (await app("/pages?offer=github", jar)).text();
    expect(landing).toContain("Another account here has the same address and signs in with GitHub. If both are you, sign in with GitHub to make them one.");
    expect(landing).toContain('action="/account/add/github"');
    // The offer is the same add flow: GitHub is added to the new account; the new, empty account is absorbed into the GitHub one.
    const done = await addWay(mine, "github", "705", { name: "octo-cat", email: gmail });
    expect(where(done)).toBe("/account?done=absorbed&p=github");
    expect(await identitiesOf(gh.accountId)).toEqual(["github:705", "google:g-705"]);
    expect(await (await app("/pages", jar)).text()).toContain("A page");
  });

  it("does not offer when the matching account is suspended, or no other provider has the address", async () => {
    flags.add("sign-in-email-join");
    resetFlags();
    const gh = await person("github", "706", "octo-cat", gmail);
    await env.DB.prepare("UPDATE accounts SET email_join_off = 1, suspended_at = 'x' WHERE id = ?").bind(gh.accountId).run();
    const jar: Jar = new Map();
    const start = await app("/auth/google", jar);
    const to = new URL(start.headers.get("location")!);
    const code = vouch("google", "g-706", { nonce: to.searchParams.get("nonce")!, email: gmail });
    const landed = await app(callbackPath("google", code, to.searchParams.get("state")!), jar);
    const text = await landed.text();
    expect(text).toContain('href="/pages"');
    expect(text).not.toContain("offer");
  });

  it("the switch turns matching off and on, only by a form post with the token and Origin, and only with 1 or 0", async () => {
    const a = await person("github", "707");
    expect(await (await app("/account", a.jar)).text()).toContain("Add new sign-ins that have my verified address: <strong>On</strong>");
    expect(where(await post("/account/matching", a.jar, { on: "0" }))).toBe("/account?done=matching-off");
    expect((await account(a.accountId)).off).toBe(1);
    expect(await (await app("/account", a.jar)).text()).toContain("<strong>Off</strong>");
    expect(where(await post("/account/matching", a.jar, { on: "1" }))).toBe("/account?done=matching-on");
    expect((await account(a.accountId)).off).toBeNull();
    const csrf = await csrfOf(a.jar);
    await post("/account/matching", a.jar, { on: "0" });
    for (const r of [
      await form("/account/matching", a.jar, { csrf, on: "1" }, { origin: null }),
      await form("/account/matching", a.jar, { csrf, on: "1" }, { origin: "https://evil.example" }),
      await form("/account/matching", a.jar, { on: "1" }),
      await form("/account/matching", a.jar, { csrf: "2".repeat(64), on: "1" }),
      await app("/account/matching?on=1", a.jar),
    ]) expect([403, 404]).toContain(r.status);
    expect(where(await post("/account/matching", a.jar, { on: "yes" }))).toBe("/account?done=none");
    expect((await account(a.accountId)).off).toBe(1);
  });
});

describe("the core, as an adapter would call it", () => {
  it("lists the account's ways in order, and who may remove which", async () => {
    const a = await person("github", "801", "octo-cat");
    await addWay(a, "google", "g-801");
    const ways = await listMyWays({ token: a.token }, ctx());
    expect(ways).toMatchObject({ ok: true, value: { matching: true, ways: [{ provider: "github", how: "first", removable: true }, { provider: "google", how: "link", removable: true }] } });
    expect(await listMyWays({ token: "0".repeat(64) }, ctx())).toMatchObject({ ok: false, error: { code: "unauthorized" } });
  });

  it("takes no account from any input: the account is always the session's", async () => {
    const a = await person("github", "802");
    const b = await person("github", "803");
    await addWay(b, "google", "g-803");
    const csrf = (await readSession({ token: a.token }, ctx()) as any).value.csrf;
    const r = await removeWay({ token: a.token, csrf, provider: "google", accountId: b.accountId }, ctx());
    expect(r).toEqual({ ok: true, value: { outcome: "none" } });
    expect(await identitiesOf(b.accountId)).toEqual(["github:803", "google:g-803"]);
  });
});
