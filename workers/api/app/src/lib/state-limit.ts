// How often one open page view may ask the app for its saved data (T-0206). A page in the frame can call its state fetch in a tight loop; each ask
// costs the app a request. At most LIMIT asks in any WINDOW_MS, reads and writes together, counted per page view. The time is an argument (the caller
// passes `performance.now()`), so there is no timer and a test needs no waiting.
export const STATE_ASK_LIMIT = 120;
export const STATE_ASK_WINDOW_MS = 60_000;

export interface StateAskCounter {
  /** True and counted if an ask at time `now` (ms) is allowed; false, and not counted, if the last window already holds the limit. */
  allow(now: number): boolean;
}

export function stateAskCounter(limit = STATE_ASK_LIMIT, windowMs = STATE_ASK_WINDOW_MS): StateAskCounter {
  // Times of the asks answered in the current window, oldest first; never more than `limit`.
  const times: number[] = [];
  return {
    allow(now) {
      let drop = 0;
      while (drop < times.length && now - times[drop]! >= windowMs) drop++;
      if (drop > 0) times.splice(0, drop);
      if (times.length >= limit) return false;
      times.push(now);
      return true;
    },
  };
}
