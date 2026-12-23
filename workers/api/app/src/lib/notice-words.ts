// The words of the signs of abuse on Access (T-0239, T-0245). No imports and no browser API, so the workers tests read them too.

/** One sign, on the newest day it showed. `daysAgo` 1 is yesterday (UTC). `usual` is the average of the 7 days before, for `unusual`. */
export interface NoticeWords {
  kind: "limited" | "refused" | "sign_in_failed" | "unusual";
  count: number;
  usual: number | null;
  daysAgo: number;
}

const DAY_MS = 86_400_000;
const UNUSUAL_DAYS = 7;
const day = (daysAgo: number) => (daysAgo <= 1 ? "yesterday" : `${daysAgo} days ago`);
const n = (count: number) => count.toLocaleString("en");

/** Whether the notice's day was in the first week of a key or agent made at `madeAt`: the days it is compared with were not all its own. */
function firstWeek(daysAgo: number, madeAt: string, now: number): boolean {
  const noticed = Math.floor(now / DAY_MS) - daysAgo;
  return noticed - Math.floor(Date.parse(madeAt) / DAY_MS) < UNUSUAL_DAYS;
}

function usualWords(usual: number | null): string {
  if (!usual) return "none in the days before";
  return usual < 0.5 ? "fewer than 1 a day in the days before" : `about ${n(Math.round(usual))} a day`;
}

function words({ kind, count, usual, daysAgo }: NoticeWords, made?: { at: string; now: number }): string {
  if (kind === "limited") return `Limited ${n(count)} times ${day(daysAgo)}`;
  if (kind === "refused") return `${n(count)} keys or sign-ins were refused ${day(daysAgo)}`;
  if (kind === "sign_in_failed") return `${n(count)} sign-ins did not complete ${day(daysAgo)}`;
  if (made && firstWeek(daysAgo, made.at, made.now)) return `${n(count)} requests ${day(daysAgo)}, in its first week, so there is no usual yet`;
  return `${n(count)} requests ${day(daysAgo)}, far more than usual (${usualWords(usual)})`;
}

/** Beside a key or agent. One that is already revoked is not to be revoked again. */
export const credentialLine = (notice: NoticeWords, credential: { madeAt: string; inUse: boolean }, now: number): string =>
  `${words(notice, { at: credential.madeAt, now })}.${credential.inUse ? " Not you? Revoke it." : ""}`;

export const sessionLine = (notice: NoticeWords): string => `Your signed-in browser: ${words(notice).toLowerCase()}. If that was not you, check your ways to sign in on Account.`;

/** A service warning: a house key by its label, or, with no label, everyone who had no valid credential. */
export const serviceLine = (notice: NoticeWords & { label: string | null }): string =>
  `${notice.label === null ? "Callers with no valid key or sign-in" : `Key “${notice.label}”`}: ${words(notice).toLowerCase()}.`;

export const SERVICE_EXPLANATION =
  "Only you, the founder, see these. They count the service's own keys, and callers with no valid key or sign-in, which includes your own expired agent tokens and ended sessions.";
