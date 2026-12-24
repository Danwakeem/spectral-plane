// The app at https://app.speck.page: sign in with GitHub, a session, and pages written by this Worker (R-0010
// §6.2 and §6.3, T-0063). A third adapter beside http.ts and mcp.ts: it parses, calls a capability, and renders
// (AP-009). It answers only on APP_ORIGIN's host; anywhere else these paths are unknown routes.
//
// No script anywhere and no framework: every value put in a page goes through `esc`. The cookie routes never read
// `Authorization`, and /v1 and /mcp never read a cookie. Nothing here is logged: not the code, the state, the
// access token, the session or the client secret.
import { AuthorizationError, CimdFetchError, type AuthRequest, type ConsentDescription } from "@cloudflare/workers-oauth-provider";
import {
  acceptInvite,
  AGENT_NAME_MAX,
  ANYONE,
  declineInvite,
  INVITE_PUBLIC_SENTENCE,
  INVITE_SECRET,
  readInvite,
  setDisplayName,
  mayAllowAgent, allowSpaces, setAllowedAgentDefaultSpace, type AllowSpaces,
  readFormSession,
  PROVIDER_LABELS,
  JOIN_QUESTION_SECONDS,
  answerJoin,
  normalHost,
  readSession,
  renewSession,
  same,
  signInOrAsk,
  signOut,
  SESSION_SECONDS,
  sha256Hex,
  type JoinQuestion,
  type PersonContext,
  type SignedIn,
  type Session,
} from "@spectral/core";
import { logEvent } from "@spectral/core/log";
import { note } from "./abuse";
import { recheckChats } from "./agent";
import { readBody } from "./context";
import type { Env } from "./env";
import { google } from "./google";
import { GITHUB_MARK, GOOGLE_G, icon } from "./icons";
import { agentGrants, authorizationServer, grantIdOfCode } from "./oauth";
import { providerFor, type SignInProvider } from "./providers";
import { STYLE } from "./app-style";
import { pictureRequest, finishAddWay, LINK, noLink, startAdd } from "./account";
import { artifactStore } from "./store";
import { keepPicture } from "./profile";
import { imageFetcher } from "./fetch-image";
import { ASSISTANT_VIEW, COMMENT_VIEW, handleReact, OPEN_VIEW, SPACE_VIEW } from "./app-react";
import { ICON_LINKS } from "./favicon";
import { skeletonFor } from "./skeleton";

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

/** An invite's address: `/invite/` and the one secret shape (R-0020 §10). The hop, the pages and the resume all use this one pattern. */
export const INVITE_ADDRESS = new RegExp(`^/invite/${INVITE_SECRET.source.slice(1, -1)}$`);

/** The paths that belong to /v1, /mcp and /healthz on every host, whatever the host. */
export const isApiPath = (pathname: string) => pathname === "/healthz" || pathname === "/mcp" || pathname.startsWith("/v1/") || pathname === "/v1";

export { isAppHost } from "./host";
import { withLook } from "./look";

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

/** `medium` is the page that shows a key (no card around the whole page); the default is one narrow card. */
export const html = (title: string, main: string, status = 200, cookies: string[] = [], head = "", layout: "narrow" | "medium" | "wait" = "narrow") =>
  respond(
    `<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">${head}` +
      `<title>${esc(title)}</title>${ICON_LINKS}<link rel="stylesheet" href="/app.css"></head><body>\n<main${layout === "narrow" ? "" : ` class="${layout}"`}>\n${main}\n</main></body></html>\n`,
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
export const authorizeCookie = (query: string) => cookie(AUTHORIZE, btoa(query).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", ""), AUTHORIZE_SECONDS, "Lax");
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

export function sessionOf(request: Request, env: Env): Promise<Session | null> {
  // Read once for a request: the rate limit asks first (rate-limit.ts), the route after it.
  let found = sessions.get(request);
  if (!found) sessions.set(request, (found = findSession(request, env)));
  return found;
}

const sessions = new WeakMap<Request, Promise<Session | null>>();

async function findSession(request: Request, env: Env): Promise<Session | null> {
  const token = cookieOf(request, SESSION);
  if (token === null) return null;
  const session = await readSession({ token }, context(env));
  return session.ok ? session.value : null;
}

export const randomHex = () => Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, "0")).join("");

