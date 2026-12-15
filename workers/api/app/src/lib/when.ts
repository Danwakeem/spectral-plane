const DAY = 86_400_000;
const date = (d: Date, withYear: boolean) => d.toLocaleDateString("en", { month: "short", day: "numeric", ...(withYear ? { year: "numeric" } : {}) });

/** "just now", "2 hours ago", "yesterday", "3 days ago", then a date ("Dec 9"; with the year if it is not this one). */
export function when(iso: string, now: number = Date.now()): string {
  const then = new Date(iso);
  const age = now - then.getTime();
  if (Number.isNaN(age)) return "";
  if (age < 60_000) return "just now";
  if (age < 3_600_000) return `${Math.floor(age / 60_000)} min ago`;
  if (age < DAY) return `${Math.floor(age / 3_600_000)} hours ago`.replace(/^1 hours/, "1 hour");
  if (age < 2 * DAY) return "yesterday";
  if (age < 7 * DAY) return `${Math.floor(age / DAY)} days ago`;
  return date(then, then.getFullYear() !== new Date(now).getFullYear());
}
