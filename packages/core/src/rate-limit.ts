// How often one caller may ask (T-0238). The numbers and the rules are here, next to what they protect (AP-009); the counting itself
// is Cloudflare's Workers Rate Limiting binding, which an adapter hands in. Nothing here stores anything in D1, and there is no timer.
//
// What the binding does and does not do: it counts per Cloudflare location, approximately, over 10 or 60 seconds only. So these
// limits slow a caller down; they are not a quota (the daily quotas are ACCOUNT_LIMITS in capabilities.ts). A limiter that is absent
// (a test or local run without one) or that fails lets the request through: the service does not stop because counting did.
import { sha256Hex } from "./ids";
import type { AgentPrincipal } from "./auth";

/** One Rate Limiting binding, as much of it as is used. */
export interface RateLimiter {
  limit(options: { key: string; delta?: number }): Promise<{ success: boolean }>;
}

/**
 * Every limit, by the name of its binding (`ratelimits` in the two wrangler configs, which a test holds equal to these).
 * A burst window of 10 seconds and a long one of 60: the long one is what a caller gets if it never stops.
 */
export const RATE_LIMITS = {
  /** One publish key, account key, house key or allowed agent. */
  LIMIT_KEY_BURST: { limit: 200, period: 10 },
  LIMIT_KEY_SUSTAINED: { limit: 400, period: 60 },
  /** One signed-in browser session. Higher: the Pages screen asks for a picture for each page. */
  LIMIT_SESSION_BURST: { limit: 300, period: 10 },
  LIMIT_SESSION_SUSTAINED: { limit: 900, period: 60 },
  /** Refused credentials from one client address (the API and the viewer each count their own). */
  LIMIT_GUESS: { limit: 60, period: 60 },
  /** Sign-in, invite, Allow and token requests from one client address, counted whether or not they succeed. */
  LIMIT_SIGN_IN: { limit: 30, period: 60 },
} as const;

/** The most JSON-RPC messages one request to /mcp may hold: each counts, so that a batch is no way round the limit. */
export const MCP_BATCH_MAX = 10;

export type RateLimiters = Partial<Record<keyof typeof RATE_LIMITS, RateLimiter>>;

/** The one sentence a limited caller reads, whoever it is: it says nothing about whether a key, a session or a link exists. */
export const RATE_LIMITED_MESSAGE = "too many requests, so nothing was done. Wait a moment and try again.";

/** Refused for now; `retryAfter` is in seconds. */
export interface Limited {
  code: "limit_reached";
  message: string;
  retryAfter: number;
}

const limited = (retryAfter: number): Limited => ({ code: "limit_reached", message: RATE_LIMITED_MESSAGE, retryAfter });

async function over(limiter: RateLimiter | undefined, key: string, units: number): Promise<boolean> {
  if (!limiter) return false;
  try {
    return !(await limiter.limit({ key, ...(units > 1 && { delta: units }) })).success;
  } catch {
    return false;
  }
}

async function window(limiters: RateLimiters, burst: keyof typeof RATE_LIMITS, sustained: keyof typeof RATE_LIMITS, key: string, units: number): Promise<Limited | null> {
  if (await over(limiters[burst], key, units)) return limited(RATE_LIMITS[burst].period);
  if (await over(limiters[sustained], key, units)) return limited(RATE_LIMITS[sustained].period);
  return null;
}

/**
 * Counts a request of a found key or agent, by its own id and never by the secret: a person's key by the key's id, an allowed
 * agent by its grant's id, a house key (which has no id) by its label.
 */
export function countCaller(principal: AgentPrincipal, limiters: RateLimiters, units = 1): Promise<Limited | null> {
  return window(limiters, "LIMIT_KEY_BURST", "LIMIT_KEY_SUSTAINED", callerId(principal), units);
}

/** Who a found key or agent is, for counting: never the secret. */
export const callerId = (principal: AgentPrincipal): string =>
  principal.credential ? `${principal.credential.kind}:${principal.credential.id}` : `label:${principal.label}`;

/** Counts a request of a signed-in session, by the id the store keeps it under (a hash of its cookie), never by the cookie. */
export async function countSession(token: string, limiters: RateLimiters): Promise<Limited | null> {
  return window(limiters, "LIMIT_SESSION_BURST", "LIMIT_SESSION_SUSTAINED", `session:${await sha256Hex(token)}`, 1);
}

/** Counts a sign-in, invite, Allow or token request by the client address. With no address (never so behind Cloudflare) nothing is counted. */
export async function countSignIn(address: string | null, limiters: RateLimiters): Promise<Limited | null> {
  if (address === null) return null;
  return (await over(limiters.LIMIT_SIGN_IN, `address:${address}`, 1)) ? limited(RATE_LIMITS.LIMIT_SIGN_IN.period) : null;
}

// The addresses that guessed too often, and until when. The binding cannot be asked without counting, and a request has to be
// refused before its lookup, so a refusal is remembered here: in this isolate's memory, per limiter. Another isolate learns of an
// address with its next refused credential. Lost with the isolate, which only means one more lookup.
const blocked = new WeakMap<RateLimiter, Map<string, number>>();
const BLOCKED_MAX = 1000;

/** Whether this address is refused for now because of earlier guesses. Ask before looking a credential or link up. */
export function guessingBlocked(address: string | null, limiters: RateLimiters, now: number): Limited | null {
  if (address === null || !limiters.LIMIT_GUESS) return null;
  const until = blocked.get(limiters.LIMIT_GUESS)?.get(address);
  return until !== undefined && now < until ? limited(Math.ceil((until - now) / 1000)) : null;
}

/** Counts a refused credential or an unknown link against the client address; past the limit the address is blocked for a window. */
export async function noteGuess(address: string | null, limiters: RateLimiters, now: number): Promise<Limited | null> {
  const limiter = limiters.LIMIT_GUESS;
  if (address === null || !limiter || !(await over(limiter, `address:${address}`, 1))) return null;
  let map = blocked.get(limiter);
  if (!map) blocked.set(limiter, (map = new Map()));
  // A bound on memory: the oldest goes, which only costs that address one more lookup.
  if (map.size >= BLOCKED_MAX) map.delete(map.keys().next().value!);
  map.set(address, now + RATE_LIMITS.LIMIT_GUESS.period * 1000);
  return limited(RATE_LIMITS.LIMIT_GUESS.period);
}
