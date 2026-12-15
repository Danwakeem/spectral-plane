// The app at https://app.speck.page: sign in with GitHub, a session, and pages written by this Worker (R-0010
// §6.2 and §6.3, T-0063). A third adapter beside http.ts and mcp.ts: it parses, calls a capability, and renders
// (AP-009). It answers only on APP_ORIGIN's host; anywhere else these paths are unknown routes.
//
// No script anywhere and no framework: every value put in a page goes through `esc`. The cookie routes never read
// `Authorization`, and /v1 and /mcp never read a cookie. Nothing here is logged: not the code, the state, the
// access token, the session or the client secret.
import { AuthorizationError, CimdFetchError, type AuthRequest, type ConsentDescription } from "@cloudflare/workers-oauth-provider";
import {
  AGENT_NAME_MAX,
  listMyAgents,
  listMyKeys,
  listMyPages,
  makeMyKey,
  mayAllowAgent,
  putBackMyPage,
  readFormSession,
  PROVIDER_LABELS,
  JOIN_QUESTION_SECONDS,
  answerJoin,
  readSession,
  revokeMyAgent,
  revokeMyKey,
  same,
  signInOrAsk,
  signOut,
  takeDownMyPage,
  SESSION_SECONDS,
  sha256Hex,
  type MyAgent,
  type JoinQuestion,
  type MyKey,
  type MyPage,
  type PersonContext,
  type SignedIn,
  type Session,
} from "@spectral/core";
import { logEvent } from "@spectral/core/log";
import { readBody } from "./context";
import type { Env } from "./env";
import { isGuestFlagEnabled, isOauthEnabled } from "./flags";
import { google } from "./google";
import { GITHUB_MARK, GOOGLE_G, icon, type IconName } from "./icons";
import { agentGrants, authorizationServer } from "./oauth";
import { providerFor, type SignInProvider } from "./providers";
import { STYLE } from "./app-style";
import { account, dismissRequest, pictureRequest, profileNameRequest, profilePictureFromRequest, profilePictureRemoveRequest, finishAddWay, landingNotice, LINK, matchingRequest, noLink, removeRequest, startAdd, wayNotices } from "./account";
import { artifactStore } from "./store";
import { keepPicture, withProfiles } from "./profile";
import { imageFetcher } from "./fetch-image";
import { handleReact } from "./app-react";

export const SESSION = "__Host-session";
export const STATE = "__Host-oauth-state";
/** The secret of a question "is this you?" (T-0094): held by the browser that completed the provider's sign-in, grants nothing. */
export const JOIN = "__Host-join";
const STATE_SECONDS = 600;
// The query of an /authorize request, kept in the browser while the person signs in (R-0011 §5 step 4).
const AUTHORIZE = "__Host-authorize";
const AUTHORIZE_SECONDS = 600;
/** The most bytes of a query kept; its encoded form then stays under 2 KB. A real agent's is about 600. */
const MAX_AUTHORIZE_QUERY = 1500;
/** Added to /authorize by the page that carries the session cookie across a cross-site hop; never given to the library. */
export const HOP = "_hop";
const MAX_FORM_BYTES = 2048;

/** The paths that belong to /v1, /mcp and /healthz on every host, whatever the host. */
export const isApiPath = (pathname: string) => pathname === "/healthz" || pathname === "/mcp" || pathname.startsWith("/v1/") || pathname === "/v1";

export { isAppHost } from "./host";

const ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
/** The one function every value put in a page goes through. */
export const esc = (value: string): string => value.replace(/[&<>"']/g, (c) => ESCAPES[c]!);

const SECURITY_HEADERS = {
  "Content-Security-Policy": "default-src 'none'; style-src 'self'; img-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
  "Cache-Control": "no-store",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
};

function respond(body: string, status: number, type: string, extra: Record<string, string> = {}, cookies: string[] = []): Response {
  const headers = new Headers({ ...SECURITY_HEADERS, "Content-Type": type, ...extra });
  for (const cookie of cookies) headers.append("Set-Cookie", cookie);
  return new Response(body, { status, headers });
}

// A page with a form says so: under `Referrer-Policy: no-referrer` (the header on every answer) a browser sends
// `Origin: null` with a form posted to the same origin, which the Origin check must refuse. This meta tag lowers the
// policy for that page to `same-origin`: its form sends the exact origin, and nothing is ever sent to another site.
export const SAME_ORIGIN_POSTS = `<meta name="referrer" content="same-origin">`;

/** `wide` and `medium` are the signed-in pages (no card around the whole page); the default is one narrow card. */
export const html = (title: string, main: string, status = 200, cookies: string[] = [], head = "", layout: "narrow" | "medium" | "wide" = "narrow") =>
  respond(
    `<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">${head}` +
      `<title>${esc(title)}</title><link rel="stylesheet" href="/app.css"></head><body>\n<main${layout === "narrow" ? "" : ` class="${layout}"`}>\n${main}\n</main></body></html>\n`,
    status,
    "text/html; charset=utf-8",
    {},
    cookies,
  );

/** A stored picture, answered to its owner only: its own type (read from the bytes), `nosniff`, and no shared cache. */
export const picture = (bytes: Uint8Array, type: string): Response =>
  new Response(bytes, {
    headers: {
      ...SECURITY_HEADERS,
      "Content-Type": type,
      "Content-Length": String(bytes.byteLength),
      // The address changes with every new picture, so a browser may keep this one; a shared cache never may.
      "Cache-Control": "private, max-age=86400",
      Vary: "Cookie",
    },
  });

export const redirect = (to: string, cookies: string[] = [], status = 303) => respond("", status, "text/plain; charset=utf-8", { Location: to }, cookies);

// A cookie of this app: `__Host-` (so only this exact host can set or send it), Secure, HttpOnly, Path=/.
export const cookie = (name: string, value: string, seconds: number, sameSite: "Strict" | "Lax") =>
  `${name}=${value}; Max-Age=${seconds}; Path=/; Secure; HttpOnly; SameSite=${sameSite}`;
export const sessionCookie = (token: string) => cookie(SESSION, token, SESSION_SECONDS, "Strict");
export const noSession = () => cookie(SESSION, "", 0, "Strict");
export const stateCookie = (state: string) => cookie(STATE, state, STATE_SECONDS, "Lax");
export const noState = () => cookie(STATE, "", 0, "Lax");
// Strict: the answer is a form post from our own page, which sends it; no other site's request does.
const joinCookie = (token: string) => cookie(JOIN, token, JOIN_QUESTION_SECONDS, "Strict");
const noJoin = () => cookie(JOIN, "", 0, "Strict");
// The authorize query is plain ASCII (a URL's own), kept as base64url so that no `;` or `,` of it reaches the header.
const authorizeCookie = (query: string) => cookie(AUTHORIZE, btoa(query).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", ""), AUTHORIZE_SECONDS, "Lax");
const noAuthorize = () => cookie(AUTHORIZE, "", 0, "Lax");

/** The one cookie of this name, or null: a request with two is not trusted for either. */
export function cookieOf(request: Request, name: string): string | null {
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

export async function sessionOf(request: Request, env: Env): Promise<Session | null> {
  const token = cookieOf(request, SESSION);
  if (token === null) return null;
  const session = await readSession({ token }, context(env));
  return session.ok ? await withProfiles(session.value, env) : null;
}

export const randomHex = () => Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, "0")).join("");

const SIGN_IN_NOTES: Record<string, string> = {
  failed: "Sign-in did not complete. Nothing was changed. Please try again.",
  "way-removed": "You removed the way you signed in by, so this browser was signed out too. Sign in again with a way you still have.",
  suspended: "This account is suspended, so it cannot sign in.",
  unreachable: "GitHub did not answer. Please try again in a moment.",
  "unreachable-google": "Google did not answer. Please try again in a moment.",
};

// The Google button (R-0012 §6, T-0089, T-0090): Google's own "G" (icons.ts) and its wording. It shows only while the flag
// sign-in-google is on and the provider is set up; the route answers either way. No script, no style.
async function googleButton(env: Env): Promise<string> {
  if (!google.ready(env) || !(await isGuestFlagEnabled(env, "sign-in-google"))) return "";
  return `<a class="button google" href="/auth/google">${GOOGLE_G}Continue with Google</a>`;
}

/** The sign-in buttons, one under the other and equally wide (a `.list` stretches them): GitHub's, then Google's if it is on. */
async function signInButtons(env: Env): Promise<string> {
  return `<div class="list">\n<a class="button" href="/auth/github">${GITHUB_MARK}Continue with GitHub</a>\n${await googleButton(env)}</div>`;
}

async function home(request: Request, env: Env): Promise<Response> {
  const note = new URL(request.url).searchParams.get("signin");
  // Only these words, from a fixed table: nothing in the address is ever put in the page.
  const message = note !== null && Object.hasOwn(SIGN_IN_NOTES, note) ? `${alert("error", esc(SIGN_IN_NOTES[note]!))}\n` : "";
  return html(
    "Spectral Plane",
    `<h1>Spectral Plane</h1>
<p>Pages that agents make and people keep, each at a link of its own on speck.page.</p>
${message}${await signInButtons(env)}
<p class="note">Anyone may sign in. We ask who you are and nothing more: no password and no access to your repositories. If the provider vouches for an email address, we keep only a keyed hash of it, to recognise the same address; we cannot read it back.</p>`,
  );
}

// What the page says after a take-down or a put-back: only these words, chosen by a fixed key.
const RESULTS: Record<string, { text: string; error: boolean }> = {
  down: { text: "The page was taken down. Its link now answers as an unknown link.", error: false },
  up: { text: "The page was put back. Its link works again.", error: false },
  stale: { text: "Nothing was changed: the page is not as the list showed it. The list below is current.", error: true },
  founder: { text: "This page was taken down by the person who runs the service, so only they can put it back.", error: true },
  refused: { text: "Nothing was changed: that page is not among yours.", error: true },
};

/** An alert: its icon says what kind it is, its words come from the caller (escaped there or fixed in code). */
export const alert = (kind: "ok" | "error", inner: string) => `<p class="${kind}">${icon(kind === "ok" ? "circle-check" : "circle-alert")}${inner}</p>`;

export const when = (iso: string) => `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC`;

function pageRow(page: MyPage, session: Session): string {
  // The look of a button is chosen here, never from data: Open and Put back are safe (outline), Take down is the
  // destructive one and so is never the more prominent of the two (DESIGN.md, "Buttons").
  const form = (action: string, label: string, variant: string, extra: string, glyph: IconName) =>
    `<form method="post" action="${action}">` +
    `<input type="hidden" name="csrf" value="${esc(session.csrf)}">` +
    `<input type="hidden" name="artifactId" value="${esc(page.artifactId)}">${extra}` +
    `<button type="submit" class="${variant} sm">${icon(glyph)}${label}</button></form>`;
  let status: string;
  let actions: string;
  if (page.shown) {
    status = `<span class="badge">Shown</span>`;
    actions =
      (page.openUrl !== null ? `<a class="button outline sm" href="${esc(page.openUrl)}" rel="noreferrer">${icon("external-link")}Open</a>` : "") +
      form("/pages/take-down", "Take down", "destructive-outline", "", "eye-off");
  } else if (page.takenDownByFounder) {
    status = `<span class="badge destructive">Taken down by the person who runs the service</span>`;
    actions = "";
  } else {
    status = `<span class="badge secondary">Taken down</span>`;
    actions = page.putBackId !== null ? form("/pages/put-back", "Put back", "outline", `<input type="hidden" name="takedownId" value="${page.putBackId}">`, "undo-2") : "";
  }
  const note = page.shown && page.openUrl === null ? `<p class="note">The link to this page was not kept, so it cannot be opened from here.</p>` : "";
  return `<div class="page card">
<div class="card-header"><h2>${esc(page.title)}</h2>${status}</div>
<div class="card-content"><dl class="facts"><dt>Made</dt><dd>${when(page.createdAt)}</dd><dt>Updated</dt><dd>${when(page.updatedAt)}</dd><dt>Versions</dt><dd>${page.versions}</dd></dl>
${note}</div>
<div class="card-footer">${actions}</div>
</div>`;
}

/** The header of the signed-in pages: the service, the two places to go (the current one marked), who is signed in, and Sign out. */
export function top(session: Session, current: "pages" | "keys" | "account"): string {
  const link = (id: "pages" | "keys" | "account", href: string, label: string) => `<a href="${href}"${current === id ? ` aria-current="page"` : ""}>${label}</a>`;
  return `<div class="top">
<nav><strong class="brand">Spectral Plane</strong> ${link("pages", "/pages", "Your pages")} ${link("keys", "/keys", "Keys")} ${link("account", "/account", "Account")}</nav>
<div class="who note"><span>Signed in as <strong>${esc(session.displayName ?? session.name)}</strong></span>
<form method="post" action="/auth/sign-out"><input type="hidden" name="csrf" value="${esc(session.csrf)}"><button type="submit" class="ghost sm">${icon("log-out")}Sign out</button></form></div>
</div>`;
}

async function pages(request: Request, session: Session, token: string, env: Env): Promise<Response> {
  const query = new URL(request.url).searchParams;
  const done = query.get("done");
  const result = done !== null && Object.hasOwn(RESULTS, done) ? RESULTS[done]! : null;
  const listed = await listMyPages({ token, before: query.get("before") ?? undefined }, personContext(env));
  const rows = listed.ok ? listed.value : { pages: [], next: null };
  const body = !listed.ok
    ? alert("error", `That list address is not valid. <a href="/pages">Back to the newest pages</a>`)
    : rows.pages.length === 0
      ? `<div class="panel empty">${icon("bot")}<p>Connect an agent to publish your first page.</p>\n<p><a class="button" href="/keys">${icon("key-round")}Make a key</a></p></div>`
      : `<div class="grid">\n${rows.pages.map((page) => pageRow(page, session)).join("\n")}\n</div>`;
  const older = rows.next !== null ? `<p class="more"><a class="button outline" href="/pages?before=${esc(rows.next)}">Older</a></p>` : "";
  return html(
    "Your pages",
    `${top(session, "pages")}
<h1>Your pages</h1>
${result ? `${alert(result.error ? "error" : "ok", esc(result.text))}\n` : ""}${query.has("joined") || query.has("offer") ? await landingNotice(token, session, env, query) : await wayNotices(token, session, env)}${body}
${older}`,
    200,
    [],
    SAME_ORIGIN_POSTS,
    "wide",
  );
}

// What /keys says after a make or a revoke: only these words, chosen by a fixed key. Never a key.
const KEY_RESULTS: Record<string, { text: string; error: boolean }> = {
  revoked: { text: "The key was revoked. An agent that uses it is refused from now on.", error: false },
  full: { text: "You already have 5 keys in use. Revoke one first, then make another.", error: true },
  name: { text: "Nothing was made: a key's name is 1 to 64 letters, digits, spaces or punctuation (no accents or emoji).", error: true },
  refused: { text: "Nothing was changed: that key is not among yours.", error: true },
  held: { text: "Nothing was made: a way was added to this account because its address matched less than 7 days ago, and this session did not sign in with a way that was here before it. Sign in with an older way to make a key, or wait.", error: true },
};

function keyRow(key: MyKey, session: Session): string {
  const action = key.inUse
    ? `<div class="actions"><form method="post" action="/keys/revoke"><input type="hidden" name="csrf" value="${esc(session.csrf)}">` +
      `<input type="hidden" name="keyId" value="${esc(key.keyId)}"><button type="submit" class="destructive sm">${icon("ban")}Revoke</button></form></div>`
    : "";
  return `<div class="key">
<div class="grow"><p class="name"><strong>${esc(key.name)}</strong> <span class="badge${key.inUse ? "" : " secondary"}">${key.inUse ? "In use" : "Revoked"}</span></p>
<p class="note">Made ${when(key.createdAt)}.</p></div>
${action}</div>`;
}

const makeForm = (session: Session) =>
  `<form method="post" action="/keys" class="make">
<input type="hidden" name="csrf" value="${esc(session.csrf)}">
<label>Name <input type="text" name="name" maxlength="64" required placeholder="laptop"></label>
<button type="submit">${icon("key-round")}Make a key</button>
</form>`;

// What /keys says after an agent is revoked (only with the flag on): fixed words, chosen by a fixed key.
const AGENT_RESULTS: Record<string, { text: string; error: boolean }> = {
  "agent-revoked": { text: "The agent was revoked. It may keep working for up to about a minute, then it is refused.", error: false },
  "agent-refused": { text: "Nothing was changed: that agent is not among yours.", error: true },
  "agent-failed": { text: "Nothing was changed: the agents could not be reached just now. Please try again.", error: true },
};

function agentRow(agent: MyAgent, session: Session): string {
  return `<div class="key">
<div class="grow"><p class="name"><strong>${esc(agent.name)}</strong> <span class="badge outline">Allowed</span></p>
<p class="note">Allowed ${when(agent.allowedAt)}.</p></div>
<div class="actions"><form method="post" action="/keys/agents/revoke"><input type="hidden" name="csrf" value="${esc(session.csrf)}">` +
    `<input type="hidden" name="agentId" value="${esc(agent.agentId)}"><button type="submit" class="destructive sm">${icon("ban")}Revoke</button></form></div></div>`;
}

/** The section "Agents you allowed": only while the flag is on. A KV that does not answer costs this section only. */
async function agentsSection(token: string, session: Session, env: Env, done: string | null): Promise<string> {
  const result = done !== null && Object.hasOwn(AGENT_RESULTS, done) ? AGENT_RESULTS[done]! : null;
  const listed = await listMyAgents({ token }, { ...personContext(env), grants: agentGrants(env) });
  const body = !listed.ok
    ? alert("error", "The agents you allowed could not be loaded just now. Your keys above are not affected. Please try again in a moment.")
    : listed.value.agents.length === 0
      ? `<p class="note">${icon("bot")}You have not allowed an agent yet.</p>`
      : `<div class="list">\n${listed.value.agents.map((agent) => agentRow(agent, session)).join("\n")}\n</div>`;
  return `
<h2>Agents you allowed</h2>
<p>An agent you allow can publish, read, change and take down your pages, until you revoke it or it goes unused for 30 days. A revoked agent can keep working for up to about a minute.</p>
${result ? `${alert(result.error ? "error" : "ok", esc(result.text))}\n` : ""}${body}`;
}

async function keys(request: Request, session: Session, token: string, env: Env): Promise<Response> {
  const done = new URL(request.url).searchParams.get("done");
  const result = done !== null && Object.hasOwn(KEY_RESULTS, done) ? KEY_RESULTS[done]! : null;
  const listed = await listMyKeys({ token }, personContext(env));
  const mine = listed.ok ? listed.value : { keys: [], inUse: 0, max: 5 };
  const full = mine.inUse >= mine.max;
  // With the flag off the page is as it was before agents existed: no KV is read and nothing here changes.
  const agents = (await isOauthEnabled(env)) ? await agentsSection(token, session, env, done) : null;
  const heading = agents === null ? "Your keys" : "Keys and agents";
  return html(
    heading,
    `${top(session, "keys")}
<h1>${heading}</h1>
<p>A key lets an agent publish pages as you. Make one for each agent, and revoke it when you stop using that agent. You may have ${mine.max} in use at once.</p>
${result ? `${alert(result.error ? "error" : "ok", esc(result.text))}\n` : ""}${await wayNotices(token, session, env)}${
      full ? `<p class="note">You have ${mine.max} keys in use, the most allowed. Revoke one to make another.</p>` : `<div class="panel">${makeForm(session)}</div>`
    }
<h2>Keys</h2>
${mine.keys.length === 0 ? `<p class="note">${icon("key-round")}You have not made a key yet.</p>` : `<div class="list">\n${mine.keys.map((key) => keyRow(key, session)).join("\n")}\n</div>`}${agents ?? ""}`,
    200,
    [],
    SAME_ORIGIN_POSTS,
    "medium",
  );
}

/** The address of this service's MCP endpoint: the app's own origin, where /mcp answers for a personal key. */
const mcpAddress = (env: Env) => `${new URL(env.APP_ORIGIN!).origin}/mcp`;

/** The answer to the make form: the key, once, with the two ways to connect an agent. The only place it is ever written. */
function shownKey(name: string, key: string, session: Session, env: Env): Response {
  const address = mcpAddress(env);
  return html(
    "Your new key",
    `${top(session, "keys")}
<h1>Your new key</h1>
${alert("ok", `Key <strong>${esc(name)}</strong> is made. Copy it now: it is shown this once and cannot be shown again. Do not reload this page.`)}
<pre>${esc(key)}</pre>
<h2>Connect Claude Code</h2>
<p>Run this once in your terminal:</p>
<pre>claude mcp add --transport http speck ${esc(address)} --header "Authorization: Bearer ${esc(key)}"</pre>
<h2>Connect Claude on the web, desktop or phone</h2>
<ol>
<li>Open Customize, then Connectors, then Add custom connector.</li>
<li>URL: <code>${esc(address)}</code></li>
<li>Sign-in: choose <strong>API key</strong>, sent as <strong>Authorization: Bearer</strong>, and paste the key above.</li>
</ol>
<p>Then ask your agent to publish a page. It will appear in <a href="/pages">Your pages</a>.</p>
<p><a class="button outline" href="/keys">Back to your keys</a></p>`,
    200,
    [],
    SAME_ORIGIN_POSTS,
    "medium",
  );
}

export function personContext(env: Env): PersonContext {
  return { store: artifactStore(env), now: new Date(), viewBase: new URL(env.VIEW_BASE), houseGithubId: env.HOUSE_GITHUB_ID, fetcher: imageFetcher() };
}

/** A form post of this app: the exact origin, a form body, a size bound. Null if any is wrong. */
export async function formOf(request: Request, env: Env): Promise<URLSearchParams | null> {
  if (request.headers.get("origin") !== new URL(env.APP_ORIGIN!).origin) return null;
  if (!(request.headers.get("content-type") ?? "").toLowerCase().startsWith("application/x-www-form-urlencoded")) return null;
  const body = await readBody(request);
  return body === null || body.length > MAX_FORM_BYTES ? null : new URLSearchParams(body);
}

async function changePage(request: Request, env: Env, putBack: boolean): Promise<Response> {
  const refused = () => html("Refused", "<h1>Refused</h1>\n<p>That request was not accepted. Nothing was changed.</p>", 403);
  const form = await formOf(request, env);
  const token = cookieOf(request, SESSION);
  if (form === null || token === null) return refused();
  const input = { token, csrf: form.get("csrf"), artifactId: form.get("artifactId"), takedownId: form.get("takedownId") };
  const context = personContext(env);
  const result = putBack ? await putBackMyPage(input, context) : await takeDownMyPage(input, context);
  if (result.ok) return redirect(`/pages?done=${putBack ? "up" : "down"}`);
  if (result.error.code === "unauthorized") return refused();
  if (result.error.code === "not_found") return redirect("/pages?done=refused");
  if (result.error.code === "taken_down_by_founder") return redirect("/pages?done=founder");
  if (result.error.code === "conflict") return redirect("/pages?done=stale");
  return redirect("/pages?done=refused");
}

export const refusedPage = () => html("Refused", "<h1>Refused</h1>\n<p>That request was not accepted. Nothing was changed.</p>", 403);

async function makeKey(request: Request, env: Env): Promise<Response> {
  const form = await formOf(request, env);
  const token = cookieOf(request, SESSION);
  if (form === null || token === null) return refusedPage();
  const context = personContext(env);
  const session = await readSession({ token }, context);
  const made = await makeMyKey({ token, csrf: form.get("csrf"), name: form.get("name") }, context);
  if (!made.ok) {
    if (made.error.code === "unauthorized") return refusedPage();
    if (made.error.code === "held") return redirect("/keys?done=held");
    return redirect(made.error.code === "conflict" ? "/keys?done=full" : "/keys?done=name");
  }
  if (!session.ok) return refusedPage();
  // The key is in this body and nowhere else: not a redirect, not a cookie, not a log line. The page is no-store.
  return shownKey(String(form.get("name")), made.value.key, await withProfiles(session.value, env), env);
}

async function revokeKey(request: Request, env: Env): Promise<Response> {
  const form = await formOf(request, env);
  const token = cookieOf(request, SESSION);
  if (form === null || token === null) return refusedPage();
  const result = await revokeMyKey({ token, csrf: form.get("csrf"), keyId: form.get("keyId") }, personContext(env));
  if (result.ok) return redirect("/keys?done=revoked");
  if (result.error.code === "unauthorized") return refusedPage();
  return redirect("/keys?done=refused");
}

async function revokeAgent(request: Request, env: Env): Promise<Response> {
  const form = await formOf(request, env);
  const token = cookieOf(request, SESSION);
  if (form === null || token === null) return refusedPage();
  const result = await revokeMyAgent({ token, csrf: form.get("csrf"), agentId: form.get("agentId") }, { ...personContext(env), grants: agentGrants(env) });
  if (result.ok) return redirect("/keys?done=agent-revoked");
  if (result.error.code === "unauthorized") return refusedPage();
  return redirect(result.error.code === "unavailable" ? "/keys?done=agent-failed" : "/keys?done=agent-refused");
}

export const notSetUp = () => html("Sign-in is not set up", "<h1>Sign-in is not set up</h1>\n<p>Sign-in is not set up on this service yet.</p>", 503);
export const notFound = () => html("Not found", "<h1>Not found</h1>\n<p>There is nothing at this address.</p>", 404);

/** The nonce of a sign-in: derived from the state cookie's value, so that it is bound to this browser and needs no cookie of its own. */
export const nonceOf = (state: string) => sha256Hex(`nonce:${state}`);

async function startSignIn(request: Request, env: Env, provider: SignInProvider): Promise<Response> {
  if (!provider.ready(env)) return notSetUp();
  const state = randomHex();
  // A plain sign-in ends any half-made attempt to add a way (T-0091): its binding must not turn this one into one.
  return redirect(provider.authorizeUrl(env, { state, nonce: await nonceOf(state) }).toString(), [stateCookie(state), ...(cookieOf(request, LINK) !== null ? [noLink()] : [])], 302);
}

async function finishSignIn(request: Request, env: Env, provider: SignInProvider): Promise<Response> {
  if (!provider.ready(env)) return notSetUp();
  // The browser began an attempt to add a way to a signed-in account: the binding cookie says so (Account, T-0091).
  // Without it this is a plain sign-in, which adds no identity to any account.
  if (cookieOf(request, LINK) !== null) return finishAddWay(request, env, provider);
  const query = new URL(request.url).searchParams;
  const sent = cookieOf(request, STATE);
  const given = query.get("state");
  const code = query.get("code");
  // The browser always leaves with the state cookie gone (one use) and without the code in its address.
  const to = (reason: string, cookies: string[] = []) => redirect(`/?signin=${reason}`, [noState(), ...cookies]);
  if (sent === null || given === null || sent.length !== 64 || !same(sent, given)) return to("failed");
  if (query.get("error") !== null || !provider.isCode(code)) return to("failed");
  const person = await provider.person(env, { code, nonce: await nonceOf(sent) });
  if (person === "unreachable") return to(provider.id === "github" ? "unreachable" : `unreachable-${provider.id}`);
  if (person === "refused") return to("failed");
  // The joining rule's flag is read only when there is an address to join by (adapter-level, as every flag: AP-009).
  const emailJoin = person.email !== undefined && (await isGuestFlagEnabled(env, "sign-in-email-join"));
  // The picture address is the app's to keep, not a field of the sign-in: the core's sign-in never sees it.
  const { picture, ...who } = person;
  const step = await signInOrAsk(
    { provider: provider.id, ...who },
    { ...context(env), emailMatchKey: env.EMAIL_MATCH_KEY, emailJoin, houseGithubId: env.HOUSE_GITHUB_ID },
  );
  if (!step.ok) return to(step.error.code === "unauthorized" ? "suspended" : "failed");
  // R-0012 Amendment 2: the identity matches one account, so nothing is joined or made until the person answers. No session.
  if ("question" in step.value) return joinQuestionPage(step.value.question, [noState(), joinCookie(step.value.question.token)]);
  // The identity exists now (it signed in): its picture address is kept for a later "Use the picture" (R-0017, T-0102).
  await keepPicture(env, provider.id, { subject: who.subject, ...(picture === undefined ? {} : { picture }) });
  return await signedInPage(request, env, step.value.signedIn);
}

/**
 * The page that signs the person in: not a redirect. With SameSite=Strict, a redirect that ends a navigation begun on
 * github.com (GitHub's Authorize page, the first sign-in) is sent without the session cookie. A page answers instead, sets the
 * cookie, and hands over to /pages by a refresh that this app's own document starts, so the cookie is sent. No script. The page
 * is no-store and no-referrer, and the code is single-use, so it leaves the address at the refresh.
 * An agent that began signing in (R-0011 §5 step 4) is handed back to /authorize instead, with the query it kept;
 * /authorize checks it again from the start. With no such cookie this is exactly the page above.
 */
async function signedInPage(request: Request, env: Env, signedIn: SignedIn, extra: string[] = []): Promise<Response> {
  const resuming = cookieOf(request, AUTHORIZE) !== null && (await isOauthEnabled(env));
  // A5: after a join by address, the page landed on says so once; after rule 4, it offers to make the two accounts one.
  const landing = signedIn.joined ? "/pages?joined=1" : signedIn.offer !== null ? `/pages?offer=${signedIn.offer}` : "/pages";
  const target = resuming ? (resumeTarget(request) ?? landing) : landing;
  return html(
    "Signing you in",
    `<h1>Signed in</h1>\n<p><a class="button" href="${esc(target)}">Continue</a></p>`,
    200,
    [noState(), ...extra, sessionCookie(signedIn.token), ...(resuming ? [noAuthorize()] : [])],
    `<meta http-equiv="refresh" content="0;url=${esc(target)}">`,
  );
}

/** The small page that asks before an identity joins an account with the same verified address (R-0012 Amendment 2). */
function joinQuestionPage(question: JoinQuestion, cookies: string[]): Response {
  const named = (ids: readonly string[]) => ids.map((id) => (Object.hasOwn(PROVIDER_LABELS, id) ? PROVIDER_LABELS[id as keyof typeof PROVIDER_LABELS] : "another provider")).join(" and ");
  const now = named([question.provider]);
  const existing = named(question.existing);
  return html(
    "Is this your account?",
    `<h1>Is this your account?</h1>
<p>You signed in with ${esc(now)}. An account here already signs in with ${esc(existing)}, and it has the same verified email address as this ${esc(now)} sign-in.</p>
<p>If both are yours, use that account: ${esc(now)} will open it, with its pages and keys. If you are not sure, or it is not yours, keep them separate.</p>
<form method="post" action="/auth/join" class="list"><input type="hidden" name="csrf" value="${esc(question.csrf)}">
<button type="submit" name="answer" value="yes">Yes, this is me: use that account</button>
<button type="submit" name="answer" value="no" class="outline">No, keep them separate</button>
</form>
<p class="note">Nothing has been joined or made yet. This question closes in ${Math.round(JOIN_QUESTION_SECONDS / 60)} minutes; if you leave without answering, you will be asked again the next time you sign in.</p>`,
    200,
    cookies,
    SAME_ORIGIN_POSTS,
  );
}

/** The answer to the question: the form post, from the browser that holds the secret, with the form token and the exact Origin. */
async function joinAnswer(request: Request, env: Env): Promise<Response> {
  const form = await formOf(request, env);
  const token = cookieOf(request, JOIN);
  if (form === null || token === null) return refusedPage();
  const emailJoin = await isGuestFlagEnabled(env, "sign-in-email-join");
  const answered = await answerJoin(
    { token, csrf: form.get("csrf"), answer: form.get("answer") },
    { ...context(env), emailMatchKey: env.EMAIL_MATCH_KEY, emailJoin, houseGithubId: env.HOUSE_GITHUB_ID },
  );
  if (!answered.ok) {
    const code = answered.error.code;
    if (code === "invalid_request") return refusedPage();
    const gone = code === "conflict" ? "That account has changed since you were asked, so nothing was joined or made." : "This question has expired, or was already answered, or was not asked in this browser. Nothing was joined or made.";
    return html("This question is closed", `<h1>This question is closed</h1>\n${alert("error", esc(gone))}\n<p><a class="button" href="/">Sign in again</a></p>`, 400, [noJoin()]);
  }
  return await signedInPage(request, env, answered.value, [noJoin()]);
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

// --- The Allow page (R-0011 §5, T-0072): only while the flag spectral-oauth-connectors is on ---------------------
// Everything a client says (its name, the domain of its document, the host of its redirect address) is a stranger's
// text: it goes through `esc`, is cut to a length, and is shown, never used as markup or as an address. The one
// address the browser is sent to is the library's own `redirectTo`, made only after it checked the client and that
// exact redirect address. Nothing here is logged: not the query, the handle, the code or the grant.

/** The authorize query kept in the cookie, or null: absent, not what we wrote, or too long. Always plain ASCII. */
function resumeQuery(request: Request): string | null {
  const raw = cookieOf(request, AUTHORIZE);
  if (raw === null || raw.length > 2048 || !/^[A-Za-z0-9_-]+$/.test(raw)) return null;
  let text: string;
  try {
    text = atob(raw.replaceAll("-", "+").replaceAll("_", "/"));
  } catch {
    return null;
  }
  return text.length >= 1 && text.length <= MAX_AUTHORIZE_QUERY && /^[!-~]+$/.test(text) ? text : null;
}

/** Where sign-in hands back to: `/authorize` on this host with the kept query, whatever the cookie says. Else null. */
const resumeTarget = (request: Request): string | null => {
  const query = resumeQuery(request);
  return query === null ? null : `/authorize?${query}`;
};

const cut = (value: string, max: number) => (value.length > max ? `${value.slice(0, max)}...` : value);

/** The error page of /authorize: our own words, and nothing from the request but what the library calls wire-safe. */
const authorizeError = (note: string, status = 400, cookies: string[] = []) =>
  html("This cannot be allowed", `<h1>This cannot be allowed</h1>\n${alert("error", esc(note))}\n<p class="note">Nothing was changed. Start again from your agent.</p>`, status, cookies);

/**
 * An error of the library's helpers: always our page, never a redirect. Anyone can publish a client document that
 * names any address, so sending a failed request "back to the client" would let a link to this host lead a person
 * to a stranger's site with no sign-in and no click (RFC 9700 section 4.11.2).
 */
function authorizeFailure(error: unknown): Response {
  if (error instanceof AuthorizationError) return authorizeError(cut(error.description, 200));
  if (error instanceof CimdFetchError) return authorizeError("This agent could not be checked: its description could not be fetched.");
  throw error;
}

/** "Who asks": the domain that serves the client's document first, then the name it gives itself. */
function whoAsks(details: ConsentDescription): string {
  const name = esc(cut(details.clientName, AGENT_NAME_MAX));
  return details.clientDomain !== undefined
    ? `<p>An agent from <strong>${esc(cut(details.clientDomain, 253))}</strong>, which calls itself <strong>${name}</strong>.</p>`
    : `<p>An agent that calls itself <strong>${name}</strong>. This name is not verified.</p>`;
}

/** The page that carries the session cookie across a cross-site hop: no script, one refresh to the same request. */
export function hopPage(url: URL): Response {
  const next = new URL(url);
  next.searchParams.set(HOP, "1");
  const to = esc(next.pathname + next.search);
  return html("One moment", `<h1>One moment</h1>\n<p><a class="button" href="${to}">Continue</a></p>`, 200, [], `<meta http-equiv="refresh" content="0;url=${to}">`);
}

async function authorize(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const session = await sessionOf(request, env);
  const site = request.headers.get("sec-fetch-site");
  // A page of another site sent the browser here, so a `SameSite=Strict` session cookie was not sent. Our own
  // document asks again, and that request carries it. A browser that sends no `Sec-Fetch-Site` gets one hop only.
  if (session === null && !url.searchParams.has(HOP) && site !== "same-origin" && site !== "none") return hopPage(url);
  const params = new URLSearchParams(url.search);
  params.delete(HOP);
  const query = params.toString();
  const api = authorizationServer(env).getOAuthApi(env);
  let details: ConsentDescription;
  let authRequest: AuthRequest;
  try {
    // On the configured origin: the library compares origins, and the address of a loopback test is `http`.
    authRequest = await api.parseAuthRequest(new Request(new URL(`/authorize?${query}`, new URL(env.APP_ORIGIN!).origin)));
    details = await api.describeConsent(authRequest);
  } catch (error) {
    return authorizeFailure(error);
  }
  if (session === null) {
    // Nothing is written to KV before sign-in: the query waits in the browser, and is checked again when it returns.
    if (query.length > MAX_AUTHORIZE_QUERY) return authorizeError("This request is too large.");
    return html(
      "Sign in to continue",
      `<h1>Sign in to continue</h1>\n${whoAsks(details)}\n<p>Sign in to let it publish as you.</p>\n${await signInButtons(env)}`,
      200,
      [authorizeCookie(query)],
    );
  }
  const consent = await api.beginConsent(authRequest);
  const loopback = details.redirectIsLoopback
    ? `${alert("error", "<strong>This sends access to a program on your computer.</strong> Continue only if you just started connecting from it.")}\n`
    : "";
  const page = html(
    "Allow an agent?",
    `<h1>Allow this agent?</h1>
${whoAsks(details)}
<p>It will publish pages as <strong>${esc(session.name)}</strong>. After you press Allow, access is sent to <strong>${esc(cut(details.redirectHost, 253))}</strong>.</p>
${loopback}<p>It can publish pages, and read, change and take down your pages. It can never see your keys, your sign-in or other people's pages.</p>
<p class="note">You can stop it at any time under "Agents you allowed" on <a href="/keys">Keys</a>. An agent that goes unused for 30 days is stopped.</p>
<form method="post" action="/authorize">
<input type="hidden" name="csrf" value="${esc(session.csrf)}"><input type="hidden" name="handle" value="${esc(consent.handle)}">
<p class="actions"><button type="submit" name="decision" value="approve">Allow</button> <button type="submit" name="decision" value="deny" class="outline">Deny</button></p>
</form>`,
    200,
    consent.headers.getSetCookie(),
    SAME_ORIGIN_POSTS,
  );
  // The library's own header, beside ours (ours already forbids framing and caching): one policy, not two.
  const frame = consent.headers.get("x-frame-options");
  if (frame !== null) page.headers.set("X-Frame-Options", frame);
  return page;
}

/**
 * Back to the client. Not a redirect: the app's policy has `form-action 'self'`, which a browser may apply to the
 * redirect after a form is posted (review correction 7c). A page of ours answers and refreshes to the address, which
 * is the library's, checked against the client's document; the policy stays as it is.
 */
function backToClient(to: string, cookies: string[]): Response {
  if (!/^https?:\/\//i.test(to)) return authorizeError("The agent's address cannot be used.", 400, cookies);
  const address = esc(to);
  return html(
    "Back to your agent",
    `<h1>Back to your agent</h1>\n<p><a class="button" href="${address}">Continue</a></p>`,
    200,
    cookies,
    `<meta http-equiv="refresh" content="0;url=${address}">`,
  );
}

async function decide(request: Request, env: Env): Promise<Response> {
  const form = await formOf(request, env);
  const token = cookieOf(request, SESSION);
  if (form === null || token === null) return refusedPage();
  const context = personContext(env);
  const session = await readFormSession({ token, csrf: form.get("csrf") }, context);
  const handle = form.get("handle");
  const decision = form.get("decision");
  if (!session.ok || handle === null || handle === "" || handle.length > 200 || (decision !== "approve" && decision !== "deny")) return refusedPage();
  // An allowed agent outlives this session and its way: a session inside the hold of a join by address may not allow one (T-0094).
  if (decision === "approve" && session.value.held) return authorizeError("Nothing was allowed: a way was added to this account because its address matched less than 7 days ago, and this session did not sign in with a way that was here before it. Sign in with an older way to allow an agent, or wait.", 403, []);
  const api = authorizationServer(env).getOAuthApi(env);
  // The library reads its own binding cookie from the request: that is what ties the handle to this browser.
  const library = new Request(new URL("/authorize", new URL(env.APP_ORIGIN!).origin), { method: "POST", headers: { cookie: request.headers.get("cookie") ?? "" } });
  try {
    if (decision === "deny") {
      const denied = await api.denyConsent(library, handle);
      return backToClient(denied.redirectTo, denied.headers.getSetCookie());
    }
    // The request allowed is the one stored when the page was shown, never one rebuilt from this form.
    const approved = await api.approveConsent(library, handle, { scope: [] });
    const cookies = approved.headers.getSetCookie();
    const may = await mayAllowAgent(
      { accountId: session.value.accountId, clientId: approved.request.clientId },
      { store: context.store, now: context.now, grants: agentGrants(env) },
    );
    if (!may.ok) return authorizeError("Nothing was allowed: the agents could not be checked just now. Please try again.", 503, cookies);
    if (!may.value.allowed) {
      return may.value.reason === "limit"
        ? authorizeError(
            "You already allow 10 agents, the most at once. Revoke one under \"Agents you allowed\" on Keys, then try again. An agent that was allowed a moment ago and never finished connecting can count for up to 10 minutes.",
            409,
            cookies,
          )
        : authorizeError("This account cannot allow an agent.", 403, cookies);
    }
    const details = await api.describeConsent(approved.request);
    const clientName = details.clientName.trim().slice(0, AGENT_NAME_MAX);
    const { redirectTo } = await api.completeAuthorization({
      request: approved.request,
      userId: session.value.accountId,
      metadata: { clientName },
      scope: approved.request.scope,
      // The allowed agent's name travels with the grant (a later task reads it); an agent with no name leaves it empty.
      props: clientName === "" ? {} : { clientName },
      // A reconnect replaces this account's earlier grants of this client (review correction 6), as the rule decided.
      revokeExistingGrants: true,
    });
    return backToClient(redirectTo, cookies);
  } catch (error) {
    // An expired, used or foreign page, or an agent that can no longer be checked: our page, and no grant.
    if (error instanceof AuthorizationError) return authorizeError("This page has expired, was already used, or was opened in another browser.");
    return authorizeFailure(error);
  }
}

export async function handleApp(request: Request, env: Env): Promise<Response> {
  try {
    const { pathname } = new URL(request.url);
    const route = `${request.method} ${pathname}`;
    // T-0107: the React app. Null: not its address: then this is an unknown route.
    const react = await handleReact(request, env);
    if (react) return react;
    if (route === "GET /app.css") return respond(STYLE, 200, "text/css; charset=utf-8");
    if (route === "GET /") return (await sessionOf(request, env)) ? redirect("/pages") : await home(request, env);
    const auth = /^GET \/auth\/([a-z]+)(\/callback)?$/.exec(route);
    const provider = auth ? providerFor(auth[1]!) : undefined;
    if (auth && provider) return auth[2] ? await finishSignIn(request, env, provider) : await startSignIn(request, env, provider);
    if (route === "GET /pages") {
      const session = await sessionOf(request, env);
      return session ? await pages(request, session, cookieOf(request, SESSION)!, env) : redirect("/");
    }
    if (route === "GET /keys") {
      const session = await sessionOf(request, env);
      return session ? await keys(request, session, cookieOf(request, SESSION)!, env) : redirect("/");
    }
    if (route === "GET /account") {
      const session = await sessionOf(request, env);
      return session ? await account(request, session, cookieOf(request, SESSION)!, env) : redirect("/");
    }
    const adding = /^POST \/account\/add\/([a-z]+)$/.exec(route);
    if (adding && providerFor(adding[1]!)) return await startAdd(request, env, providerFor(adding[1]!)!);
    if (route === "POST /account/remove") return await removeRequest(request, env);
    if (route === "POST /account/matching") return await matchingRequest(request, env);
    if (route === "POST /account/dismiss") return await dismissRequest(request, env);
    // R-0017: the display name, only while the flag is on for this person; off, this is an unknown route (decided in the handler, which knows who asked).
    if (route === "POST /account/profile/name") return await profileNameRequest(request, env);
    // R-0017, T-0102: the picture, the same way. Each decides in its handler whether the flag is on for the person who asked.
    const picturing = /^POST \/account\/profile\/picture\/from\/([a-z]+)$/.exec(route);
    if (picturing) return await profilePictureFromRequest(request, env, picturing[1]!);
    if (route === "POST /account/profile/picture/remove") return await profilePictureRemoveRequest(request, env);
    const picture = /^GET \/account\/picture\/([0-9a-z]{1,64})$/.exec(route);
    if (picture) return await pictureRequest(request, env, picture[1]!);
    if (route === "POST /keys") return await makeKey(request, env);
    if (route === "POST /keys/revoke") return await revokeKey(request, env);
    // R-0011: revoking an allowed agent exists only while the flag is on; off, this is an unknown route.
    if (route === "POST /keys/agents/revoke" && (await isOauthEnabled(env))) return await revokeAgent(request, env);
    if (route === "POST /pages/take-down") return await changePage(request, env, false);
    if (route === "POST /pages/put-back") return await changePage(request, env, true);
    if (route === "POST /auth/sign-out") return await signOutRequest(request, env);
    if (route === "POST /auth/join") return await joinAnswer(request, env);
    // R-0011: the Allow page, only while the flag is on; off, these are unknown routes and nothing is read or written.
    if (route === "GET /authorize" && (await isOauthEnabled(env))) return await authorize(request, env);
    if (route === "POST /authorize" && (await isOauthEnabled(env))) return await decide(request, env);
    return notFound();
  } catch {
    // Nothing from the error or the request (which carries the cookie) is logged.
    logEvent("error", 500, "api_request");
    return html("Something went wrong", "<h1>Something went wrong</h1>\n<p>Please try again.</p>", 500);
  }
}
