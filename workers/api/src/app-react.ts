// The React app (R-0018, T-0107, T-0113): the management screens of the app's host. It serves
//   GET /pages, /browse, /access, /account, /pages/<id>, /spaces/<id>, /assistant, /assistant/<chat>   the shell: one HTML file written here, with a fresh style nonce (the policy of R-0018 §5.1)
//   GET /_frame/pages/<id>?v=<n>    a page's document for the commenting view's frame, sandboxed by its own header (R-0019 §4.2, T-0119)
//   GET /keys, /next/…              a redirect to the screen's main address, keeping the query; with no session, `/` as every screen does
//   GET /_app/assets/…      the built files, from Static Assets (the binding ASSETS), under their own path only
//   GET /favicon.svg, /favicon.ico  the planet, on the app's own origin (favicon.ts)
//   /_api/…                 session-only JSON routes for the screens (R-0018 §5.3)
//   /_api/agent/…           the in-app assistant's chats (T-0263), and the one WebSocket upgrade: `GET /_api/agent/chats/<id>/socket`
// An adapter like http.ts and mcp.ts (AP-009): it parses, calls the same capabilities as the forms did, and shapes the answer.
// Never reads `Authorization` for anything but to refuse a request that carries one. No CORS header, ever. Nothing is logged.
import {
  addMyComment,
  checkDomain,
  findMyDomainSpace,
  connectDomain,
  getDomain,
  removeDomain,
  setDomainListAll,
  createMySpace,
  moveMyPagesToSpace,
  listMySpaces,
  checkOffer,
  copyTemplate,
  deleteMyChat,
  listMyChats,
  openMyChatSocket,
  readMyAssistant,
  readMyChat,
  sendToMyChat,
  startMyChat,
  listTemplates,
  deleteMyFolder,
  dismissWayNotice,
  listMyFolders,
  frameHeaders,
  stillHeaders,
  listMyAbuseNotices,
  listMyAgents,
  listMyComments,
  listMyKeys,
  listPageAccess,
  listMyPages,
  pinMyPage,
  unpinMyPage,
  bulkMyPages,
  listMyWays,
  makeMyFolder,
  moveMyItems,
  previewMyPage,
  PROVIDER_LABELS,
  putBackMyPage,
  readMyNewPages,
  readMyPage,
  readPagePicture,
  removePageGrant,
  removePicture,
  removeWay,
  renameMyFolder,
  revokeMyAgent,
  setMyCredentialDefaultSpace,
  listMyDefaultSpaces,
  type MyDefaultSpace,
  makeMyKey,
  revokeMyKey,
  makePageInvite,
  makeSpaceInvite,
  listSpaceAccess,
  revokeSpaceInvite,
  removeSpaceMember,
  renameSpace,
  setSpaceMemberRole,
  deleteSpace,
  leaveSpace,
  setSpacePublicPages,
  revokePageInvite,
  setDisplayName,
  setMyCommentResolved,
  setMyNewPages,
  setMyPageVisibility,
  setPageName,
  setMatching,
  setPictureFromProvider,
  takeDownMyPage,
  normalHost,
  openMyPage, readMyPageState,
  writeMyPageState,
  type MyPage,
  type Result,
  type Session,
} from "@spectral/core";
import manifest from "../app-dist/.vite/manifest.json";
import { SKELETON_CSS } from "./app-style";
import { skeletonFor } from "./skeleton";
import { assistantContext, chatSocket, recheckChats } from "./agent";
import { authorizeCookie, cookieOf, noSession, notFound, personContext, randomHex, redirect, SESSION, sessionOf } from "./app";
import { domainClients } from "./domains";
import type { Env } from "./env";
import { FAVICON_ICO, FAVICON_SVG, ICON_LINKS } from "./favicon";
import { agentGrants } from "./oauth";
import { pageCommentsLib } from "./page-comments-lib.js";
import { providers } from "./providers";
import { STATE_SHIM } from "./state-shim";
import { isUnambiguousJson } from "./strict-json";

/** The bytes a JSON request may have (the same bound as a form of the app). */
const MAX_JSON_BYTES = 2048;
/** A move names up to 100 ids (T-0118): the one body that may be larger, and by a fixed amount. */
const MAX_MOVE_BYTES = 8192;
/** A note may be 16,000 bytes and an anchor 2,048 (COMMENT_LIMITS), plus the keys and the form token: 20,480 for the one comment route (T-0121). */
const MAX_COMMENT_BYTES = 20_480;
/** A page's data write (T-0157): a key, a change number and the value written out as JSON text (at most 2,048 bytes, which may double when escaped), plus the form token. */
const MAX_STATE_WRITE_BYTES = 8192;
/** A message to the assistant is at most 2,000 characters (MODEL_CAP.maxWords), each up to 12 bytes written as escapes, plus the form token (T-0263). */
const MAX_CHAT_BYTES = 28_672;

/**
 * The policy of the shell, and only of the shell. `nonce` is fresh for every answer and admits `<style>` elements, never script.
 * `frame-src` (R-0019 §4.1, T-0119) lets the shell frame the app's own frame addresses and nothing else, and it is also what stops a
 * framed page from moving its frame to any other address.
 */
export const shellPolicy = (nonce: string, appOrigin: string) =>
  `default-src 'none'; script-src 'self'; style-src 'self' 'nonce-${nonce}'; font-src 'self'; img-src 'self'; connect-src 'self'; frame-src ${appOrigin}/_frame/; form-action 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'`;
export const ASSET_POLICY = "default-src 'none'";
export const JSON_POLICY = "default-src 'none'; frame-ancestors 'none'";

const COMMON = { "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff" };

const jsonAnswer = (body: unknown, status = 200, cookies: string[] = []) => {
  const headers = new Headers({ ...COMMON, "Content-Security-Policy": JSON_POLICY, "Cache-Control": "no-store", "Content-Type": "application/json; charset=utf-8" });
  // Only ever a cookie that ends the session (removing the way it came in by). No answer sets a session or carries a key.
  for (const cookie of cookies) headers.append("Set-Cookie", cookie);
  return new Response(JSON.stringify(body), { status, headers });
};
/** A refusal says a fixed code, and only where the screen can show it, the core's own words (never the request's text). */
const refusal = (code: string, status: number, message?: string) => jsonAnswer({ error: { code, ...(message === undefined ? {} : { message }) } }, status);

/** The answers of the space routes (T-0217): the core's own words, and for a member who is no Admin a plain 403 `refused` that says so. */
const spaceError = (error: { code: string; message?: string }): Response =>
  error.code === "refused" ? refusal("refused", 403, error.message) : error.code === "held" ? refusal("held", 403) : errorAnswer(error, true);

