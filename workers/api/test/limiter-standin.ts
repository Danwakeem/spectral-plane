// The stand-in for a Workers Rate Limiting binding (T-0238): the same `limit({key, delta})`, with no clock, so that a test says
// when a window ends. As Cloudflare's does, it allows a call while the count is below the limit and does not count a refused one.
import { RATE_LIMITS, type RateLimiter } from "@spectral/core";

export interface StandInLimiter extends RateLimiter {
  /** What has been counted in the window, by key. */
  counts: Map<string, number>;
  /** Ends the window. */
  reset(): void;
}

export function limiter(max: number): StandInLimiter {
  const counts = new Map<string, number>();
  return {
    counts,
    reset: () => counts.clear(),
    async limit({ key, delta = 1 }) {
      const used = counts.get(key) ?? 0;
      if (used >= max) return { success: false };
      counts.set(key, used + delta);
      return { success: true };
    },
  };
}

/** Every binding, fresh, at its real number. */
export function limiters() {
  return Object.fromEntries(Object.entries(RATE_LIMITS).map(([name, { limit }]) => [name, limiter(limit)])) as Record<keyof typeof RATE_LIMITS, StandInLimiter>;
}
