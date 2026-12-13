// The app at https://app.speck.page: sign in with GitHub, a session, and pages written by this Worker (R-0010
// §6.2 and §6.3, T-0063). A third adapter beside http.ts and mcp.ts: it parses, calls a capability, and renders
// (AP-009). It answers only on APP_ORIGIN's host; anywhere else these paths are unknown routes.
//
// No script anywhere and no framework: every value put in a page goes through `esc`. The cookie routes never read
// `Authorization`, and /v1 and /mcp never read a cookie. Nothing here is logged: not the code, the state, the
// access token, the session or the client secret.
import { readSession, same, signInWithGithub, signOut, SESSION_SECONDS, type Session } from "@spectral/core";
import { logEvent } from "@spectral/core/log";
import { readBody } from "./context";
import type { Env } from "./env";
import { githubAddresses, githubPerson, looksLikeCode, signInReady } from "./github";
import { artifactStore } from "./store";

const SESSION = "__Host-session";
const STATE = "__Host-oauth-state";
const STATE_SECONDS = 600;
const MAX_FORM_BYTES = 2048;

/** The paths that belong to /v1, /mcp and /healthz on every host, whatever the host. */
export const isApiPath = (pathname: string) => pathname === "/healthz" || pathname === "/mcp" || pathname.startsWith("/v1/") || pathname === "/v1";

/** Whether this request is for the app's own host. With no APP_ORIGIN there is no app. */
export function isAppHost(request: Request, env: Env): boolean {
  if (!env.APP_ORIGIN) return false;
  try {
    return new URL(request.url).host === new URL(env.APP_ORIGIN).host;
  } catch {
    return false;
  }
}

const ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
/** The one function every value put in a page goes through. */
export const esc = (value: string): string => value.replace(/[&<>"']/g, (c) => ESCAPES[c]!);

const SECURITY_HEADERS = {
  "Content-Security-Policy": "default-src 'none'; style-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
  "Cache-Control": "no-store",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
};

const STYLE = `body { font: 16px/1.5 system-ui, sans-serif; max-width: 34rem; margin: 3rem auto; padding: 0 1rem; color: #1a1a1a; }
h1 { font-size: 1.5rem; }
.note { color: #555; font-size: 0.9rem; }
.error { background: #fdecea; border: 1px solid #f5c2bd; padding: 0.5rem 0.75rem; }
.button, button { display: inline-block; font: inherit; padding: 0.5rem 1rem; border: 1px solid #1a1a1a; background: #1a1a1a; color: #fff; text-decoration: none; cursor: pointer; }
`;

function respond(body: string, status: number, type: string, extra: Record<string, string> = {}, cookies: string[] = []): Response {
  const headers = new Headers({ ...SECURITY_HEADERS, "Content-Type": type, ...extra });
  for (const cookie of cookies) headers.append("Set-Cookie", cookie);
  return new Response(body, { status, headers });
}

// A page with a form says so: under `Referrer-Policy: no-referrer` (the header on every answer) a browser sends
// `Origin: null` with a form posted to the same origin, which the Origin check must refuse. This meta tag lowers the
// policy for that page to `same-origin`: its form sends the exact origin, and nothing is ever sent to another site.
const SAME_ORIGIN_POSTS = `<meta name="referrer" content="same-origin">`;

const html = (title: string, main: string, status = 200, cookies: string[] = [], head = "") =>
  respond(
    `<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">${head}` +
      `<title>${esc(title)}</title><link rel="stylesheet" href="/app.css"></head><body>\n<main>\n${main}\n</main></body></html>\n`,
    status,
    "text/html; charset=utf-8",
    {},
    cookies,
  );

const redirect = (to: string, cookies: string[] = [], status = 303) => respond("", status, "text/plain; charset=utf-8", { Location: to }, cookies);

// A cookie of this app: `__Host-` (so only this exact host can set or send it), Secure, HttpOnly, Path=/.
const cookie = (name: string, value: string, seconds: number, sameSite: "Strict" | "Lax") =>
  `${name}=${value}; Max-Age=${seconds}; Path=/; Secure; HttpOnly; SameSite=${sameSite}`;
const sessionCookie = (token: string) => cookie(SESSION, token, SESSION_SECONDS, "Strict");
const noSession = () => cookie(SESSION, "", 0, "Strict");
const stateCookie = (state: string) => cookie(STATE, state, STATE_SECONDS, "Lax");
const noState = () => cookie(STATE, "", 0, "Lax");

/** The one cookie of this name, or null: a request with two is not trusted for either. */
function cookieOf(request: Request, name: string): string | null {
  const found: string[] = [];
  for (const part of (request.headers.get("cookie") ?? "").split(";")) {
    const at = part.indexOf("=");
    if (at > 0 && part.slice(0, at).trim() === name) found.push(part.slice(at + 1).trim());
  }
  return found.length === 1 ? found[0]! : null;
}

function context(env: Env) {
  return { principal: null, store: artifactStore(env), now: new Date() };
}

async function sessionOf(request: Request, env: Env): Promise<Session | null> {
  const token = cookieOf(request, SESSION);
  if (token === null) return null;
  const session = await readSession({ token }, context(env));
  return session.ok ? session.value : null;
}

const randomHex = () => Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, "0")).join("");

const SIGN_IN_NOTES: Record<string, string> = {
  failed: "Sign-in did not complete. Nothing was changed. Please try again.",
  suspended: "This account is suspended, so it cannot sign in.",
  unreachable: "GitHub did not answer. Please try again in a moment.",
};