/** The words an answer may carry for a capability's refusal: fixed, never the request's text. */
function errorAnswer(error: { code: string; message?: string }, words = false): Response {
  const said = words ? error.message : undefined;
  switch (error.code) {
    case "unavailable":
      return refusal("unavailable", 503, said);
    case "too_large":
      return refusal("too_large", 400, said);
    case "limit_reached":
      return refusal("limit_reached", 429, said);
    case "not_found":
      return refusal("not_found", 404, said);
    case "taken_down_by_founder":
      return refusal("taken_down_by_founder", 409);
    case "conflict":
      return refusal("conflict", 409, said);
    case "unauthorized":
    case "refused":
      return refusal("refused", 403);
    default:
      return refusal("invalid_request", 400, said);
  }
}

/** The statuses /s/ gives its refusals (the viewer's STATE_STATUS), with the core's own words. */
const STATE_STATUS: Record<string, number> = { invalid_request: 400, not_found: 404, conflict: 409, too_large: 413 };
function stateError(error: { code: string; message?: string }): Response {
  if (error.code === "unauthorized" || error.code === "refused") return refusal("refused", 403);
  return refusal(error.code, STATE_STATUS[error.code] ?? 400, error.message);
}

const entry = () => manifest["index.html"];

/**
 * The shell: no data in it at all, the hashed file names and the nonce, and the skeleton of the screen (T-0125) in the root until the script
 * has run: the same markup and sheet as the page that waits, so that going from that page to this one is not a blank frame. The app's own
 * loading state (layout.tsx) draws the same shapes until its first answers come. The sheet is admitted by the nonce, the markup is fixed.
 */
function shell(env: Env, pathname: string): Response {
  const nonce = randomHex();
  const built = entry();
  if (!built) throw new Error("the app is not built");
  const styles = (built.css ?? []).map((file) => `<link rel="stylesheet" href="/_app/${file}">`).join("");
  const html =
    `<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">` +
    `<meta name="referrer" content="same-origin"><meta name="style-nonce" content="${nonce}"><title>Spectral Plane</title>${ICON_LINKS}${styles}<style nonce="${nonce}">${SKELETON_CSS}</style>` +
    `<script type="module" src="/_app/${built.file}"></script></head><body><div id="root">${skeletonFor(pathname)}</div></body></html>\n`;
  return new Response(html, {
    headers: { ...COMMON, "Content-Security-Policy": shellPolicy(nonce, new URL(env.APP_ORIGIN!).origin), "Cache-Control": "no-store", "Content-Type": "text/html; charset=utf-8" },
  });
}

/** The planet, for the browser tab: public (the sign-in page shows it too), kept a day, never a script (the policy is `default-src 'none'`). */
function favicon(request: Request, pathname: string): Response | null {
  if (request.method !== "GET" && request.method !== "HEAD") return null;
  const svg = pathname === "/favicon.svg";
  const body = svg ? FAVICON_SVG : FAVICON_ICO;
  return new Response(request.method === "HEAD" ? null : body, {
    headers: {
      ...COMMON,
      "Content-Security-Policy": ASSET_POLICY,
      "Cross-Origin-Resource-Policy": "same-origin",
      "Cache-Control": "public, max-age=86400",
      "Content-Type": svg ? "image/svg+xml" : "image/x-icon",
    },
  });
}

async function asset(request: Request, env: Env, pathname: string): Promise<Response | null> {
  const name = /^\/_app\/assets\/([A-Za-z0-9._-]{1,128})$/.exec(pathname)?.[1];
  if (!name || (request.method !== "GET" && request.method !== "HEAD") || !env.ASSETS) return null;
  const found = await env.ASSETS.fetch(new Request(new URL(`/assets/${name}`, request.url), { method: "GET" }));
  if (found.status !== 200) {
    await found.body?.cancel();
    return null;
  }
  return new Response(request.method === "HEAD" ? null : found.body, {
    headers: {
      ...COMMON,
      "Content-Security-Policy": ASSET_POLICY,
      "Cross-Origin-Resource-Policy": "same-origin",
      // The name holds a hash of the content: it never changes meaning.
      "Cache-Control": "public, max-age=31536000, immutable",
      "Content-Type": found.headers.get("Content-Type") ?? "application/octet-stream",
    },
  });
}