const SIGN_IN_NOTES: Record<string, string> = {
  failed: "Sign-in did not complete. Nothing was changed. Please try again.",
  "way-removed": "You removed the way you signed in by, so this browser was signed out too. Sign in again with a way you still have.",
  suspended: "This account is suspended, so it cannot sign in.",
  unreachable: "GitHub did not answer. Please try again in a moment.",
  "unreachable-google": "Google did not answer. Please try again in a moment.",
};

// The Google button (R-0012 §6, T-0089, T-0090): Google's own "G" (icons.ts) and its wording. It shows only while the provider
// is set up; the route answers either way. No script, no style.
async function googleButton(env: Env): Promise<string> {
  if (!google.ready(env)) return "";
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

/** An alert: its icon says what kind it is, its words come from the caller (escaped there or fixed in code). */
export const alert = (kind: "ok" | "error", inner: string) => `<p class="${kind}">${icon(kind === "ok" ? "circle-check" : "circle-alert")}${inner}</p>`;

export function personContext(env: Env): PersonContext {
  return { store: artifactStore(env), now: new Date(), viewBase: new URL(env.VIEW_BASE), houseGithubId: env.HOUSE_GITHUB_ID, fetcher: imageFetcher(), authorKeySecret: env.EMAIL_MATCH_KEY ?? "" };
}

/** A form post of this app: the exact origin, a form body, a size bound. Null if any is wrong. */
export async function formOf(request: Request, env: Env): Promise<URLSearchParams | null> {
  if (request.headers.get("origin") !== new URL(env.APP_ORIGIN!).origin) return null;
  if (!(request.headers.get("content-type") ?? "").toLowerCase().startsWith("application/x-www-form-urlencoded")) return null;
  const body = await readBody(request);
  return body === null || body.length > MAX_FORM_BYTES ? null : new URLSearchParams(body);
}

export const refusedPage = () => html("Refused", "<h1>Refused</h1>\n<p>That request was not accepted. Nothing was changed.</p>", 403);

// --- Inviting a person to a page (T-0168, R-0020 §10, R-0024 I2) ----------------------------------------------------------------
// The secret of a link is in the one answer of `POST /_api/pages/access/invite` (app-react.ts, T-0181) and in the address the invited person opens, and nowhere else: not a redirect (but the
// resume to the address itself), not a log line, not a cookie other than the resume's. Every page here is `no-store`. The pages that carry the secret in their
// address or their form send the origin and no path as the referrer (`INVITE_POSTS`), so a request they make never carries the secret in a `Referer`.

/** The referrer policy of a page whose address or form holds a secret: the exact origin to this site (a form post must send its `Origin`), no path, nothing to others. */
const INVITE_POSTS = `<meta name="referrer" content="strict-origin">`;

const GONE_WORDS = "This invite link can't be used. Ask the person who sent it for a new one.";
/** The one page for a link that cannot be used, whatever the reason: the same bytes every time. */
const unusablePage = () => html("This invite link can't be used", `<h1>This invite link can't be used</h1>\n<p>${esc(GONE_WORDS)}</p>\n<p><a class="button outline" href="/pages">Go to your pages</a></p>`, 200, [], INVITE_POSTS);

/** An invite to a page that is public (T-0175): the sentence in place of Accept, no title, no name. Kept invite, works again once the page is private. */
const publicInvitePage = () =>
  html("This page is public", `<h1>This page is public</h1>\n<p>${esc(INVITE_PUBLIC_SENTENCE)}</p>\n<p><a class="button outline" href="/pages">Go to your pages</a></p>`, 200, [], INVITE_POSTS);

/** A link to a space that cannot be used yet because the space or the person is full (T-0217): said only to someone holding a live link its maker may still make. */
const spaceFullPage = (why: "members" | "spaces") =>
  html(
    "This invite cannot be used yet",
    `<h1>This invite can't be used yet</h1>\n<p>${esc(why === "members" ? "This space has 50 members, the most there can be. Ask an Admin of the space to make room, then use the link again." : "You belong to 20 spaces, the most there can be. Leave one, then use the link again.")}</p>\n<p><a class="button outline" href="/pages">Go to your pages</a></p>`,
    200,
    [],
    INVITE_POSTS,
  );

/** The page of an invite for a signed-in person, from `readInvite`. `note` is one of our own sentences (an error of the name step). */
function offerPage(view: Awaited<ReturnType<typeof readInvite>>, secret: string, session: Session, note = ""): Response {
  if (!view.ok) return unusablePage();
  const v = view.value;
  const who = `<p class="note">Signed in as <strong>${esc(session.displayName ?? session.name)}</strong>.</p>`;
  if (v.kind === "unusable") return unusablePage();
  if (v.kind === "public") return publicInvitePage();
  if (v.kind === "own") {
    return html("Your own invite link", `<h1>This is your own invite link</h1>\n<p>You made it, so there is nothing to accept. Nothing was used: send the link to the person you mean.</p>\n<p><a class="button outline" href="/pages/${esc(v.artifactId)}">Open the page</a></p>`, 200, [], INVITE_POSTS);
  }
  if (v.kind === "already") {
    return html("You already have access", `<h1>You already have access</h1>\n<p>This link would give you no more than you have. Nothing was used.</p>\n<p><a class="button outline" href="/pages/${esc(v.artifactId)}">Open the page</a></p>`, 200, [], INVITE_POSTS);
  }
  if (v.kind === "space_own") {
    return html("Your own invite link", `<h1>This is your own invite link</h1>\n<p>You made it, so there is nothing to accept. Nothing was used: send the link to the person you mean.</p>\n<p><a class="button outline" href="/pages?space=${esc(v.spaceId)}">Open the space</a></p>`, 200, [], INVITE_POSTS);
  }
  if (v.kind === "space_already") {
    return html("You already belong", `<h1>You already belong to this space</h1>\n<p>This link would give you no more than you have in <strong>${esc(cut(v.spaceName, 100))}</strong>. Nothing was used.</p>\n<p><a class="button outline" href="/pages?space=${esc(v.spaceId)}">Open the space</a></p>`, 200, [], INVITE_POSTS);
  }
  if (v.kind === "space_full") return spaceFullPage(v.why);
  if (v.kind === "space_offer") {
    const who_ = v.inviterName === null ? "Someone" : esc(v.inviterName);
    const space = esc(cut(v.spaceName, 100));
    const can = v.role === "admin" ? "manage" : v.role === "contributor" ? "add and change pages in" : "view pages in";
    const csrf_ = `<input type="hidden" name="csrf" value="${esc(session.csrf)}">`;
    if (v.needsName) {
      return html(
        "Choose your name",
        `<h1>Choose the name others will see</h1>\n<p>${who_} invited you to join a space. People in a space see each other's names, so choose yours first.</p>\n${note}<form method="post" action="/invite/${esc(secret)}" class="list">${csrf_}<input type="hidden" name="decision" value="name">
<label for="name">Your name<input type="text" id="name" name="name" maxlength="200" required autocomplete="nickname"></label>
<button type="submit">Continue</button></form>\n${who}`,
        200,
        [],
        INVITE_POSTS,
      );
    }
    const sees_ = v.takesName === null ? "" : `<p>People in this space will see you as <strong>${esc(v.takesName)}</strong>. You can change it in your profile.</p>\n`;
    const raise = v.raises ? `<p>You already belong to this space. Accepting raises your role.</p>\n` : "";
    return html(
      "You are invited",
      `<h1>${who_} invited you to ${can} the space ${space}</h1>\n<p>You would be ${v.role === "admin" ? "an Admin" : v.role === "contributor" ? "a Contributor" : "a Viewer"} of the space.</p>\n${raise}${sees_}${note}<form method="post" action="/invite/${esc(secret)}" class="list">${csrf_}
<button type="submit" name="decision" value="accept">Accept</button>
<button type="submit" name="decision" value="decline" class="outline">No thanks</button></form>\n${who}`,
      200,
      [],
      INVITE_POSTS,
    );
  }
  if (v.kind !== "offer") return unusablePage();
  const inviter = v.inviterName === null ? "Someone" : esc(v.inviterName);
  const title = v.title === "" ? "Untitled" : esc(cut(v.title, 200));
  const what = v.role === "edit" ? "view and change" : "view";
  const csrf = `<input type="hidden" name="csrf" value="${esc(session.csrf)}">`;
  if (v.needsName) {
    return html(
      "Choose your name",
      `<h1>Choose the name others will see</h1>\n<p>${inviter} invited you to ${what} a page. People with access to a page see each other's names, so choose yours first.</p>\n${note}<form method="post" action="/invite/${esc(secret)}" class="list">${csrf}<input type="hidden" name="decision" value="name">
<label for="name">Your name<input type="text" id="name" name="name" maxlength="200" required autocomplete="nickname"></label>
<button type="submit">Continue</button></form>\n${who}`,
      200,
      [],
      INVITE_POSTS,
    );
  }
  const sees = v.takesName === null ? "" : `<p>People with access to this page will see you as <strong>${esc(v.takesName)}</strong>. You can change it in your profile.</p>\n`;
  return html(
    "You are invited",
    `<h1>${inviter} invited you to ${what} the page ${title}</h1>\n${sees}${note}<form method="post" action="/invite/${esc(secret)}" class="list">${csrf}
<button type="submit" name="decision" value="accept">Accept</button>
<button type="submit" name="decision" value="decline" class="outline">No thanks</button></form>\n${who}`,
    200,
    [],
    INVITE_POSTS,
  );
}

/**
 * `GET /invite/<secret>` (the secret is already known to be 64 hex). Signed out, every such address is one page with one sentence: it names no title,
 * person or role, does not touch the store, and keeps the address for after sign-in. Signed in, `readInvite` decides among the pages above. A GET changes nothing.
 */
async function invitePage(request: Request, env: Env, secret: string): Promise<Response> {
  const token = cookieOf(request, SESSION);
  const context = personContext(env);
  const session = token === null ? null : await readSession({ token }, context);
  if (token === null || session === null || !session.ok) {
    return html(
      "Sign in to continue",
      `<h1>Sign in to continue</h1>\n<p>Someone invited you to something on Speck. Sign in to see what it is.</p>\n${await signInButtons(env)}`,
      200,
      [authorizeCookie(`invite=${secret}`)],
    );
  }
  return offerPage(await readInvite({ token, secret }, context), secret, session.value);
}

/** `POST /invite/<secret>`: Accept, No thanks, or the name that comes first. A form post of this app with the form token; never silent, never a link. */
async function inviteAnswer(request: Request, env: Env, secret: string): Promise<Response> {
  const form = await formOf(request, env);
  const token = cookieOf(request, SESSION);
  if (form === null || token === null) return refusedPage();
  const context = personContext(env);
  const csrf = form.get("csrf");
  const decision = form.get("decision");
  const session = await readFormSession({ token, csrf }, context);
  if (!session.ok) return refusedPage();
  if (decision === "accept") {
    const done = await acceptInvite({ token, csrf, secret }, context);
    if (!done.ok) return done.error.code === "not_found" ? unusablePage() : done.error.code === "conflict" ? publicInvitePage() : done.error.code === "limit_reached" ? spaceFullPage(done.error.message.startsWith("You belong") ? "spaces" : "members") : refusedPage();
    // No display name yet: nothing was spent; the invite page asks for the name first, as when it was opened.
    if (done.value.outcome === "needs_name") return offerPage(await readInvite({ token, secret }, context), secret, session.value);
    // A space's link: the person is in; the Location is the space's own address, never the secret.
    if ("spaceId" in done.value) {
      if (done.value.outcome === "joined") return redirect(`/pages?space=${done.value.spaceId}`);
      return offerPage(await readInvite({ token, secret }, context), secret, session.value);
    }
    const to = `/pages/${done.value.artifactId}`;
    if (done.value.outcome === "accepted") return redirect(to);
    return offerPage(await readInvite({ token, secret }, context), secret, session.value);
  }
  if (decision === "decline") {
    const done = await declineInvite({ token, csrf, secret }, context);
    if (!done.ok) return done.error.code === "not_found" ? unusablePage() : refusedPage();
    return html("No thanks", `<h1>Nothing was changed</h1>\n<p>You did not accept, and no access was given.</p>\n<p><a class="button outline" href="/pages">Go to your pages</a></p>`, 200, [], INVITE_POSTS);
  }
  if (decision === "name") {
    const named = await setDisplayName({ token, csrf, name: form.get("name") }, context);
    if (!named.ok && named.error.code === "unauthorized") return refusedPage();
    // The core's own words for a name it refuses; the page is the same offer, drawn again with the new name (or the note) and no redirect: the secret stays out of any Location.
    const fresh = await readFormSession({ token, csrf }, context);
    const note = named.ok ? "" : `${alert("error", esc(named.error.message))}\n`;
    return offerPage(await readInvite({ token, secret }, context), secret, fresh.ok ? fresh.value : session.value, note);
  }
  return refusedPage();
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

async function finishSignIn(request: Request, env: Env, provider: SignInProvider, ctx: ExecutionContext | undefined): Promise<Response> {
  if (!provider.ready(env)) return notSetUp();
  // The browser began an attempt to add a way to a signed-in account: the binding cookie says so (Account, T-0091).
  // Without it this is a plain sign-in, which adds no identity to any account.
  if (cookieOf(request, LINK) !== null) return finishAddWay(request, env, provider);
  const query = new URL(request.url).searchParams;
  const sent = cookieOf(request, STATE);
  const given = query.get("state");
  const code = query.get("code");
  // The browser always leaves with the state cookie gone (one use) and without the code in its address.
  const to = async (reason: string, cookies: string[] = []) => {
    // T-0239: a callback that signs nobody in is a sign to count; a provider that did not answer is not.
    if (!reason.startsWith("unreachable")) await note(env, ctx, { kind: "sign_in_failed", subject: ANYONE });
    return redirect(`/?signin=${reason}`, [noState(), ...cookies]);
  };
  if (sent === null || given === null || sent.length !== 64 || !same(sent, given)) return to("failed");
  if (query.get("error") !== null || !provider.isCode(code)) return to("failed");
  const person = await provider.person(env, { code, nonce: await nonceOf(sent) });
  if (person === "unreachable") return to(provider.id === "github" ? "unreachable" : `unreachable-${provider.id}`);
  if (person === "refused") return to("failed");
  // Joining by address needs an address to join by (R-0012 Amendment 2: the person is asked before anything joins).
  const emailJoin = person.email !== undefined;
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
  const resuming = cookieOf(request, AUTHORIZE) !== null;
  // A5: after a join by address, the page landed on says so once; after rule 4, it offers to make the two accounts one.
  const landing = signedIn.joined ? "/pages?joined=1" : signedIn.offer !== null ? `/pages?offer=${signedIn.offer}` : "/pages";
  const target = resuming ? (resumeTarget(request) ?? landing) : landing;
  return waitingPage("Signing you in", target, [noState(), ...extra, sessionCookie(signedIn.token), ...(resuming ? [noAuthorize()] : [])]);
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
  const emailJoin = true;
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
  const session = await sessionOf(request, env);
  const result = await signOut({ token, csrf: new URLSearchParams(body).get("csrf") }, context(env));
  if (!result.ok) return refused();
  // The session's chat sockets close with it (T-0263).
  if (session) await recheckChats(env, session.accountId);
  return redirect("/", [noSession()]);
}

// --- The Allow page (R-0011 §5, T-0072): ---------------------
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

/**
 * Where sign-in hands back to: `/authorize` on this host with the kept query, whatever the cookie says, or, for the one other kept text, a
 * page's own address in the app (R-0020 §3.1, S12): the text is exactly `page=<uuid>`, and the target `/pages/<uuid>`, nothing else, never an address from
 * outside. A real authorize query always has a `response_type` and a client, so it is never exactly this. Else null.
 */
const resumeTarget = (request: Request): string | null => {
  const query = resumeQuery(request);
  if (query === null) return null;
  const page = /^page=([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/.exec(query)?.[1];
  if (page !== undefined) return `/pages/${page}`;
  // T-0221: a space's own screen, exactly `space=<uuid>`, to exactly `/spaces/<uuid>`.
  const space = /^space=([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/.exec(query)?.[1];
  if (space !== undefined) return `/spaces/${space}`;
  // T-0273: a connected domain's "Sign in", exactly `domain=<host name as it is stored>`, to exactly `/pages?domain=<it>`. The app asks which space that is.
  const domain = /^domain=([a-z0-9.-]{1,253})$/.exec(query)?.[1];
  if (domain !== undefined && normalHost(domain) === domain) return `/pages?domain=${domain}`;
  // T-0250: a link's way into the app, exactly `open=<linkId>`, to exactly `/open/<linkId>`, which judges the right to the page itself.
  const open = /^open=([0-9a-hjkmnp-tv-z]{26})$/.exec(query)?.[1];
  if (open !== undefined) return `/open/${open}`;
  // T-0168 (R-0020 S12): an invite's own address, exactly `invite=<64 hex>`. The pattern is INVITE_SECRET's: nothing else is ever a target.
  const invite = /^invite=([0-9a-f]{64})$/.exec(query)?.[1];
  return invite === undefined ? `/authorize?${query}` : `/invite/${invite}`;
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

/**
 * A page that waits for the browser's own refresh (T-0123, T-0125): a skeleton of the screen the refresh leads to (skeleton.ts: the app's bar
 * and a Pages skeleton, or the Allow card), in grey shapes that pulse by CSS (/app.css), no heading and no visible button at first. The link is in
 * the page for a browser that ignores the refresh and for a screen reader, and shows itself after about three seconds (a CSS animation
 * delay). No script, no timer, and the same security headers as every page of the app.
 */
export function waitingPage(title: string, target: string, cookies: string[] = [], label = "Continue"): Response {
  const to = esc(target);
  return html(
    title,
    `${skeletonFor(target)}\n<p class="later"><a class="button" href="${to}">${esc(label)}</a></p>`,
    200,
    cookies,
    `<meta http-equiv="refresh" content="0;url=${to}">`,
    "wait",
  );
}

/**
 * The page that carries the session cookie across a cross-site hop: no script, one refresh to the same request. `mark` adds `_hop=1`
 * (the /authorize and callback hops, for a browser that sends no `Sec-Fetch-Site`); the hop of a screen keeps the address as it came.
 */
export function hopPage(url: URL, mark = true): Response {
  const next = new URL(url);
  if (mark) next.searchParams.set(HOP, "1");
  return waitingPage("One moment", next.pathname + next.search);
}

/**
 * The hop of the screens (T-0123, one place: a later task adds an address to this list). A person who is signed in and follows a link from
 * another site arrives without the `SameSite=Strict` session cookie, and would see the signed-out answer. For a top-level GET navigation to
 * one of these addresses, with no session cookie, begun by another site, we answer a page that sends the browser to the same address again.
 * That second navigation is begun by our own document, so it is `same-origin` and the browser sends the cookie; if there is still none it is
 * answered exactly as before. These addresses answer differently with and without a session, and a GET of each changes nothing.
 */
export const HOP_ADDRESSES: RegExp[] = [/^\/$/, /^\/(?:pages|access|account|keys)$/, COMMENT_VIEW, SPACE_VIEW, ASSISTANT_VIEW, OPEN_VIEW, /^\/next(?:\/.*)?$/, INVITE_ADDRESS];
/**
 * Which `Sec-Fetch-Site` values start a hop. `cross-site`: a chat, a mail or another site's page, where the cookie is surely held back. `same-site`:
 * a page on a sibling host such as speck.page; browsers already send the cookie there, so it is a harmless extra step that does not rely on each
 * browser's rule. `same-origin` is our own document (the second request; a loop otherwise) and `none` is a typed address or a bookmark, which carry
 * the cookie. A request with no `Sec-Fetch-Site` (an old browser or a program) gets today's answer.
 */
const HOP_FROM = new Set(["cross-site", "same-site"]);

function wantsHop(request: Request, url: URL): boolean {
  if (request.method !== "GET" || cookieOf(request, SESSION) !== null) return false;
  const headers = request.headers;
  if (headers.get("sec-fetch-mode") !== "navigate" || headers.get("sec-fetch-dest") !== "document") return false;
  if (!HOP_FROM.has(headers.get("sec-fetch-site") ?? "")) return false;
  return HOP_ADDRESSES.some((address) => address.test(url.pathname));
}

/** What the agent reaches, in the Allow page's words (T-0232, T-0233): the person's own pages, pages shared with them and their spaces, each by their role. */
const reachWords = (member: boolean) =>
  member
    ? "It publishes to your own pages and your spaces, and reads, comments on, changes and takes down pages, as your role allows."
    : "It publishes pages as you, and reads, comments on, changes and takes down pages where you can.";

/**
 * The choice of the agent's default space (T-0232). No control where the person can publish in no shared space. No script: it travels in the form as `space`.
 * Where the replaced connection's default can no longer be used, a line says so, naming no space; with no control, `space=personal` keeps it from being carried (T-0233).
 */
function spaceChoice({ choices, preselected, lostDefault }: AllowSpaces): string {
  const lost = "The old connection's default space can no longer be used, so new pages";
  if (choices.length === 0) return lostDefault ? `<p class="note">${lost} will go to your own pages.</p>\n<input type="hidden" name="space" value="personal">\n` : "";
  const options = choices.map((s) => `<option value="${esc(s.id)}"${s.id === preselected ? " selected" : ""}>${esc(cut(s.name, 100))}</option>`).join("");
  // The spaces are in a group of their own, so that a space named like the first option cannot be taken for it.
  return `<label class="choice">New pages go to<select name="space" autocomplete="off" aria-describedby="space-note"><option value="personal">Your own pages</option><optgroup label="Shared spaces">${options}</optgroup></select></label>
${lostDefault ? `<p class="note">${lost} go to your own pages unless you choose a space.</p>\n` : ""}<p class="note" id="space-note">The agent uses this when you name no space. You can change it on Access, and the agent can when you tell it.</p>
`;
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
  const { store, now } = personContext(env);
  const spaces = await allowSpaces({ accountId: session.accountId, clientId: authRequest.clientId }, { store, now, grants: agentGrants(env) });
  if (!spaces.ok) throw new Error("the spaces of a session's account could not be read");
  const consent = await api.beginConsent(authRequest);
  const loopback = details.redirectIsLoopback
    ? `${alert("error", "<strong>This sends access to a program on your computer.</strong> Continue only if you just started connecting from it.")}\n`
    : "";
  const page = html(
    "Allow an agent?",
    `<h1>Allow this agent?</h1>
${whoAsks(details)}
<p>It will publish pages as <strong>${esc(session.name)}</strong>. After you press Allow, access is sent to <strong>${esc(cut(details.redirectHost, 253))}</strong>.</p>
${spaces.value.replaces ? "<p>You already allow this agent. Allowing again replaces that connection: the old one stops working.</p>\n" : ""}${loopback}<p>${reachWords(spaces.value.member)} It can never see your keys or your sign-in, or pages you cannot open.</p>
<p class="note">You can stop it at any time under "Agents you allowed" on <a href="/access">Access</a>. An agent that goes unused for 30 days is stopped.</p>
<form method="post" action="/authorize">
<input type="hidden" name="csrf" value="${esc(session.csrf)}"><input type="hidden" name="handle" value="${esc(consent.handle)}">
${spaceChoice(spaces.value)}<p class="actions"><button type="submit" name="decision" value="approve">Allow</button> <button type="submit" name="decision" value="deny" class="outline">Deny</button></p>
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
            "You already allow 10 agents, the most at once. Revoke one under \"Agents you allowed\" on Access, then try again. An agent that was allowed a moment ago and never finished connecting can count for up to 10 minutes.",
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
    // The new grant's default space, before the client has its code (T-0232): the person's choice on this form, or, with no `space` field, the replaced agent's (T-0231). It answers, never throws: on a failure the Allow stands, with no default.
    await setAllowedAgentDefaultSpace(
      { accountId: session.value.accountId, agentId: grantIdOfCode(redirectTo, session.value.accountId), replace: may.value.replace, space: form.get("space") ?? undefined },
      { store: context.store, now: context.now },
    );
    return backToClient(redirectTo, cookies);
  } catch (error) {
    // An expired, used or foreign page, or an agent that can no longer be checked: our page, and no grant.
    if (error instanceof AuthorizationError) return authorizeError("This page has expired, was already used, or was opened in another browser.");
    return authorizeFailure(error);
  }
}

/** Requests that are not the person using their session: files, the icon and the frame (which never carries or renews a session). */
const NO_RENEWAL = /^\/(?:_app\/|_frame\/|favicon\.|app\.css$)/;

/**
 * Renewal (T-0123): a request that carries a session cookie and is not one of the above asks the core to renew it. If the store renewed it
 * (its end was less than 29 days away), the same cookie is sent again with the full `Max-Age`. An answer that already sets the session cookie
 * (sign-in, sign-out, a way removed) is left as it is, and a session those ended finds nothing to renew.
 */
async function renewed(request: Request, env: Env, pathname: string, response: Response): Promise<Response> {
  // A WebSocket upgrade's answer (T-0263) holds the socket: it is passed on as it is.
  if (response.status === 101) return response;
  const token = cookieOf(request, SESSION);
  if (token === null || NO_RENEWAL.test(pathname) || response.headers.getSetCookie().some((c) => c.startsWith(`${SESSION}=`))) return response;
  try {
    const done = await renewSession({ token }, context(env));
    if (!done.ok || !done.value.renewed) return response;
  } catch {
    return response;
  }
  const again = new Response(response.body, response);
  again.headers.append("Set-Cookie", sessionCookie(token));
  return again;
}

/**
 * The paths a connecting client's popup passes through, from its Allow address to the client's callback: `/`, `/authorize` and `/auth/…`. One answer with
 * an opener policy anywhere in that history would cut the popup off from the client for good, so none of them has one, errors and redirects included.
 */
const CONNECT_PATH = /^\/(?:authorize|auth\/.*)?$/;
/**
 * The rule (T-0252): every answer of the app says `Cross-Origin-Opener-Policy: same-origin` except at the paths a connecting client's popup passes through
 * (`CONNECT_PATH`), none of whose answers depends on the visitor's access to a page or space. So a site that opens an address that does (`/open/…`,
 * `/pages/…`, `/spaces/…`) gets a closed window and cannot count the frames in it (workers/api/README.md, "The opener of an app window").
 */
export async function handleApp(request: Request, env: Env, ctx?: ExecutionContext): Promise<Response> {
  const url = new URL(request.url);
  const response = wantsHop(request, url)
    ? hopPage(url, false)
    : await renewed(request, env, url.pathname, await withLook(request, await answer(request, env, ctx)));
  // The headers of a socket upgrade's answer cannot be changed, and it opens no window.
  if (response.status !== 101 && !CONNECT_PATH.test(url.pathname)) response.headers.set("Cross-Origin-Opener-Policy", "same-origin");
  return response;
}

async function answer(request: Request, env: Env, ctx: ExecutionContext | undefined): Promise<Response> {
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
    if (auth && provider) return auth[2] ? await finishSignIn(request, env, provider, ctx) : await startSignIn(request, env, provider);
    const adding = /^POST \/account\/add\/([a-z]+)$/.exec(route);
    if (adding && providerFor(adding[1]!)) return await startAdd(request, env, providerFor(adding[1]!)!);
    const picture = /^GET \/account\/picture\/([0-9a-z]{1,64})$/.exec(route);
    if (picture) return await pictureRequest(request, env, picture[1]!);
    if (INVITE_ADDRESS.test(pathname)) {
      if (request.method === "GET") return await invitePage(request, env, pathname.slice("/invite/".length));
      if (request.method === "POST") return await inviteAnswer(request, env, pathname.slice("/invite/".length));
    }
    if (route === "POST /auth/sign-out") return await signOutRequest(request, env);
    if (route === "POST /auth/join") return await joinAnswer(request, env);
    // R-0011: the Allow page.
    if (route === "GET /authorize") return await authorize(request, env);
    if (route === "POST /authorize") return await decide(request, env);
    return notFound();
  } catch {
    // Nothing from the error or the request (which carries the cookie) is logged.
    logEvent("error", 500, "api_request");
    return html("Something went wrong", "<h1>Something went wrong</h1>\n<p>Please try again.</p>", 500);
  }
}
