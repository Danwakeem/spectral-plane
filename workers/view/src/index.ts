// First, before anything else loads: see packages/core/src/log-guard.ts.
import "@spectral/core/log-guard";
// The artifact origin (R-0003 §1.1): untrusted HTML is served here and nowhere
// else. No storage bindings; links are resolved by spectral-api over RPC.
// Logging goes through logEvent only: the path holds the capability (R-0003 §1.4).
import { logEvent } from "@spectral/core/log";
import { withSecurityHeaders } from "./security-headers";

export interface Env {
  /** spectral-api's ViewResolver entrypoint. */
  API: { resolve(linkId: string): Promise<Uint8Array | null> };
  /** This Worker's public origin, named in the CSP. Never taken from the request. */
  ARTIFACT_ORIGIN: string;
}

// Non-200 bodies are fixed text, never artifact bytes.
function text(body: string, status: number, headers: Record<string, string> = {}): Response {
  return new Response(body, { status, headers: { "Content-Type": "text/plain; charset=utf-8", ...headers } });
}

async function route(request: Request, env: Env): Promise<Response> {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return text("Method not allowed\n", 405, { Allow: "GET, HEAD" });
  }
  const { pathname } = new URL(request.url);
  if (pathname === "/robots.txt") return text("User-agent: *\nDisallow: /\n", 200);
  const linkId = /^\/a\/([^/]+)$/.exec(pathname)?.[1];
  const html = linkId ? await env.API.resolve(linkId) : null;
  if (!html) return text("Not found\n", 404);
  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8" } });
}

export default {
  async fetch(request, env) {
    let response: Response;
    try {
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