/** The JSON body of a POST of this app, or null: the exact origin, `application/json`, a size bound, one unambiguous object. */
async function jsonBody(request: Request, env: Env, maxBytes = MAX_JSON_BYTES): Promise<Record<string, unknown> | null> {
  if (request.headers.get("origin") !== new URL(env.APP_ORIGIN!).origin) return null;
  const site = request.headers.get("sec-fetch-site");
  if (site !== null && site !== "same-origin") return null;
  if ((request.headers.get("content-type") ?? "").trim().toLowerCase() !== "application/json") return null;
  const declared = request.headers.get("content-length");
  if (declared !== null && Number(declared) > maxBytes) return null;
  const decoder = new TextDecoder();
  let text = "";
  let size = 0;
  for await (const chunk of request.body ?? []) {
    size += chunk.byteLength;
    if (size > maxBytes) return null;
    text += decoder.decode(chunk, { stream: true });
  }
  text += decoder.decode();
  if (!isUnambiguousJson(text)) return null;
  try {
    const parsed: unknown = JSON.parse(text);
    return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** What a card needs, from the core's own list. The state is one word; a key is never here (the owner's own link is the only address). */
const pageOf = (page: MyPage) => ({
  id: page.artifactId,
  title: page.title,
  version: page.versions,
  createdAt: page.createdAt,
  updatedAt: page.updatedAt,
  state: page.shown ? "published" : page.takenDownByFounder ? "removed" : "archived",
  openUrl: page.openUrl,
  putBackId: page.putBackId,
  openComments: page.openComments,
  folderId: page.folderId,
  pinnedAt: page.pinnedAt,
  visibility: page.visibility,
  visitorsCanChange: page.visitorsCanChange,
  // Only where the person may name the page and its owner has a domain (T-0246): with none, the answer is as it always was.
  ...(page.domain === null ? {} : { domain: page.domain, shortName: page.shortName }),
});

/** The routes, and the one capability each calls. A route not here is an unknown address: this adapter does not answer it. */
const KNOWN = new Set([
  "GET /_api/session",
  "GET /_api/landing",
  "GET /_api/pages",
  "POST /_api/pages/take-down",
  "POST /_api/pages/put-back",
  "POST /_api/pages/comments",
  "POST /_api/pages/comments/resolve",
  "POST /_api/pages/state",
  "POST /_api/pages/visibility",
  "POST /_api/pages/name",
  "POST /_api/pages/pin",
  "POST /_api/pages/bulk",
  "POST /_api/pages/move-space",
  "POST /_api/pages/access/invite",
  "POST /_api/pages/access/revoke-invite",
  "POST /_api/pages/access/remove",
  "GET /_api/templates",
  "POST /_api/templates/copy",
  "GET /_api/spaces",
  "POST /_api/spaces/make",
  "GET /_api/spaces/access",
  "POST /_api/spaces/invite",
  "POST /_api/spaces/revoke-invite",
  "POST /_api/spaces/remove-member",
  "POST /_api/spaces/leave",
  "POST /_api/spaces/public-pages",
  "POST /_api/spaces/rename",
  "POST /_api/spaces/member-role",
  "POST /_api/spaces/delete",
  "GET /_api/folders",
  "POST /_api/folders/make",
  "POST /_api/folders/rename",
  "POST /_api/folders/delete",
  "POST /_api/folders/move",
  "GET /_api/notices",
  "GET /_api/keys",
  "POST /_api/keys/make",
  "POST /_api/keys/revoke",
  "GET /_api/agents",
  "POST /_api/agents/revoke",
  "POST /_api/default-space",
  "GET /_api/account",
  "POST /_api/account/name",
  "POST /_api/account/picture",
  "POST /_api/account/picture/remove",
  "POST /_api/account/ways/remove",
  "POST /_api/account/matching",
  "POST /_api/account/new-pages",
  "POST /_api/account/notice/dismiss",
  "GET /_api/domain",
  "GET /_api/domain/space",
  "POST /_api/domain/connect",
  "POST /_api/domain/check",
  "POST /_api/domain/remove",
  "POST /_api/domain/list-all",
]);

/** The stored default space of one key or agent, as the Access screen shows it: null for none (the person's own pages). `name` is null where the person no longer belongs to the space. */
const defaultOf = (defaults: MyDefaultSpace[], kind: "key" | "agent", id: string) => defaults.find((d) => d.kind === kind && d.credentialId === id)?.space ?? null;

/** A key is only ever named by its handle here: never the key, its hash or its fingerprint. */
const keyOf = (key: { keyId: string; name: string; createdAt: string; inUse: boolean }) => ({ id: key.keyId, name: key.name, createdAt: key.createdAt, inUse: key.inUse });

/** A page's picture: the one route that answers with bytes, for the owner's session only (R-0018 §7.4, T-0110). */
const PICTURE_ROUTE = /^GET \/_api\/pages\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/picture$/;

/**
 * The page's picture, or null, which the caller answers as an unknown route, byte for byte: no session, a request that
 * carries a key, another person's page, no such page and a page with no picture yet are all that one answer.
 */
async function pictureRoute(request: Request, env: Env, artifactId: string, session: Session | null): Promise<Response | null> {
  const token = cookieOf(request, SESSION);
  if (token === null || session === null || request.headers.has("authorization")) return null;
  const found = await readPagePicture({ token, artifactId }, personContext(env));
  if (!found.ok) return null;
  return new Response(found.value.bytes, {
    headers: {
      ...COMMON,
      "Content-Security-Policy": ASSET_POLICY,
      "Cross-Origin-Resource-Policy": "same-origin",
      // The address carries the page's version, so a screenshot may be kept a day. The page's own picture, shown until the
      // screenshot exists, is checked again each time: the address does not change when the screenshot arrives.
      "Cache-Control": found.value.source === "screenshot" ? "private, max-age=86400" : "private, no-cache",
      "Content-Type": found.value.contentType,
    },
  });
}

/** The space a request names (T-0210): the `space` of the address, or of the body. Left out, the person's own space; the capability decides what a named one is. */
const spaceIn = (query: URLSearchParams): { space?: string } => (query.has("space") ? { space: query.get("space")! } : {});
const spaceOf = (body: Record<string, unknown>) => body.space;

/** The reads of the commenting view (R-0019 §5): one page of the person's own, by its id, and its preview and comments. The page itself (`readMyPage`) is what the view's loader reads (R-0020 §3.1). */
const PAGE_READ = /^GET \/_api\/pages\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:\/(preview|comments|state|access))?$/;

/** The frame address of a page (R-0019 §4.2, T-0119). */
const FRAME_ROUTE = /^\/_frame\/pages\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;

let library: ReturnType<typeof pageCommentsLib> | undefined;
/** What the frame address says before the page: the shared library's own `compose`, with no look inlined (the page loads it from the viewer's /_sdk/ through our <base>, which the policy allows). */
const composed = (html: string, policy: string, base: string): string => {
  library ??= pageCommentsLib();
  return library.compose(html, policy, { getElementsByTagName: () => [] }, base, {}, STATE_SHIM);
};

/**
 * The page's frame document, or null, which the caller answers as an unknown route, byte for byte: every refusal below is that one answer,
 * so a page that is archived, removed, unknown or another account's cannot be told apart. It answers only a frame of this app
 * (`Sec-Fetch-Dest: iframe` and `Sec-Fetch-Site: same-origin`, each required: a request that sends neither is refused), only a GET with
 * the session cookie and no `Authorization`, only the page's current version, and only the owner's live page (`previewMyPage`).
 * The sandbox is in the answer's own policy header, so the page runs in an opaque origin wherever the address is opened.
 */
async function frameRoute(request: Request, env: Env, artifactId: string, search: string): Promise<Response | null> {
  if (request.method !== "GET" || request.headers.has("authorization")) return null;
  if (request.headers.get("sec-fetch-dest") !== "iframe" || request.headers.get("sec-fetch-site") !== "same-origin") return null;
  // `?v=<n>` is the live frame; `?v=<n>&still=1` is the same document under a policy that runs no script (T-0185). Nothing else is answered.
  const form = /^\?v=([1-9][0-9]{0,8})(&still=1)?$/.exec(search);
  const asked = form?.[1];
  const still = form?.[2] !== undefined;
  const token = cookieOf(request, SESSION);
  if (asked === undefined || token === null) return null;
  const found = await previewMyPage({ token, artifactId }, personContext(env));
  if (!found.ok || found.value.version !== Number(asked)) return null;
  const origin = new URL(env.VIEW_BASE).origin;
  if (still) return new Response(composed(found.value.html, found.value.policy.split("; ").map((d) => (d.startsWith("script-src ") ? "script-src 'none'" : d)).join("; "), origin + "/"), { headers: stillHeaders(origin) });
  return new Response(composed(found.value.html, found.value.policy, origin + "/"), { headers: frameHeaders(origin) });
}

