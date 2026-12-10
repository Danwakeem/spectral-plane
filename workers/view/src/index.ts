// First, before anything else loads: see packages/core/src/log-guard.ts.
import "@spectral/core/log-guard";
// The artifact origin (R-0003 §1.1): untrusted HTML is served here and nowhere
// else. No storage bindings; links are resolved by spectral-api over RPC.
// Logging goes through logEvent only: the path holds the capability (R-0003 §1.4).
import { logEvent } from "@spectral/core/log";
import { SDK_FILES } from "@spectral/core/sdk-files";
import { withSecurityHeaders } from "./security-headers";

export interface Env {
  /** spectral-api's ViewResolver entrypoint. */
  API: {
    resolve(linkId: string): Promise<Uint8Array | null>;
    resolveImage(imageId: string): Promise<{ contentType: string; bytes: Uint8Array } | null>;
  };
  /** This Worker's public origin, named in the CSP. Never taken from the request. */
  ARTIFACT_ORIGIN: string;
  /** The vendored UI SDK and its _headers (assets/). Reached only through sdkFile. */
  ASSETS: { fetch(request: Request): Promise<Response> };
}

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

async function route(request: Request, env: Env): Promise<Response> {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return text("Method not allowed\n", 405, { Allow: "GET, HEAD" });
  }
  const { pathname } = new URL(request.url);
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
