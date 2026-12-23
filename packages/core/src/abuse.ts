// Signs that something is being abused (T-0239): what is counted a day, when a count is worth telling someone about, and the nightly
// comparison. Numbers only: a subject is an id or a label, never a secret, a client address or anything from a request.
import type { AbuseStore, StoredAbuseNotice } from "./store";

/**
 * What is counted, per UTC day:
 * - `limited`: requests refused by the rate limit;
 * - `refused`: failed credential checks (a key, token or session cookie that was not accepted: `401`);
 * - `sign_in_failed`: sign-in callbacks that signed nobody in;
 * - `requests`: what a key or agent asked, so that a day far above its own recent days shows.
 */
export type AbuseKind = "limited" | "refused" | "sign_in_failed" | "requests";

/** A day's count worth a notice. `unusual` is what `requests` becomes when it is far above the credential's own days. */
export type NoticeKind = "limited" | "refused" | "sign_in_failed" | "unusual";

/**
 * When a day's count becomes a notice. Untested guesses from the limits and from what one person does, not measured from real
 * traffic. Listed in workers/api/README.md, "Signs of abuse".
 */
export const ABUSE_THRESHOLDS = {
  /** Refusals of one key, agent or person's sessions. A client that bursts once stays under it. */
  limited: 20,
  /** Refusals, failed credential checks and failed sign-ins of callers with no valid credential, together each. */
  limitedAnyone: 100,
  refused: 100,
  signInFailed: 20,
  /** A credential's day: at least this many requests, and this many times the average of the days before it. */
  unusualAtLeast: 500,
  unusualTimes: 5,
  unusualDays: 7,
} as const;

/** How long counts and notices are kept. */
export const ABUSE_KEEP_DAYS = 30;
/** How long a notice is shown. */
export const ABUSE_SHOWN_DAYS = 7;

/** The most events one isolate keeps back before it writes them. */
export const ABUSE_BATCH_MAX = 100;

/** The subject of everyone with no valid credential: the three totals. */
export const ANYONE = "";

/**
 * What one isolate has not yet written, per kind and subject. Lost with the isolate, so a busy count is a little low, never high.
 */
export type Tally = Map<string, { day: string; total: number; seen: number; pending: number }>;
const TALLY_MAX = 1000;

const DAY_MS = 86_400_000;
/** The UTC day of a moment, `daysBefore` days earlier. */
export const utcDay = (now: Date, daysBefore = 0): string => new Date(now.getTime() - daysBefore * DAY_MS).toISOString().slice(0, 10);

/**
 * The requests of an MCP body that count towards "unusual": every message but a `tasks/get`, the check an agent waiting with
 * `wait_for_state` makes every 30 s. A check still counts against the rate limit.
 */
export const countedRequests = (messages: unknown[]): number =>
  messages.filter((message) => (message as { method?: unknown } | null)?.method !== "tasks/get").length;

/**
 * Counts `units` events, writing as seldom as it can while staying close: each event while the day's count is under 40, then in
 * steps of a twentieth of the count, never more than 100. The count is the store's or what this isolate has itself seen, whichever
 * is more, so events that arrive while a write is still on its way are thinned too: the write is not waited for, and a new isolate
 * does not write every one of them. So someone who hammers costs one row written for each 100 requests, not
 * one for each (D1 allows 100,000 rows written a day, and past it every write of the service stops). `seldom` is for a caller who
 * is refused before any storage is read: nothing is written until a whole batch is waiting.
 * A count that cannot be written is dropped: counting never fails a request.
 */
export async function countAbuse(
  tally: Tally,
  store: AbuseStore,
  event: { kind: AbuseKind; subject: string; account?: string; units?: number; seldom?: boolean },
  now: Date,
): Promise<void> {
  const day = utcDay(now);
  const name = `${event.kind} ${event.subject}`;
  let entry = tally.get(name);
  if (!entry || entry.day !== day) {
    if (!entry && tally.size >= TALLY_MAX) tally.delete(tally.keys().next().value!);
    tally.set(name, (entry = { day, total: 0, seen: 0, pending: 0 }));
  }
  const counted = Math.max(entry.total, entry.seen);
  entry.seen += event.units ?? 1;
  entry.pending += event.units ?? 1;
  const step = event.seldom ? ABUSE_BATCH_MAX : Math.min(ABUSE_BATCH_MAX, Math.max(1, Math.floor(counted / 20)));
  if (entry.pending < step) return;
  const units = entry.pending;
  entry.pending = 0;
  try {
    entry.total = await store.addAbuseCount({ day, kind: event.kind, subject: event.subject, account: event.account ?? "", units });
  } catch {
    // Dropped.
  }
}

const threshold = (kind: AbuseKind, subject: string): number =>
  kind === "refused" ? ABUSE_THRESHOLDS.refused : kind === "sign_in_failed" ? ABUSE_THRESHOLDS.signInFailed : subject === ANYONE ? ABUSE_THRESHOLDS.limitedAnyone : ABUSE_THRESHOLDS.limited;

/**
 * The nightly check: records what yesterday's counts crossed, and removes what is older than the days kept. Safe to run again for
 * the same day.
 */
export async function checkAbuse(ctx: { store: AbuseStore; now: Date }): Promise<{ notices: number }> {
  const day = utcDay(ctx.now, 1);
  const counts = await ctx.store.listAbuseCounts(day);
  const before = await ctx.store.sumAbuseRequests(utcDay(ctx.now, 1 + ABUSE_THRESHOLDS.unusualDays), day);
  const notices = counts.flatMap(({ kind, subject, account, count }): StoredAbuseNotice[] => {
    if (kind !== "requests") return count >= threshold(kind, subject) ? [{ day, kind, subject, account, count, usual: null }] : [];
    // The smoke test's own key asks as much as that day's deploys make it.
    if (subject === "label:e2e") return [];
    // A day with no row is a day with no requests, so a key that has lain idle is compared with nothing.
    const usual = (before.get(subject) ?? 0) / ABUSE_THRESHOLDS.unusualDays;
    const far = count >= ABUSE_THRESHOLDS.unusualAtLeast && count >= usual * ABUSE_THRESHOLDS.unusualTimes;
    // An average that rounds to 0 is kept as it is, so that "none before" is said only of no request at all.
    return far ? [{ day, kind: "unusual" as const, subject, account, count, usual: Math.round(usual) || usual }] : [];
  });
  await ctx.store.recordAbuseNotices(notices);
  await ctx.store.removeAbuseBefore(utcDay(ctx.now, ABUSE_KEEP_DAYS));
  return { notices: notices.length };
}