/** The assistant's routes (T-0263): its chats are the signed-in operator's alone, and each route is one capability. */
const CHAT_ROUTE = /^(GET|POST) \/_api\/agent\/chats(?:\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:\/(socket|messages|delete))?)?$/;

/** The core's own words, also where it refuses ("The assistant is not available yet."). */
const chatError = (error: { code: string; message?: string }): Response =>
  error.code === "refused" ? refusal("refused", 403, error.message) : error.code === "held" ? refusal("held", 403) : errorAnswer(error, true);

async function chatRoute(request: Request, env: Env, [, method, chatId, action]: RegExpExecArray, session: Session | null): Promise<Response | null> {
  const call = `${method} ${chatId === undefined ? "chats" : (action ?? "chat")}`;
  if (!["GET chats", "POST chats", "GET chat", "GET socket", "POST messages", "POST delete"].includes(call)) return null;
  if (request.headers.has("authorization")) return refusal("refused", 403);
  const socket = call === "GET socket";
  if (socket) {
    // A browser sends `Origin` with every WebSocket upgrade, and lets another site's script open one with the person's cookie:
    // the upgrade is a GET, so it gets its own exact check, before anything is looked up.
    if (request.headers.get("origin") !== new URL(env.APP_ORIGIN!).origin) return refusal("refused", 403);
    const site = request.headers.get("sec-fetch-site");
    if (site !== null && site !== "same-origin") return refusal("refused", 403);
    if (request.headers.get("upgrade")?.toLowerCase() !== "websocket") return refusal("invalid_request", 426);
  }
  let body: Record<string, unknown> = {};
  if (method === "POST") {
    const parsed = await jsonBody(request, env, call === "POST messages" ? MAX_CHAT_BYTES : MAX_JSON_BYTES);
    if (parsed === null) return refusal("refused", 403);
    body = parsed;
  }
  const token = cookieOf(request, SESSION);
  if (token === null || session === null) return refusal("unauthorized", 401);
  const context = assistantContext(env);
  const input = { token, chatId };
  const csrf = body.csrf;
  switch (call) {
    case "GET chats": {
      const listed = await listMyChats({ token }, context);
      return listed.ok ? jsonAnswer(listed.value) : chatError(listed.error);
    }
    case "POST chats": {
      const made = await startMyChat({ token, csrf }, context);
      return made.ok ? jsonAnswer(made.value) : chatError(made.error);
    }
    case "GET chat": {
      const read = await readMyChat(input, context);
      return read.ok ? jsonAnswer(read.value) : chatError(read.error);
    }
    case "GET socket": {
      const open = await openMyChatSocket(input, context);
      return open.ok ? await chatSocket(env, open.value) : chatError(open.error);
    }
    case "POST messages": {
      const sent = await sendToMyChat({ ...input, csrf, words: body.words, localDate: body.localDate }, context);
      // A held session may not be sent this account's chats either: any socket it holds closes now.
      if (!sent.ok && sent.error.code === "held") await recheckChats(env, session.accountId);
      return sent.ok ? jsonAnswer(sent.value) : chatError(sent.error);
    }
    default: {
      const gone = await deleteMyChat({ ...input, csrf }, context);
      return gone.ok ? jsonAnswer(gone.value) : chatError(gone.error);
    }
  }
}

