// Feature flags: OpenFeature over PostHog's public /flags endpoint (R-0003 §3.5).
// Adapter-level only: packages/core and security headers never read flags (AP-009).
// Everything fails closed: any doubt about PostHog's answer means the default (off).
import {
  ErrorCode,
  OpenFeature,
  StandardResolutionReasons,
  type Client,
  type EvaluationContext,
  type JsonValue,
  type Provider,
  type ResolutionDetails,
} from "@openfeature/server-sdk";
import type { AgentPrincipal } from "@spectral/core";
import { logFlagFailure, type FlagFailure, type FlagKey } from "@spectral/core/log";
import type { Env } from "./env";

export const FLAGS_URL = "https://us.i.posthog.com/flags?v=2";
/** A cached value is never reused this long after it was requested (per isolate). */
export const FLAG_TTL_MS = 30_000;
export const FLAG_TIMEOUT_MS = 1_000;

const failed = <T>(value: T, errorCode: ErrorCode): ResolutionDetails<T> => ({
  value,
  errorCode,
  reason: StandardResolutionReasons.ERROR,
});

export class PostHogFlagsProvider implements Provider {
  readonly runsOn = "server";
  readonly metadata = { name: "posthog-flags" };
  // Holds only successful, complete answers. Values, never promises: workerd does
  // not let one request wait on another request's I/O.
  readonly #cache = new Map<string, { value: boolean; requestedAt: number }>();
  readonly #token: string | undefined;
  readonly #now: () => number;

  constructor(token: string | undefined, now: () => number = Date.now) {
    this.#token = token;
    this.#now = now;
  }

  async resolveBooleanEvaluation(
    flagKey: string,
    defaultValue: boolean,
    context: EvaluationContext,
  ): Promise<ResolutionDetails<boolean>> {
    const distinctId = context.targetingKey;
    if (!this.#token) return failed(defaultValue, ErrorCode.PROVIDER_NOT_READY);
    if (!distinctId) return failed(defaultValue, ErrorCode.TARGETING_KEY_MISSING);

    const cacheKey = JSON.stringify([flagKey, distinctId]);
    const requestedAt = this.#now();
    const cached = this.#cache.get(cacheKey);
    if (cached && requestedAt - cached.requestedAt < FLAG_TTL_MS) {
      return { value: cached.value, reason: StandardResolutionReasons.CACHED };
    }

    // Every lookup that ends without a complete answer says why, and nothing else.
    const unanswered = (reason: FlagFailure, errorCode = ErrorCode.GENERAL) => {
      logFlagFailure(flagKey as FlagKey, reason);
      return failed(defaultValue, errorCode);
    };
    // Covers the response body too.
    const signal = AbortSignal.timeout(FLAG_TIMEOUT_MS);
    let response: Response | undefined;
    try {
      response = await fetch(FLAGS_URL, {
        method: "POST",
        redirect: "manual",
        headers: { "Content-Type": "application/json" },
        // Only the public token, the flag key and the distinct id leave the Worker.
        body: JSON.stringify({
          api_key: this.#token,
          distinct_id: distinctId,
          // So that distinct_id conditions match without PostHog ever having seen an event.
          person_properties: { distinct_id: distinctId },
          flag_keys_to_evaluate: [flagKey],
          geoip_disable: true,
        }),
        signal,
      });
      if (!response.ok) {
        await response.body?.cancel();
        return unanswered("status");
      }
      const body = await response.json<{
        flags: Record<string, { enabled?: unknown }>;
        errorsWhileComputingFlags?: unknown;
        quotaLimited?: unknown;
      }>();
      // Either of these makes the whole response untrusted.
      if (body.quotaLimited !== undefined) return unanswered("quota");
      if (body.errorsWhileComputingFlags !== false) return unanswered("errors");
      if (!Object.hasOwn(body.flags, flagKey)) return unanswered("missing", ErrorCode.FLAG_NOT_FOUND);
      const value = body.flags[flagKey]?.enabled;
      if (typeof value !== "boolean") return unanswered("malformed", ErrorCode.PARSE_ERROR);
      this.#cache.set(cacheKey, { value, requestedAt });
      return { value, reason: StandardResolutionReasons.TARGETING_MATCH };
    } catch {
      // Timeout, network error or a body that is not the expected JSON. The error itself is not logged.
      return unanswered(signal.aborted ? "timeout" : response ? "malformed" : "network");
    }
  }

  // Only boolean flags are supported.
  async resolveStringEvaluation(_key: string, defaultValue: string) {
    return failed(defaultValue, ErrorCode.TYPE_MISMATCH);
  }

  async resolveNumberEvaluation(_key: string, defaultValue: number) {
    return failed(defaultValue, ErrorCode.TYPE_MISMATCH);
  }

  async resolveObjectEvaluation<T extends JsonValue>(_key: string, defaultValue: T) {
    return failed(defaultValue, ErrorCode.TYPE_MISMATCH);
  }
}

/**
 * The only identifiers ever sent to PostHog: a publish-key label (`agent:<name>`,
 * `e2e`, or `user:<account id>`, a random id) or the constant `guest`. Never a key, link id, IP or User-Agent.
 */
export function flagDistinctId(principal: AgentPrincipal | null): string {
  const label = principal?.label ?? "";
  return /^(e2e|agent:[A-Za-z0-9._-]+|user:[0-9a-f-]{36})$/.test(label) ? label : "guest";
}

let client: Client | undefined;

/** Drops the registered provider and with it the cache. For tests. */
export function resetFlags(): void {
  client = undefined;
  guestAnswers.clear();
}

export type { FlagKey };

/** Whether a flag is on for this caller. Never throws; off whenever in doubt. */
export async function isFlagEnabled(env: Env, flagKey: FlagKey, principal: AgentPrincipal | null): Promise<boolean> {
  try {
    if (!client) {
      OpenFeature.setProvider("spectral", new PostHogFlagsProvider(env.POSTHOG_PROJECT_TOKEN));
      client = OpenFeature.getClient("spectral");
    }
    return await client.getBooleanValue(flagKey, false, { targetingKey: flagDistinctId(principal) });
  } catch {
    return false;
  }
}

// The flag for OAuth connectors is asked about before any caller is known (the metadata, the token endpoint and the
// challenge on /mcp), so every such question is for `guest`: the flag is on for everyone or for no one. Its answer
// is kept here, off as well as on, for as long as the provider keeps a good one: the provider keeps nothing when
// PostHog does not answer or does not know the flag, and an absent flag must not cost a PostHog call per request.
// A value, never a promise: one request cannot wait on another's I/O.
const guestAnswers = new Map<FlagKey, { value: boolean; at: number }>();

/** A flag asked about before any caller is known: for `guest`, its answer kept as described above. Off whenever in doubt. */
export async function isGuestFlagEnabled(env: Env, flagKey: FlagKey): Promise<boolean> {
  const now = Date.now();
  const kept = guestAnswers.get(flagKey);
  if (kept && now - kept.at < FLAG_TTL_MS) return kept.value;
  const value = await isFlagEnabled(env, flagKey, null);
  guestAnswers.set(flagKey, { value, at: now });
  return value;
}

/** Whether OAuth for connectors is switched on (`spectral-oauth-connectors`). Off whenever in doubt. */
export const isOauthEnabled = (env: Env) => isGuestFlagEnabled(env, "spectral-oauth-connectors");
