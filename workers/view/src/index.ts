// First, before anything else loads: see packages/core/src/log-guard.ts.
import "@spectral/core/log-guard";
// The artifact origin (R-0003 §1.1): untrusted HTML is served here and nowhere
// else. No storage bindings; links are resolved by spectral-api over RPC.
// Logging goes through logEvent only: the path holds the capability (R-0003 §1.4).
import { logEvent } from "@spectral/core/log";
import { addPreviewTags, previewTags } from "@spectral/core/preview-tags";
import { SDK_FILES } from "@spectral/core/sdk-files";
import { FAVICON_SVG, faviconIco } from "./favicon";
import { FAVICON_HEADERS, STATE_ANSWER_HEADERS } from "./header-constants";
import { withPageSecurityHeaders, withSecurityHeaders } from "./security-headers";

export interface Env {
  /** spectral-api's ViewResolver entrypoint. */
  API: {
    resolve(linkId: string): Promise<Uint8Array | null>;
    /** The page with what its link preview needs, or null: the same rule as `resolve` (T-0112). */
    resolvePage(linkId: string): Promise<{ html: Uint8Array; version: number; previewSlot: number; hasScreenshot: boolean; pictureVersion?: number | null } | null>;
    /** The JPEG screenshot of the page behind a link, or null: answers when `resolvePage` does and there is one. */
    resolvePreview(linkId: string): Promise<Uint8Array | null>;
    resolveImage(imageId: string): Promise<{ contentType: string; bytes: Uint8Array } | null>;
    /** A page's state for a guest, or null for a link that is unknown or taken down. */
    readState(linkId: string): Promise<StateAnswer>;
    /** A guest's change, from the request body as sent. Null as readState. */
    writeState(linkId: string, body: Uint8Array): Promise<StateAnswer>;
  };
  /** This Worker's public origin, named in the CSP. Never taken from the request. */
  ARTIFACT_ORIGIN: string;
  /** The management app's origin, where the bare root sends a visitor (T-0143). Configured; never taken from the request. */
  APP_ORIGIN: string;
  /** The vendored UI SDK and its _headers (assets/). Reached only through sdkFile. */
  ASSETS: { fetch(request: Request): Promise<Response> };
}

/** What the API says of a page's state (workers/api/src/view.ts). */
type StateAnswer = { ok: true; value: unknown } | { ok: false; error: { code: string; message: string } } | null;

const SDK = new Set(SDK_FILES);

/**
 * A vendored SDK file, with the headers assets/_headers gives it, or null.
 * This is the one response that does not get the viewer's header set, so the
 * path must be exactly a listed one: no prefix, decoding or normalizing.
 * Asset serving never sees any other path, because it answers a differently
 * encoded one with a redirect (run_worker_first puts this Worker in front).
 */
async function sdkFile(request: Request, env: Env): Promise<Response | null> {
  if (request.method !== "GET" && request.method !== "HEAD") return null;
  const url = new URL(request.url);
  if (!SDK.has(url.pathname)) return null;
  // The encoding asset serving treats as canonical; anything else it redirects.
  const canonical = url.pathname.split("/").map(encodeURIComponent).join("/");
  // Nothing of the caller's request is passed on but the method.
  const asset = await env.ASSETS.fetch(new Request(url.origin + canonical, { method: request.method }));
  return asset.status === 200 ? asset : null;
}

// Non-200 bodies are fixed text, never artifact bytes.
function text(body: string, status: number, headers: Record<string, string> = {}): Response {
  return new Response(body, { status, headers: { "Content-Type": "text/plain; charset=utf-8", ...headers } });
}

// Search engines and other crawlers get nothing. The bots that build a preview
// when someone shares a link may fetch artifacts and their preview images, and nothing else (FDN-028;
// sources and what is unverified in R-0003 §1.4). Every response but the SDK
// files still says "X-Robots-Tag: noindex, nofollow". "Allow" comes first for
// parsers that stop at the first rule that matches.
const PREVIEW_BOTS = [
  "Slackbot-LinkExpanding",
  "Twitterbot",
  "facebookexternalhit",
  "WhatsApp",
  "LinkedInBot",
  "Discordbot",
  "TelegramBot",
];
const ROBOTS_TXT = `${PREVIEW_BOTS.map((bot) => `User-agent: ${bot}\n`).join("")}Allow: /a/
Allow: /i/
Disallow: /

User-agent: *
Disallow: /
`;

const FAVICON_PATHS = new Set(["/favicon.svg", "/favicon.ico"]);

const notFound = () => text("Not found\n", 404);

// The types a preview image may be, whatever the API says: nothing a browser could run.
const IMAGE_TYPES = new Set(["image/png", "image/jpeg"]);

/** A publisher's preview image (R-0005 §7). Behind no flag: public pages keep naming it. */
function picture(image: { contentType: string; bytes: Uint8Array } | null): Response {
  if (!image || !IMAGE_TYPES.has(image.contentType)) return notFound();
  return new Response(image.bytes, { headers: { "Content-Type": image.contentType } });
}

// The cap on a guest's request body, checked in the core too (R-0007 §4.2).
const MAX_STATE_BODY = 4096;
const STATE_STATUS: Record<string, number> = { invalid_request: 400, not_found: 404, conflict: 409, too_large: 413, refused: 403 };