async function apiRoute(request: Request, env: Env, route: string, session: Session | null): Promise<Response | null> {
  const chat = CHAT_ROUTE.exec(route);
  if (chat) return await chatRoute(request, env, chat, session);
  const picture = PICTURE_ROUTE.exec(route);
  if (picture) return await pictureRoute(request, env, picture[1]!, session);
  const read = PAGE_READ.exec(route);
  if (!KNOWN.has(route) && !read) return null;
  // The cookie routes never read `Authorization`: a request that carries one is refused, whatever else it says.
  if (request.headers.has("authorization")) return refusal("refused", 403);
  const token = cookieOf(request, SESSION);
  const post = request.method === "POST";
  let body: Record<string, unknown> = {};
  if (post) {
    const parsed = await jsonBody(request, env, route === "POST /_api/folders/move" || route === "POST /_api/pages/bulk" || route === "POST /_api/pages/move-space" ? MAX_MOVE_BYTES : route === "POST /_api/pages/comments" ? MAX_COMMENT_BYTES : route === "POST /_api/pages/state" ? MAX_STATE_WRITE_BYTES : MAX_JSON_BYTES);
    if (parsed === null) return refusal("refused", 403);
    body = parsed;
  }
  if (token === null || session === null) return refusal("unauthorized", 401);
  const context = personContext(env);
  const csrf = body.csrf;
  if (read) {
    // What the commenting view loads: the page (no policy: the frame address carries it) and every thread, the person's own page only.
    const input = { token, artifactId: read[1], ...spaceIn(new URL(request.url).searchParams) };
    if (read[2] === undefined) {
      const found = await readMyPage(input, context);
      return found.ok ? jsonAnswer({ ...pageOf(found.value), role: found.value.role, ownerName: found.value.ownerName }) : errorAnswer(found.error);
    }
    if (read[2] === "preview") {
      const found = await previewMyPage(input, context);
      return found.ok ? jsonAnswer({ artifactId: found.value.artifactId, title: found.value.title, version: found.value.version, html: found.value.html }) : errorAnswer(found.error);
    }
    // Who has access and the live invites (T-0168): the owner's session only. Anyone else, a grantee included, gets the unknown-page answer, as a stranger does.
    if (read[2] === "access") {
      const found = await listPageAccess(input, context);
      return found.ok ? jsonAnswer(found.value) : errorAnswer(found.error);
    }
    if (read[2] === "state") {
      const found = await readMyPageState(input, context);
      return found.ok ? jsonAnswer(found.value) : stateError(found.error);
    }
    const listed = await listMyComments(input, context);
    return listed.ok ? jsonAnswer(listed.value) : errorAnswer(listed.error);
  }
  switch (route) {
    case "GET /_api/session": {
      // `assistant` is sent only to a session that may use it (T-0264), by the chats' own rule: the app shows the tab only then.
      const told = await readMyAssistant({ token }, context);
      const assistant = told.ok ? told.value.assistant : null;
      return jsonAnswer({ name: session.displayName ?? session.name, picture: session.picture === null ? null : `/account/picture/${session.picture.id}`, csrf: session.csrf, ...(assistant ? { assistant } : {}) });
    }
    case "GET /_api/landing": {
      // What a person lands on after a sign-in (A5), and the notice of a way added by address. Words are the screen's; nothing from the address is
      // ever an answer but a provider's name from the fixed table, and only when the offer is real for this account (T-0091, N5).
      const query = new URL(request.url).searchParams;
      const listed = await listMyWays({ token }, context);
      if (!listed.ok) return errorAnswer(listed.error);
      const mine = listed.value;
      const notice = mine.joined !== null && mine.joined.notice ? { provider: mine.joined.provider, label: mine.joined.label, at: mine.joined.at, present: mine.joined.present } : null;
      // After the person said Yes: only to a session that came in through the way that was added by address.
      const via = mine.ways.find((w) => w.how === "email" && w.provider === mine.via);
      const others = mine.ways.filter((w) => w.how !== "email");
      const joined = query.get("joined") === "1" && via !== undefined && others.length > 0 ? { label: via.label, others: others.map((w) => w.label) } : null;
      const offered = query.get("offer");
      let offer: { provider: string; label: string } | null = null;
      if (offered !== null && Object.hasOwn(PROVIDER_LABELS, offered) && !mine.ways.some((w) => w.provider === offered)) {
        const real = await checkOffer({ token, provider: offered }, context);
        const provider = providers.find((p) => p.id === offered);
        if (real.ok && real.value.real && provider !== undefined && provider.ready(env)) offer = { provider: provider.id, label: provider.label };
      }
      return jsonAnswer({ notice, joined, offer });
    }
    case "GET /_api/pages": {
      const query = new URL(request.url).searchParams;
      const before = query.get("before");
      const search = query.get("query");
      // `?scope=shared`: the pages others shared with this person (T-0169). Any other value is the core's to refuse; the answer holds no link, key or account id.
      const scope = query.get("scope");
      const listed = await listMyPages({ token, ...(before === null ? {} : { before }), ...(search === null ? {} : { query: search }), ...(scope === null ? {} : { scope }), ...spaceIn(query) }, context);
      if (!listed.ok) return errorAnswer(listed.error, true);
      return jsonAnswer({ pages: "shared" in listed.value ? listed.value.pages : listed.value.pages.map(pageOf), next: listed.value.next });
    }
    case "POST /_api/pages/take-down":
    case "POST /_api/pages/put-back": {
      const input = { token, csrf, artifactId: body.artifactId, takedownId: body.takedownId, space: spaceOf(body) };
      const done: Result<unknown> = route === "POST /_api/pages/put-back" ? await putBackMyPage(input, context) : await takeDownMyPage(input, context);
      return done.ok ? jsonAnswer({ ok: true }) : errorAnswer(done.error);
    }
    // Who can see a page (R-0020 §8.4): the person's own session and form token, never a key. A write behind jsonBody's origin and Sec-Fetch-Site rules like every other.
    case "POST /_api/pages/visibility": {
      const done = await setMyPageVisibility({ token, csrf, artifactId: body.artifactId, visibility: body.visibility, visitorsCanChange: body.visitorsCanChange, space: spaceOf(body) }, context);
      return done.ok ? jsonAnswer(done.value) : errorAnswer(done.error, true);
    }
    // A page's short name on its owner's domain (T-0246): the person's own session and form token, as visibility; never a key. `name` is text, or null to remove it.
    case "POST /_api/pages/name": {
      const done = await setPageName({ token, csrf, artifactId: body.artifactId, name: body.name, space: spaceOf(body) }, context);
      return done.ok ? jsonAnswer(done.value) : errorAnswer(done.error, true);
    }
    // Sharing (T-0168): the person's own session and form token, never a key.
    // Making an invite (T-0181, FDN-087): the one place a link's secret is written into an answer for script. It is in this one answer (`no-store`, like every answer here),
    // which the dialog holds in its own memory until it closes; no route returns an existing invite's secret. Only the link is built here, on the app's own origin.
    case "POST /_api/pages/access/invite": {
      const made = await makePageInvite({ token, csrf, artifactId: body.artifactId, role: body.role }, context);
      if (!made.ok) return errorAnswer(made.error, true);
      return jsonAnswer({ link: `${new URL(env.APP_ORIGIN!).origin}/invite/${made.value.secret}`, role: made.value.role, expiresAt: made.value.expiresAt });
    }
    case "POST /_api/pages/access/revoke-invite": {
      const done = await revokePageInvite({ token, csrf, artifactId: body.artifactId, inviteId: body.inviteId }, context);
      return done.ok ? jsonAnswer(done.value) : errorAnswer(done.error);
    }
    case "POST /_api/pages/access/remove": {
      const done = await removePageGrant({ token, csrf, artifactId: body.artifactId, person: body.person }, context);
      return done.ok ? jsonAnswer(done.value) : errorAnswer(done.error);
    }
    // Browse (T-0152): the curated list, the same for everyone, and a copy of one template. The copy is the person's own session and form token, never a key, and nothing in the body
    // can name an owner: the capability makes the page for the session's account. The answers carry the core's own words.
    case "GET /_api/templates": {
      const listed = await listTemplates({ token }, context);
      return listed.ok ? jsonAnswer(listed.value) : errorAnswer(listed.error);
    }
    case "POST /_api/templates/copy": {
      const done = await copyTemplate({ token, csrf, templateId: body.templateId, visibility: body.visibility, visitorsCanChange: body.visitorsCanChange, space: spaceOf(body) }, context);
      return done.ok ? jsonAnswer(done.value) : errorAnswer(done.error, true);
    }
    // Pins (T-0130): the person's own, the app's only. One write for both ways; `pinned` must be a boolean. The answers carry the core's own words.
    case "POST /_api/pages/pin": {
      if (typeof body.pinned !== "boolean") return refusal("invalid_request", 400, "pinned must be true or false");
      const input = { token, csrf, artifactId: body.artifactId, space: spaceOf(body) };
      const done = body.pinned ? await pinMyPage(input, context) : await unpinMyPage(input, context);
      return done.ok ? jsonAnswer(done.value) : errorAnswer(done.error, true);
    }
    // One action on the ticked pages of the bulk bar (T-0196): the app's own, no key or MCP tool. The capability does each page as the single route does and answers per page.
    case "POST /_api/pages/bulk": {
      const done = await bulkMyPages({ token, csrf, action: body.action, items: body.items, space: spaceOf(body) }, context);
      return done.ok ? jsonAnswer(done.value) : errorAnswer(done.error, true);
    }
    // Comments written from the commenting view (T-0121): the person's session, as `takeDownMyPage` is. Only these fields are read from the body: nothing in it can
    // set how the comment came or its label. The answers carry the core's own words, never the request's text.
    case "POST /_api/pages/comments": {
      // The anchor's fractions (where in the part the click was) are not plain whole numbers, which the body check above refuses at any
      // depth; so the app sends the anchor as its own JSON text, and it is read here, then the core checks it as for every other caller.
      let anchor = body.anchor;
      if (typeof anchor === "string") {
        try {
          anchor = JSON.parse(anchor);
        } catch {
          return refusal("invalid_request", 400, "anchor must be the anchor's JSON text");
        }
      }
      const done = await addMyComment({ token, csrf, artifactId: body.artifactId, threadId: body.threadId, version: body.version, anchor, text: body.text }, context);
      return done.ok ? jsonAnswer(done.value) : errorAnswer(done.error, true);
    }
    case "POST /_api/pages/comments/resolve": {
      const done = await setMyCommentResolved({ token, csrf, artifactId: body.artifactId, threadId: body.threadId, resolved: body.resolved }, context);
      return done.ok ? jsonAnswer(done.value) : errorAnswer(done.error, true);
    }
    // The saved data of the page the app is showing (T-0157): the person's own session and form token, never a key. The answers are the shapes and statuses /s/ gives.
    case "POST /_api/pages/state": {
      let value: unknown;
      try {
        value = typeof body.valueJson === "string" ? JSON.parse(body.valueJson) : undefined;
      } catch {
        return refusal("invalid_request", 400, "value must be a JSON value");
      }
      if (value === undefined) return refusal("invalid_request", 400, "value is required: any JSON value, or null to remove the slot");
      const done = await writeMyPageState({ token, csrf, artifactId: body.artifactId, key: body.key, baseSeq: body.baseSeq, value }, context);
      return done.ok ? jsonAnswer(done.value) : stateError(done.error);
    }
    // A space's own domain (T-0260): an Admin's session (the person's own for Personal, with no `space`) and, to change anything, the form token.
    case "GET /_api/domain": {
      const found = await getDomain({ token, ...spaceIn(new URL(request.url).searchParams) }, { ...context, domains: domainClients(env) });
      return found.ok ? jsonAnswer(found.value) : spaceError(found.error);
    }
    // A domain home's "Sign in" (T-0273): which of the person's spaces the name is, or null. The session only.
    case "GET /_api/domain/space": {
      const found = await findMyDomainSpace({ token, domain: new URL(request.url).searchParams.get("domain") }, context);
      return found.ok ? jsonAnswer(found.value) : errorAnswer(found.error);
    }
    case "POST /_api/domain/connect":
    case "POST /_api/domain/check":
    case "POST /_api/domain/remove": {
      const change = route === "POST /_api/domain/connect" ? connectDomain : route === "POST /_api/domain/check" ? checkDomain : removeDomain;
      const done = await change({ token, csrf, space: spaceOf(body), hostname: body.hostname }, { ...context, domains: domainClients(env) });
      return done.ok ? jsonAnswer(done.value) : spaceError(done.error);
    }
    // The home list setting (T-0289): the same callers as the changes above. `listAll` must be a boolean, which the core checks.
    case "POST /_api/domain/list-all": {
      const done = await setDomainListAll({ token, csrf, space: spaceOf(body), listAll: body.listAll }, { ...context, domains: domainClients(env) });
      return done.ok ? jsonAnswer(done.value) : spaceError(done.error);
    }
    // Spaces (T-0210): the shared spaces the person belongs to, and making one. The answers carry the space's id, name and the person's own role: never another member.
    // The signs of abuse (T-0239): the person's own credentials', and the service's for the house account's session only.
    case "GET /_api/notices": {
      const listed = await listMyAbuseNotices({ token }, context);
      return listed.ok ? jsonAnswer(listed.value) : errorAnswer(listed.error);
    }
    case "GET /_api/spaces": {
      const listed = await listMySpaces({ token }, context);
      return listed.ok ? jsonAnswer({ spaces: listed.value.spaces }) : errorAnswer(listed.error);
    }
    case "POST /_api/spaces/make": {
      const done = await createMySpace({ token, csrf, name: body.name }, context);
      return done.ok ? jsonAnswer({ space: done.value }) : errorAnswer(done.error, true);
    }
    // Who belongs to a space and its live invites (T-0217): an Admin's session only. A person who cannot see the space gets the unknown-space answer; a member who is not an Admin, a plain refusal.
    // Members are named by display name, role and an opaque handle that is no account id and works in this space only.
    case "GET /_api/spaces/access": {
      const listed = await listSpaceAccess({ token, ...spaceIn(new URL(request.url).searchParams) }, context);
      return listed.ok ? jsonAnswer(listed.value) : spaceError(listed.error);
    }
    // Making a space invite (T-0217, FDN-095): the one place such a link's secret is written into an answer. It is in this one answer (`no-store`, like every answer here), which the screen holds
    // in memory only until it closes; no route returns an existing invite's secret and none puts it in an address. Only the link is built here, on the app's own origin.
    case "POST /_api/spaces/invite": {
      const made = await makeSpaceInvite({ token, csrf, space: spaceOf(body), role: body.role }, context);
      if (!made.ok) return spaceError(made.error);
      return jsonAnswer({ link: `${new URL(env.APP_ORIGIN!).origin}/invite/${made.value.secret}`, role: made.value.role, expiresAt: made.value.expiresAt });
    }
    case "POST /_api/spaces/revoke-invite": {
      const done = await revokeSpaceInvite({ token, csrf, space: spaceOf(body), inviteId: body.inviteId }, context);
      return done.ok ? jsonAnswer(done.value) : spaceError(done.error);
    }
    case "POST /_api/spaces/remove-member": {
      const done = await removeSpaceMember({ token, csrf, space: spaceOf(body), person: body.person }, context);
      return done.ok ? jsonAnswer(done.value) : spaceError(done.error);
    }
    case "POST /_api/spaces/leave": {
      const done = await leaveSpace({ token, csrf, space: spaceOf(body) }, context);
      return done.ok ? jsonAnswer(done.value) : spaceError(done.error);
    }
    case "POST /_api/spaces/public-pages": {
      const done = await setSpacePublicPages({ token, csrf, space: spaceOf(body), publicPages: body.publicPages }, context);
      return done.ok ? jsonAnswer(done.value) : spaceError(done.error);
    }
    // Renaming, changing a member's role and deleting a space (T-0221): an Admin's session and form token. The same answers as the routes above: a non-member gets the unknown-space answer, a member who is no Admin a 403.
    case "POST /_api/spaces/rename": {
      const done = await renameSpace({ token, csrf, space: spaceOf(body), name: body.name }, context);
      return done.ok ? jsonAnswer({ space: done.value }) : spaceError(done.error);
    }
    case "POST /_api/spaces/member-role": {
      const done = await setSpaceMemberRole({ token, csrf, space: spaceOf(body), person: body.person, role: body.role }, context);
      return done.ok ? jsonAnswer(done.value) : spaceError(done.error);
    }
    case "POST /_api/spaces/delete": {
      const done = await deleteSpace({ token, csrf, space: spaceOf(body) }, context);
      return done.ok ? jsonAnswer(done.value) : spaceError(done.error);
    }
    // Moving pages between spaces (T-0211): the person's own session and form token, never a key. `target` is a shared space's id; left out it is the person's own space. Answered per page.
    case "POST /_api/pages/move-space": {
      const done = await moveMyPagesToSpace({ token, csrf, artifactIds: body.artifactIds, target: body.target }, context);
      return done.ok ? jsonAnswer(done.value) : spaceError(done.error);
    }
    // Folders (T-0118): the app's own. Each answer's words are the core's, fixed, and never carry the request's text.
    case "GET /_api/folders": {
      const listed = await listMyFolders({ token, ...spaceIn(new URL(request.url).searchParams) }, context);
      return listed.ok ? jsonAnswer({ folders: listed.value.folders }) : errorAnswer(listed.error);
    }
    case "POST /_api/folders/make": {
      const done = await makeMyFolder({ token, csrf, name: body.name, parentId: body.parentId, space: spaceOf(body) }, context);
      return done.ok ? jsonAnswer({ folder: done.value }) : errorAnswer(done.error, true);
    }
    case "POST /_api/folders/rename": {
      const done = await renameMyFolder({ token, csrf, folderId: body.folderId, name: body.name, space: spaceOf(body) }, context);
      return done.ok ? jsonAnswer(done.value) : errorAnswer(done.error, true);
    }
    case "POST /_api/folders/delete": {
      const done = await deleteMyFolder({ token, csrf, folderId: body.folderId, space: spaceOf(body) }, context);
      return done.ok ? jsonAnswer(done.value) : errorAnswer(done.error, true);
    }
    case "POST /_api/folders/move": {
      const done = await moveMyItems({ token, csrf, pageIds: body.pageIds, folderIds: body.folderIds, to: body.to, space: spaceOf(body) }, context);
      return done.ok ? jsonAnswer(done.value) : errorAnswer(done.error, true);
    }
    case "GET /_api/keys": {
      const listed = await listMyKeys({ token }, context);
      if (!listed.ok) return errorAnswer(listed.error);
      const defaults = await listMyDefaultSpaces({ token }, context);
      if (!defaults.ok) return errorAnswer(defaults.error);
      return jsonAnswer({ keys: listed.value.keys.map((k) => ({ ...keyOf(k), defaultSpace: k.inUse ? defaultOf(defaults.value.defaults, "key", k.keyId) : null })), inUse: listed.value.inUse, max: listed.value.max, held: session.held });
    }
    // Making a key (T-0219, FDN-095): the one place a new key is written into an answer for script. It is in this one answer (`no-store`), which the Make a key dialog holds
    // in its own memory until it closes; no route returns an existing key. The capability is `makeMyKey`, with its own rules (name, five in use, a held session).
    case "POST /_api/keys/make": {
      const made = await makeMyKey({ token, csrf, name: body.name }, context);
      if (made.ok) return jsonAnswer({ key: made.value.key });
      return made.error.code === "held" ? refusal("held", 403) : errorAnswer(made.error);
    }
    case "POST /_api/keys/revoke": {
      const done = await revokeMyKey({ token, csrf, keyId: body.keyId }, context);
      return done.ok ? jsonAnswer({ ok: true }) : errorAnswer(done.error);
    }
    case "GET /_api/agents": {
      const listed = await listMyAgents({ token }, { ...context, grants: agentGrants(env) });
      if (!listed.ok) return errorAnswer(listed.error);
      const defaults = await listMyDefaultSpaces({ token }, context);
      if (!defaults.ok) return errorAnswer(defaults.error);
      return jsonAnswer({ agents: listed.value.agents.map((a) => ({ id: a.agentId, name: a.name, allowedAt: a.allowedAt, defaultSpace: defaultOf(defaults.value.defaults, "agent", a.agentId) })) });
    }
    // Where a key's or an agent's pages go when a publish names no space (T-0229, FDN-097): the person sets one of their own, or clears it with `space: null`. Never from a held session.
    case "POST /_api/default-space": {
      const done = await setMyCredentialDefaultSpace({ token, csrf, kind: body.kind, id: body.id, space: body.space }, { ...context, grants: agentGrants(env) });
      return done.ok ? jsonAnswer({ space: done.value.space }) : spaceError(done.error);
    }
    case "POST /_api/agents/revoke": {
      const done = await revokeMyAgent({ token, csrf, agentId: body.agentId }, { ...context, grants: agentGrants(env) });
      return done.ok ? jsonAnswer({ ok: true }) : errorAnswer(done.error);
    }
    case "GET /_api/account": {
      const listed = await listMyWays({ token }, context);
      if (!listed.ok) return errorAnswer(listed.error);
      const mine = listed.value;
      const have = mine.ways.map((w) => w.provider);
      const started = await readMyNewPages({ token }, context);
      if (!started.ok) return errorAnswer(started.error);
      return jsonAnswer({
        newPages: started.value.newPages,
        displayName: session.displayName,
        signInName: session.name,
        picture: session.picture === null ? null : { url: `/account/picture/${session.picture.id}`, from: session.picture.from },
        ways: mine.ways.map((w) => ({ provider: w.provider, label: w.label, name: w.name, addedAt: w.addedAt, how: w.how, removable: w.removable, hasPicture: w.hasPicture, holdUntil: w.holdUntil })),
        // What Add can offer: a way set up on this service that the account does not have yet. Each is a plain form post to today's route.
        add: providers.filter((p) => !have.includes(p.id) && p.ready(env)).map((p) => ({ provider: p.id, label: p.label })),
        matching: mine.matching,
        matchingLocked: mine.matchingLocked,
        notice: mine.joined !== null && mine.joined.notice ? { provider: mine.joined.provider, label: mine.joined.label, at: mine.joined.at, present: mine.joined.present } : null,
      });
    }
    case "POST /_api/account/new-pages": {
      const done = await setMyNewPages({ token, csrf, newPages: body.newPages }, context);
      return done.ok ? jsonAnswer(done.value) : errorAnswer(done.error, true);
    }
    case "POST /_api/account/name": {
      const done = await setDisplayName({ token, csrf, name: body.name }, context);
      return done.ok ? jsonAnswer({ name: done.value.name }) : errorAnswer(done.error, true);
    }
    case "POST /_api/account/picture": {
      const done = await setPictureFromProvider({ token, csrf, provider: body.provider }, context);
      return done.ok ? jsonAnswer({ ok: true }) : errorAnswer(done.error, true);
    }
    case "POST /_api/account/picture/remove": {
      const done = await removePicture({ token, csrf }, context);
      return done.ok ? jsonAnswer({ ok: true }) : errorAnswer(done.error);
    }
    case "POST /_api/account/ways/remove": {
      const done = await removeWay({ token, csrf, provider: body.provider }, context);
      // The sessions that came in by that way have ended: their chat sockets close (T-0263).
      if (done.ok) await recheckChats(env, session.accountId);
      if (!done.ok) return errorAnswer(done.error);
      // The session came in by the way it removed, so it ended: the cookie goes too, and the screen goes home.
      return jsonAnswer({ outcome: done.value.outcome, signedOut: done.value.signedOut === true, holdUntil: done.value.holdUntil ?? null }, 200, done.value.signedOut === true ? [noSession()] : []);
    }
    case "POST /_api/account/matching": {
      const done = await setMatching({ token, csrf, on: body.on }, context);
      return done.ok ? jsonAnswer({ matching: done.value.matching, locked: done.value.locked, held: done.value.held === true }) : errorAnswer(done.error);
    }
    default: {
      const done = await dismissWayNotice({ token, csrf, provider: body.provider }, context);
      return done.ok ? jsonAnswer({ ok: true }) : errorAnswer(done.error);
    }
  }
}

