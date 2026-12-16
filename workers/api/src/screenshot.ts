// The Worker's side of the screenshots (R-0018 §7.5, T-0110): the browser the core is given, and when it is asked. The rules
// (what is shot, the cap, the day's stop, where it is kept) are the core's; this only calls Browser Run and reads its answer.
import { catchUpOneScreenshot, catchUpPreviewSlots, catchUpScreenshots, isRateLimitWords, SCREENSHOT_SIZE, takeScreenshot, type ScreenshotContext, type Screenshotter } from "@spectral/core";
import type { Env } from "./env";
import { artifactStore } from "./store";

/** How long the page may take to settle, in ms: a page that never settles costs at most this (and our cap counts it). */
const NAVIGATION_MS = 10_000;

/**
 * Browser Run's Quick Action `screenshot`, through the `browser` binding: no API token. It loads the page's PUBLIC address, as any
 * visitor would, so the viewer's own policy applies. Nothing of ours is sent: no cookie, no header, no credential; and it is never
 * given html to render, which would drop that policy.
 */
export function browserShooter(browser: BrowserRun, clock: () => number = Date.now): Screenshotter {
  return {
    async shoot(address) {
      const started = clock();
      const response = await browser.quickAction("screenshot", {
        url: address,
        viewport: { width: SCREENSHOT_SIZE.width, height: SCREENSHOT_SIZE.height, deviceScaleFactor: 1 },
        gotoOptions: { waitUntil: "networkidle2", timeout: NAVIGATION_MS },
        screenshotOptions: { type: "jpeg", quality: 80, fullPage: false },
      });
      // The browser time Cloudflare reports (a whole or a decimal number, rounded up), else the wall-clock time of the call, which
      // is never less than the browser time (T-0126). Only a call that never returned (it threw) keeps the assumed figure.
      const used = response.headers.get("X-Browser-Ms-Used");
      const reported = used !== null && /^[0-9]{1,9}(\.[0-9]{1,6})?$/.test(used.trim()) ? Math.ceil(Number(used)) : null;
      const measured = (): number => reported ?? Math.max(1, Math.round(clock() - started));
      if (response.status === 200) {
        const bytes = new Uint8Array(await response.arrayBuffer());
        return { status: 200, bytes, ms: measured(), limited: false };
      }
      // A refusal's words are only looked at for the word "limit"; they are never kept.
      const words = (await response.text().catch(() => "")).slice(0, 500);
      const ms = measured();
      const limited = response.status === 429 || /limit/i.test(words);
      return { status: response.status, bytes: null, ms, limited, rateLimited: limited && isRateLimitWords(words) };
    },
  };
}

function context(env: Env, now: Date): ScreenshotContext {
  if (!env.VIEW_BASE) throw new Error("VIEW_BASE is not configured");
  return { store: artifactStore(env), now, viewBase: new URL(env.VIEW_BASE), ...(env.BROWSER ? { shooter: browserShooter(env.BROWSER) } : {}) };
}

/**
 * After a publish or revise has been answered: asks for the page's screenshot in `waitUntil`, so the answer never waits for it
 * and a failure of it never reaches the caller. Without a browser binding (a test, a local run) nothing is asked.
 */
export function screenshotAfterWrite(ctx: ExecutionContext | undefined, env: Env, artifactId: string): void {
  if (!ctx || !env.BROWSER) return;
  ctx.waitUntil(
    (async () => {
      try {
        await takeScreenshot({ artifactId }, context(env, new Date()), { oncePerPage: true });
      } catch {
        // Swallowed: the page is published either way, and its card shows the fallback.
      }
    })(),
  );
}

/** The nightly catch-up: every failure is swallowed, so the clean-up that runs beside it is never held back. */
export async function screenshotCatchUp(env: Env, now: Date): Promise<void> {
  if (!env.BROWSER) return;
  try {
    await catchUpScreenshots(context(env, now));
  } catch {
    // Tried again tomorrow.
  }
}

/** The job every 10 minutes: a few preview slots, then at most one page, swallowing every failure (it is tried again at the next run). */
export async function screenshotCatchUpOne(env: Env, now: Date): Promise<void> {
  // First, and with or without a browser (no call to it is involved): the preview slot of older current versions (T-0126).
  try {
    await catchUpPreviewSlots({ store: artifactStore(env) });
  } catch {
    // Tried again at the next run.
  }
  if (!env.BROWSER) return;
  try {
    await catchUpOneScreenshot(context(env, now));
  } catch {
    // Tried again at the next run.
  }
}

/** The cron time (wrangler.jsonc) of the job that takes one missing screenshot; any other time is the nightly job. */
export const FREQUENT_CRON = "*/10 * * * *";
