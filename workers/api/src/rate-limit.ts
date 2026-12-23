// Where each request is counted (T-0238), before any route does its work. An adapter (AP-009): which limit, by which identity and at
// what number is decided in packages/core/src/rate-limit.ts; this file says which requests carry which credential.
import { countCaller, countSession, countSignIn, guessingBlocked, MCP_BATCH_MAX, noteGuess, type Limited } from "@spectral/core";
import { cookieOf, html, SESSION, sessionOf } from "./app";
import { bearerOf, principalOf, readBody } from "./context";
import type { Env } from "./env";
import { isAppHost } from "./host";

// Requests that read no session: files, the icon and the style sheet.
const NO_SESSION = /^\/(?:_app\/|favicon\.|app\.css$)/;
// Counted by address however they end: they sign in, take up an invite, allow an agent or trade a token.
const SIGN_IN = /^\/(?:auth\/|invite\/|authorize$|oauth\/token$)/;

/** The `429` to send, or null to carry on. */
export async function rateLimit(request: Request, env: Env): Promise<Response | null> {
  const { pathname } = new URL(request.url);
  // Cloudflare sets it, and a caller cannot. It is the only identity a caller without a valid credential has.
  const address = request.headers.get("cf-connecting-ip");

  if (pathname === "/mcp" || pathname === "/v1" || pathname.startsWith("/v1/")) {
    // With no key or token nothing is looked up, and the route answers as it always did.
    if (bearerOf(request) === null) return null;
    const blocked = guessingBlocked(address, env, Date.now());
    if (blocked) return refused(blocked);
    const principal = await principalOf(request, env);
    if (!principal) return refusedOrNull(await noteGuess(address, env, Date.now()));
    const limited = await countCaller(principal, env);
    if (limited) return refused(limited);
    return pathname === "/mcp" && request.method === "POST" ? await countBatch(request, env, principal) : null;
  }

  if (!isAppHost(request, env) || NO_SESSION.test(pathname)) return null;
  const app = pathname !== "/oauth/token" && !pathname.startsWith("/_api/");
  if (SIGN_IN.test(pathname)) {
    const limited = await countSignIn(address, env);
    if (limited) return refused(limited, app);
  }
  const token = cookieOf(request, SESSION);
  if (token === null) return null;
  const blocked = guessingBlocked(address, env, Date.now());
  if (blocked) return refused(blocked, app);
  const limited = (await sessionOf(request, env)) ? await countSession(token, env) : await noteGuess(address, env, Date.now());
  return limited ? refused(limited, app) : null;
}

/** Each message of a JSON-RPC batch counts, and a batch has a most. */
async function countBatch(request: Request, env: Env, principal: NonNullable<Awaited<ReturnType<typeof principalOf>>>): Promise<Response | null> {
  // A copy: the body stays for the MCP handler. One over the transport cap is that handler's to refuse.
  const body = await readBody(request.clone());
  if (body === null || !body.trimStart().startsWith("[")) return null;
  let messages: unknown;
  try {
    messages = JSON.parse(body);
  } catch {
    return null;
  }
  if (!Array.isArray(messages) || messages.length < 2) return null;
  if (messages.length > MCP_BATCH_MAX) {
    return Response.json({ error: { code: "invalid_request", message: `one request may hold at most ${MCP_BATCH_MAX} messages` } }, { status: 400, headers: { "Cache-Control": "no-store" } });
  }
  return refusedOrNull(await countCaller(principal, env, messages.length - 1));
}

const refusedOrNull = (limited: Limited | null) => (limited ? refused(limited) : null);

/** The answer: the API's error shape with `Retry-After`, or, for a page a person opened, a plain sentence. */
function refused({ code, message, retryAfter }: Limited, page = false): Response {
  const response = page
    ? html("Too many requests", "<h1>Too many requests</h1>\n<p>Nothing was done. Wait a minute, then try again.</p>", 429)
    : Response.json({ error: { code, message } }, { status: 429, headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
  response.headers.set("Retry-After", String(retryAfter));
  return response;
}