/** The screens, at the app's main addresses. */
const SCREENS = new Set(["/pages", "/browse", "/access", "/account"]);
/** The commenting view of one page (T-0119): the shell at its own address, so that it can be loaded and reloaded there. */
export const COMMENT_VIEW = /^\/pages\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/** The screen to manage one space (T-0220): the shell at its own address. Whether the person may see it is the routes' business, not the shell's. */
export const SPACE_VIEW = /^\/spaces\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/** `/open/<linkId>` (T-0250): a page's own link, opened in the app by the person who is signed in. Exactly a link id's shape; every other path is an unknown route. */
export const OPEN_VIEW = /^\/open\/[0-9a-hjkmnp-tv-z]{26}$/;
/** The assistant's screen (T-0264): its list, a new chat, and one chat. Whether the person may use it is the routes' business, not the shell's. */
export const ASSISTANT_VIEW = /^\/assistant(?:\/(?:new|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}))?$/;
/** Old addresses of a screen, each answered with a redirect to a fixed path of this origin. */
const MOVED: Record<string, string> = { "/next/pages": "/pages", "/next/access": "/access", "/next/account": "/account", "/keys": "/access" };
const isNext = (pathname: string) => pathname === "/next" || pathname.startsWith("/next/");
const isApi = (pathname: string) => pathname.startsWith("/_api/");
const isAsset = (pathname: string) => pathname.startsWith("/_app/");

