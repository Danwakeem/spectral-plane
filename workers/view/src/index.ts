// First, before anything else loads: see packages/core/src/log-guard.ts.
import "@spectral/core/log-guard";
// The artifact origin (R-0003 §1.1): untrusted HTML is served here and nowhere
// else. No storage bindings; links are resolved by spectral-api over RPC.
// Logging goes through logEvent only: the path holds the capability (R-0003 §1.4).
import { logEvent } from "@spectral/core/log";
import { SDK_FILES } from "@spectral/core/sdk-files";
import { STATE_ANSWER_HEADERS } from "./header-constants";
import { withSecurityHeaders } from "./security-headers";

export interface Env {
  /** spectral-api's ViewResolver entrypoint. */
  API: {
    resolve(linkId: string): Promise<Uint8Array | null>;
    resolveImage(imageId: string): Promise<{ contentType: string; bytes: Uint8Array } | null>;
    /** A page's state for a guest, or null for a link that is unknown or taken down. */
    readState(linkId: string): Promise<StateAnswer>;
    /** A guest's change, from the request body as sent. Null as readState. */
    writeState(linkId: string, body: Uint8Array): Promise<StateAnswer>;
  };
  /** This Worker's public origin, named in the CSP. Never taken from the request. */
  ARTIFACT_ORIGIN: string;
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
const STATE_STATUS: Record<string, number> = { invalid_request: 400, not_found: 404, conflict: 409, too_large: 413 };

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
  if (pathname === "/robots.txt") return text(ROBOTS_TXT, 200);
  const imageId = /^\/i\/([^/]+)$/.exec(pathname)?.[1];
  if (imageId) return picture(await env.API.resolveImage(imageId));
  const linkId = /^\/a\/([^/]+)$/.exec(pathname)?.[1];
  const html = linkId ? await env.API.resolve(linkId) : null;
  if (!html) return notFound();
  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8" } });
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
    return withSecurityHeaders(response, env.ARTIFACT_ORIGIN);
  },
} satisfies ExportedHandler<Env>;