/** At most MAX_STATE_BODY + 1 bytes of the body: enough for the core to see that it is too long. */
async function cappedBody(request: Request): Promise<Uint8Array> {
  const chunks: Uint8Array[] = [];
  let length = 0;
  const reader = request.body?.getReader();
  while (reader && length <= MAX_STATE_BODY) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    length += value.byteLength;
  }
  await reader?.cancel();
  const body = new Uint8Array(Math.min(length, MAX_STATE_BODY + 1));
  let at = 0;
  for (const chunk of chunks) {
    const part = chunk.subarray(0, body.length - at);
    body.set(part, at);
    at += part.length;
  }
  return body;
}

/**
 * A page's state (R-0007 §4.2). A link that is unknown or taken down gets the same plain 404 as
 * /a/. Everything else is JSON, never a redirect. Any origin may read the answer, because the page
 * runs in a sandbox whose origin is "null"; requests carry no cookie, and the API sends no such permission.
 */
async function state(request: Request, env: Env, linkId: string): Promise<Response> {
  const answer =
    request.method === "POST"
      ? await env.API.writeState(linkId, await cappedBody(request))
      : await env.API.readState(linkId);
  let response: Response;
  if (!answer) response = notFound();
  else if (answer.ok) response = Response.json(answer.value);
  else response = Response.json({ error: answer.error }, { status: STATE_STATUS[answer.error.code] ?? 500 });
  for (const [name, value] of STATE_ANSWER_HEADERS) response.headers.set(name, value);
  return response;
}

/**
 * A live page, as stored, or with the link preview's one fixed string added after its first `<head>` start tag when
 * its version asks for it and has a screenshot (R-0018 §8.3). The string is built from this Worker's own origin, the link id
 * `resolvePage` already matched and a whole number. If the page cannot be rewritten, it is served as stored.
 */
async function page(env: Env, linkId: string): Promise<Response> {
  const viewed = await env.API.resolvePage(linkId);
  if (!viewed) return notFound();
  let html = viewed.html;
  const slot = viewed.previewSlot === 1 || viewed.previewSlot === 2 ? viewed.previewSlot : 0;
  const tags = slot !== 0 && viewed.hasScreenshot ? previewTags(env.ARTIFACT_ORIGIN, linkId, viewed.pictureVersion ?? viewed.version, slot) : null;
  if (tags) {
    try {
      html = await addPreviewTags(html, tags);
    } catch {
      // Served as stored.
    }
  }
  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8" } });
}

/** The page's screenshot, for the picture a link preview shows. It answers exactly when the page does. */
async function preview(env: Env, linkId: string): Promise<Response> {
  const bytes = await env.API.resolvePreview(linkId);
  if (!bytes) return notFound();
  return new Response(bytes, { headers: { "Content-Type": "image/jpeg" } });
}

/** The planet, for a browser that shows an icon for a page that names none. Fixed bytes: nothing of the request is read. */
function favicon(pathname: string): Response | null {
  if (pathname === "/favicon.svg") return new Response(FAVICON_SVG, { headers: { "Content-Type": "image/svg+xml" } });
  if (pathname === "/favicon.ico") return new Response(faviconIco(), { headers: { "Content-Type": "image/x-icon" } });
  return null;
}

async function route(request: Request, env: Env): Promise<Response> {
  const { pathname } = new URL(request.url);
  const stateId = /^\/s\/([^/]+)$/.exec(pathname)?.[1];
  if (stateId) {
    if (request.method === "GET" || request.method === "HEAD" || request.method === "POST") {
      return state(request, env, stateId);
    }
    return text("Method not allowed\n", 405, { Allow: "GET, HEAD, POST" });
  }
  if (request.method !== "GET" && request.method !== "HEAD") {
    return text("Method not allowed\n", 405, { Allow: "GET, HEAD" });
  }
  // The bare root has no page of its own: it sends a visitor to the app. Only exactly "/", to the configured origin, no query carried.
  if (pathname === "/") return new Response(null, { status: 302, headers: { Location: env.APP_ORIGIN + "/" } });
  if (pathname === "/robots.txt") return text(ROBOTS_TXT, 200);
  const icon = favicon(pathname);
  if (icon) return icon;
  const imageId = /^\/i\/([^/]+)$/.exec(pathname)?.[1];
  if (imageId) return picture(await env.API.resolveImage(imageId));
  const previewOf = /^\/a\/([^/]+)\/preview\.jpg$/.exec(pathname)?.[1];
  if (previewOf) return preview(env, previewOf);
  const linkId = /^\/a\/([^/]+)$/.exec(pathname)?.[1];
  return linkId ? page(env, linkId) : notFound();
}

export default {
  async fetch(request, env) {
    let response: Response;
    try {
      const file = await sdkFile(request, env);
      if (file) return file;
      response = await route(request, env);
    } catch {
      // The error is deliberately not bound: nothing in it may be logged.
      logEvent("error", 500, "view_request");
      response = text("Internal error\n", 500);
    }
    if (request.method === "HEAD") response = new Response(null, response);
    const { pathname } = new URL(request.url);
    // A live page, and nothing else, also lets the browser load the planet for its tab (T-0117). A taken-down or unknown link is a 404 and keeps the plain set.
    const livePage = response.status === 200 && /^\/a\/[^/]+$/.test(pathname);
    const secured = (livePage ? withPageSecurityHeaders : withSecurityHeaders)(response, env.ARTIFACT_ORIGIN);
    // The planet never changes under its address and holds nothing of anyone's: the one answer a browser may keep.
    if (response.status === 200 && FAVICON_PATHS.has(pathname)) {
      for (const [name, value] of FAVICON_HEADERS) secured.headers.set(name, value);
    }
    return secured;
  },
} satisfies ExportedHandler<Env>;
