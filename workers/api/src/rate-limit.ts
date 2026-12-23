// Where each request is counted (T-0238), before any route does its work. An adapter (AP-009): which limit, by which identity and at
// what number is decided in packages/core/src/rate-limit.ts; this file says which requests carry which credential.
import { ANYONE, countCaller, countSession, countSignIn, guessingBlocked, MCP_BATCH_MAX, noteGuess, type AgentPrincipal, type Limited } from "@spectral/core";
import { note, noteCaller } from "./abuse";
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
    if (blocked) {
      await note(env, { kind: "limited", subject: ANYONE, seldom: true });
      return refused(blocked);
    }
    const principal = await principalOf(request, env);
    if (!principal) return refusedOrNull(await noteRefused(address, env));
    const limited = await countCaller(principal, env);
    await noteCaller(env, principal, 1, limited !== null);
    if (limited) return refused(limited);
    return pathname === "/mcp" && request.method === "POST" ? await countBatch(request, env, principal) : null;
  }

  if (!isAppHost(request, env) || NO_SESSION.test(pathname)) return null;
  const app = pathname !== "/oauth/token" && !pathname.startsWith("/_api/");
  if (SIGN_IN.test(pathname)) {
    const limited = await countSignIn(address, env);
    if (limited) {
      await note(env, { kind: "limited", subject: ANYONE });
      return refused(limited, app);
    }
  }
  const token = cookieOf(request, SESSION);
  if (token === null) return null;
  const blocked = guessingBlocked(address, env, Date.now());
  if (blocked) {
    await note(env, { kind: "limited", subject: ANYONE, seldom: true });
    return refused(blocked, app);
  }
  const session = await sessionOf(request, env);
  if (!session) {
    const guess = await noteRefused(address, env);
    return guess ? refused(guess, app) : null;
  }
  const limited = await countSession(token, env);
  // A browser is not one credential to revoke, so its refusals are kept by the person's account.
  if (limited) await note(env, { kind: "limited", subject: `account:${session.accountId}`, account: session.accountId });
  return limited ? refused(limited, app) : null;
}

/** A key, token or cookie that was not accepted: counted against the address, and in the day's signs as one refusal of either sort. */
async function noteRefused(address: string | null, env: Env): Promise<Limited | null> {
  const limited = await noteGuess(address, env, Date.now());
  await note(env, { kind: limited ? "limited" : "refused", subject: ANYONE });
  return limited;
}

/** Each message of a JSON-RPC batch counts, and a batch has a most. */
async function countBatch(request: Request, env: Env, principal: AgentPrincipal): Promise<Response | null> {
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
  const limited = await countCaller(principal, env, messages.length - 1);
  await noteCaller(env, principal, messages.length - 1, limited !== null);
  return refusedOrNull(limited);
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