/**
 * To the page view of the page behind a link, for a person who may see it (T-0250). Signed out, the link id is kept while they sign in, before anything is looked up,
 * so the answer says nothing about the link. With no right to the page it is the app's answer for an address with nothing at it. The target is only ever our own page view.
 */
async function openRoute(request: Request, env: Env, linkId: string): Promise<Response> {
  const token = cookieOf(request, SESSION);
  if ((await sessionOf(request, env)) === null || token === null) return redirect("/", [authorizeCookie(`open=${linkId}`)]);
  const found = await openMyPage({ token, linkId }, personContext(env));
  return found.ok ? redirect(`/pages/${found.value.artifactId}`) : notFound();
}

/**
 * Answers a request for the React app, or null: not an address of it, or not one it answers (then the caller falls
 * through to the unknown route, byte for byte as before).
 */
export async function handleReact(request: Request, env: Env): Promise<Response | null> {
  const { pathname, search } = new URL(request.url);
  if (pathname === "/favicon.svg" || pathname === "/favicon.ico") return favicon(request, pathname);
  if (isAsset(pathname)) return await asset(request, env, pathname);
  if (request.method === "GET" && OPEN_VIEW.test(pathname)) return await openRoute(request, env, pathname.slice("/open/".length));
  const api = isApi(pathname);
  const frame = FRAME_ROUTE.exec(pathname);
  if (frame) return await frameRoute(request, env, frame[1]!, search);
  // Only a GET of a screen or of an old address is the app's.
  if (!api && (request.method !== "GET" || !(SCREENS.has(pathname) || COMMENT_VIEW.test(pathname) || SPACE_VIEW.test(pathname) || ASSISTANT_VIEW.test(pathname) || pathname === "/keys" || isNext(pathname)))) return null;
  const session = await sessionOf(request, env);
  if (api) return await apiRoute(request, env, `${request.method} ${pathname}`, session);
  // A visitor with no session is sent home from every one of these addresses, as `/pages` always did.
  // A page's own address is kept while the person signs in, and they come back to it (R-0020 S12): exactly `/pages/<uuid>`, which `resumeTarget` checks again.
  // A domain home's "Sign in" (T-0273): of its address only a host name is kept, `/pages?domain=<name>`, and nothing is looked up before there is a session.
  const domain = session === null && pathname === "/pages" ? normalHost(new URLSearchParams(search).get("domain")) : null;
  if (domain !== null) return redirect("/", [authorizeCookie(`domain=${domain}`)]);
  if (session === null) return COMMENT_VIEW.test(pathname) ? redirect("/", [authorizeCookie(`page=${pathname.slice("/pages/".length)}`)]) : SPACE_VIEW.test(pathname) ? redirect("/", [authorizeCookie(`space=${pathname.slice("/spaces/".length)}`)]) : redirect("/");
  if (SCREENS.has(pathname) || COMMENT_VIEW.test(pathname) || SPACE_VIEW.test(pathname) || ASSISTANT_VIEW.test(pathname)) return shell(env, pathname);
  // An old address goes to the screen's main address with the query it came with (`?q=`, `?done=`); the target is never taken from the request.
  return redirect(Object.hasOwn(MOVED, pathname) ? `${MOVED[pathname]}${search}` : "/pages");
}