function home(request: Request): Response {
  const note = new URL(request.url).searchParams.get("signin");
  // Only these words, from a fixed table: nothing in the address is ever put in the page.
  const message = note !== null && Object.hasOwn(SIGN_IN_NOTES, note) ? `<p class="error">${esc(SIGN_IN_NOTES[note]!)}</p>\n` : "";
  return html(
    "Spectral Plane",
    `<h1>Spectral Plane</h1>
<p>Pages that agents make and people keep, each at a link of its own on speck.page.</p>
${message}<p><a class="button" href="/auth/github">Sign in with GitHub</a></p>
<p class="note">Anyone may sign in. We ask GitHub who you are and nothing more: no password, no email, no access to your repositories.</p>`,
  );
}

function pages(session: Session): Response {
  return html(
    "Your pages",
    `<h1>Your pages</h1>
<p>Signed in as <strong>${esc(session.login)}</strong> on GitHub.</p>
<p class="note">You have no pages here yet.</p>
<form method="post" action="/auth/sign-out">
<input type="hidden" name="csrf" value="${esc(session.csrf)}">
<button type="submit">Sign out</button>
</form>`,
    200,
    [],
    SAME_ORIGIN_POSTS,
  );
}

const notSetUp = () => html("Sign-in is not set up", "<h1>Sign-in is not set up</h1>\n<p>Sign-in is not set up on this service yet.</p>", 503);
const notFound = () => html("Not found", "<h1>Not found</h1>\n<p>There is nothing at this address.</p>", 404);

function startSignIn(env: Env): Response {
  if (!signInReady(env)) return notSetUp();
  const state = randomHex();
  const location = new URL(githubAddresses(env).authorize);
  // No scope: GitHub then gives only the public profile, which is all we read.
  location.searchParams.set("client_id", env.GITHUB_CLIENT_ID!);
  location.searchParams.set("redirect_uri", `${env.APP_ORIGIN}/auth/github/callback`);
  location.searchParams.set("state", state);
  return redirect(location.toString(), [stateCookie(state)], 302);
}

async function finishSignIn(request: Request, env: Env): Promise<Response> {
  if (!signInReady(env)) return notSetUp();
  const query = new URL(request.url).searchParams;
  const sent = cookieOf(request, STATE);
  const given = query.get("state");
  const code = query.get("code");
  // The browser always leaves with the state cookie gone (one use) and without the code in its address.
  const to = (reason: string, cookies: string[] = []) => redirect(`/?signin=${reason}`, [noState(), ...cookies]);
  if (sent === null || given === null || sent.length !== 64 || !same(sent, given)) return to("failed");
  if (query.get("error") !== null || !looksLikeCode(code)) return to("failed");
  const person = await githubPerson(env, code);
  if (person === "unreachable") return to("unreachable");
  if (person === "refused") return to("failed");
  const signedIn = await signInWithGithub(person, context(env));
  if (!signedIn.ok) return to(signedIn.error.code === "unauthorized" ? "suspended" : "failed");
  // Not a redirect: with SameSite=Strict, a redirect that ends a navigation begun on github.com (GitHub's Authorize
  // page, the first sign-in) is sent without the session cookie. A page answers instead, sets the cookie, and hands
  // over to /pages by a refresh that this app's own document starts, so the cookie is sent. No script. The page is
  // no-store and no-referrer, and the code is single-use, so it leaves the address at the refresh.
  return html(
    "Signing you in",
    `<h1>Signed in</h1>\n<p><a class="button" href="/pages">Continue</a></p>`,
    200,
    [noState(), sessionCookie(signedIn.value.token)],
    `<meta http-equiv="refresh" content="0;url=/pages">`,
  );
}

async function signOutRequest(request: Request, env: Env): Promise<Response> {
  const refused = () => html("Refused", "<h1>Refused</h1>\n<p>That request was not accepted. Nothing was changed.</p>", 403);
  // Exactly the app's own origin: a page on speck.page, the same site, is not.
  if (request.headers.get("origin") !== new URL(env.APP_ORIGIN!).origin) return refused();
  if (!(request.headers.get("content-type") ?? "").toLowerCase().startsWith("application/x-www-form-urlencoded")) return refused();
  const body = await readBody(request);
  if (body === null || body.length > MAX_FORM_BYTES) return refused();
  const token = cookieOf(request, SESSION);
  const result = await signOut({ token, csrf: new URLSearchParams(body).get("csrf") }, context(env));
  if (!result.ok) return refused();
  return redirect("/", [noSession()]);
}

export async function handleApp(request: Request, env: Env): Promise<Response> {
  try {
    const { pathname } = new URL(request.url);
    const route = `${request.method} ${pathname}`;
    if (route === "GET /app.css") return respond(STYLE, 200, "text/css; charset=utf-8");
    if (route === "GET /") return (await sessionOf(request, env)) ? redirect("/pages") : home(request);
    if (route === "GET /auth/github") return startSignIn(env);
    if (route === "GET /auth/github/callback") return await finishSignIn(request, env);
    if (route === "GET /pages") {
      const session = await sessionOf(request, env);
      return session ? pages(session) : redirect("/");
    }
    if (route === "POST /auth/sign-out") return await signOutRequest(request, env);
    return notFound();
  } catch {
    // Nothing from the error or the request (which carries the cookie) is logged.
    logEvent("error", 500, "api_request");
    return html("Something went wrong", "<h1>Something went wrong</h1>\n<p>Please try again.</p>", 500);
  }
}
