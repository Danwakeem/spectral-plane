// Where each request is counted (T-0238), before any route does its work. An adapter (AP-009): which limit, by which identity and at
// what number is decided in packages/core/src/rate-limit.ts; this file says which requests carry which credential.
import { ANYONE, countCaller, countedRequests, countSession, countSignIn, guessingBlocked, MCP_BATCH_MAX, noteGuess, type AgentPrincipal, type Limited } from "@spectral/core";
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
export async function rateLimit(request: Request, env: Env, ctx?: ExecutionContext): Promise<Response | null> {
  const { pathname } = new URL(request.url);
  // Cloudflare sets it, and a caller cannot. It is the only identity a caller without a valid credential has.
  const address = request.headers.get("cf-connecting-ip");

  if (pathname === "/mcp" || pathname === "/v1" || pathname.startsWith("/v1/")) {
    // With no key or token nothing is looked up, and the route answers as it always did.
    if (bearerOf(request) === null) return null;
    const blocked = guessingBlocked(address, env, Date.now());
    if (blocked) {
      await note(env, ctx, { kind: "limited", subject: ANYONE, seldom: true });
      return refused(blocked);
    }
    const principal = await principalOf(request, env);
    if (!principal) return refusedOrNull(await noteRefused(address, env, ctx));
    const limited = await countCaller(principal, env);
    if (limited) {
      // Refused unread, so it counts as one request, a waiting agent's check too.
      await noteCaller(env, ctx, principal, 1, true);
      return refused(limited);
    }
    const messages = pathname === "/mcp" && request.method === "POST" ? await messagesOf(request) : [];
    // The first message, or the request itself where there is no message to read.
    await noteCaller(env, ctx, principal, messages.length ? countedRequests(messages.slice(0, 1)) : 1, false);
    return await countBatch(env, ctx, principal, messages);
  }

  if (!isAppHost(request, env) || NO_SESSION.test(pathname)) return null;
  const app = pathname !== "/oauth/token" && !pathname.startsWith("/_api/");
  if (SIGN_IN.test(pathname)) {
    const limited = await countSignIn(address, env);
    if (limited) {
      await note(env, ctx, { kind: "limited", subject: ANYONE });
      return refused(limited, app);
    }
  }
  const token = cookieOf(request, SESSION);
  if (token === null) return null;
  const blocked = guessingBlocked(address, env, Date.now());
  if (blocked) {
    await note(env, ctx, { kind: "limited", subject: ANYONE, seldom: true });
    return refused(blocked, app);
  }
  const session = await sessionOf(request, env);
  if (!session) {
    const guess = await noteRefused(address, env, ctx);
    return guess ? refused(guess, app) : null;
  }
  const limited = await countSession(token, env);
  // A browser is not one credential to revoke, so its refusals are kept by the person's account.
  if (limited) await note(env, ctx, { kind: "limited", subject: `account:${session.accountId}`, account: session.accountId });
  return limited ? refused(limited, app) : null;
}

/** A key, token or cookie that was not accepted: counted against the address, and in the day's signs as one refusal of either sort. */
async function noteRefused(address: string | null, env: Env, ctx: ExecutionContext | undefined): Promise<Limited | null> {
  const limited = await noteGuess(address, env, Date.now());
  await note(env, ctx, { kind: limited ? "limited" : "refused", subject: ANYONE });
  return limited;
}

// A waiting agent's check is far smaller than this, so no larger single message is parsed a second time here.
const CHECK_MAX = 16_384;

/** The messages of an MCP body, as far as counting needs them: a batch's, or the one small message that may be a waiting agent's check. */
async function messagesOf(request: Request): Promise<unknown[]> {
  // A copy: the body stays for the MCP handler. One over the transport cap is that handler's to refuse.
  const body = await readBody(request.clone());
  if (body === null) return [];
  const batch = body.trimStart().startsWith("[");
  if (!batch && body.length > CHECK_MAX) return [];
  try {
    const parsed: unknown = JSON.parse(body);
    return Array.isArray(parsed) ? parsed : [parsed];
  } catch {
    return [];
  }
}

/** Each further message of a JSON-RPC batch counts, and a batch has a most. */
async function countBatch(env: Env, ctx: ExecutionContext | undefined, principal: AgentPrincipal, messages: unknown[]): Promise<Response | null> {
  if (messages.length < 2) return null;
  if (messages.length > MCP_BATCH_MAX) {
    return Response.json({ error: { code: "invalid_request", message: `one request may hold at most ${MCP_BATCH_MAX} messages` } }, { status: 400, headers: { "Cache-Control": "no-store" } });
  }
  const limited = await countCaller(principal, env, messages.length - 1);
  await noteCaller(env, ctx, principal, countedRequests(messages.slice(1)), limited !== null);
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
