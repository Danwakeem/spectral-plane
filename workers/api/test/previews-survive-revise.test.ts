// T-0126: a revised page keeps its picture, a page is photographed once rather than once per revise, the browser time is
// measured, and older pages get their preview slot decided. No test calls Browser Run: the binding is the stand-in.
import { createScheduledController } from "cloudflare:test";
import { catchUpPreviewSlots, publishArtifact, SCREENSHOT_CAP, takeScreenshot, takeDownArtifact, viewPage, viewPreview } from "@spectral/core";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import worker from "../src/index";
import { browserShooter } from "../src/screenshot";
import { artifactStore } from "../src/store";
import { asBinding, FIXED_JPEG, okAnswer, standIn, type StandIn } from "./browser-standin";
import { call, env, headers, KEY, META, migrate } from "./helpers";

const VIEW = "https://speck.page";
const NOW = new Date("2026-12-16T10:00:00.000Z");
const html = (title: string) => `<!doctype html><html><head>${META}</head><body><p>${title}</p></body></html>`;
const store = artifactStore(env);

beforeAll(migrate);
beforeEach(async () => {
  await env.DB.batch([
    env.DB.prepare("DELETE FROM screenshot_calls"),
    env.DB.prepare("DELETE FROM screenshot_stops"),
    env.DB.prepare("DELETE FROM images"),
    env.DB.prepare("DELETE FROM comment_changes"),
    env.DB.prepare("DELETE FROM comments"),
    env.DB.prepare("DELETE FROM comment_threads"),
    env.DB.prepare("DELETE FROM takedowns"),
    env.DB.prepare("DELETE FROM links"),
    env.DB.prepare("DELETE FROM versions"),
    env.DB.prepare("DELETE FROM artifacts"),
    env.DB.prepare("DELETE FROM sessions"),
  ]);
});

async function pageBy(label: string, title = label): Promise<string> {
  const made = await publishArtifact({ title, html: html(title) }, { principal: { label }, store, now: NOW, viewBase: new URL(VIEW) });
  if (!made.ok) throw new Error(made.error.message);
  return made.value.artifactId;
}
const revise = async (id: string, baseVersion: number) => {
  const response = await call(`/v1/artifacts/${id}/versions`, { method: "POST", headers: headers(KEY, { "Content-Type": "application/json" }), body: JSON.stringify({ baseVersion, html: html(`v${baseVersion + 1}`) }) });
  expect(response.status).toBe(201);
};
const linkOf = async (id: string) => (await env.DB.prepare("SELECT link_id FROM links WHERE artifact_id = ?").bind(id).first<{ link_id: string }>())!.link_id;
const keyOf = async (id: string, version: number) =>
  (await env.DB.prepare("SELECT screenshot_key FROM versions WHERE artifact_id = ? AND version = ?").bind(id, version).first<{ screenshot_key: string | null }>())!.screenshot_key;
const rows = async () => (await env.DB.prepare("SELECT version, ms, outcome FROM screenshot_calls ORDER BY id").all<{ version: number; ms: number; outcome: string }>()).results;
const ask = async (id: string, browser: StandIn, at: Date) => {
  const done = await takeScreenshot({ artifactId: id }, { store, now: at, viewBase: new URL(VIEW), shooter: browserShooter(asBinding(browser)) }, { oncePerPage: true });
  if (!done.ok) throw new Error(done.error.message);
  return done.value.outcome;
};
const job = (browser: StandIn | undefined, at: Date, cron = "*/10 * * * *") =>
  worker.scheduled(createScheduledController({ scheduledTime: at, cron }), { ...env, BROWSER: browser && asBinding(browser) } as never);
const minutes = (n: number) => new Date(NOW.getTime() + n * 60_000);

describe("one screenshot for a page, not one for each revise", () => {
  it("costs at most two calls for eight revises in a row; the last version ends with its own picture, and no superseded version is photographed", async () => {
    const id = await pageBy("agent:test", "eight");
    const browser = standIn();
    const outcomes: string[] = [];
    // Each write asks at once, 11 seconds after the last (past the spacing, inside the page's 10 minutes).
    outcomes.push(await ask(id, browser, new Date(NOW.getTime())));
    for (let version = 1; version < 8; version++) {
      await revise(id, version);
      outcomes.push(await ask(id, browser, new Date(NOW.getTime() + version * 11_000)));
    }
    expect(outcomes).toEqual(["stored", ...Array(7).fill("page_recent")]);
    expect(browser.calls).toHaveLength(1);
    expect(await keyOf(id, 8)).toBeNull();
    // The job takes the latest version later: one more call, and the picture is of version 8.
    await job(browser, minutes(10));
    expect(browser.calls).toHaveLength(2);
    expect(await keyOf(id, 8)).toBe(`screenshots/${id}/8.jpg`);
    expect((await rows()).map((r) => [r.version, r.outcome])).toEqual([[1, "stored"], [8, "stored"]]);
    // A further run has nothing to do.
    await job(browser, minutes(20));
    expect(browser.calls).toHaveLength(2);
  });

  it("asks again once the page's 10 minutes are over, and the first call of a page is never held back by another page", async () => {
    const id = await pageBy("agent:test", "window");
    const other = await pageBy("agent:other", "other");
    const browser = standIn();
    expect(await ask(id, browser, NOW)).toBe("stored");
    expect(await ask(other, browser, new Date(NOW.getTime() + 11_000))).toBe("stored");
    await revise(id, 1);
    expect(await ask(id, browser, new Date(NOW.getTime() + 5 * 60_000))).toBe("page_recent");
    expect(await ask(id, browser, new Date(NOW.getTime() + 10 * 60_000 + 1000))).toBe("stored");
    expect(browser.calls).toHaveLength(3);
  });

  it("decides the page's window in the statement that counts the call: asks made at the same moment make one call", async () => {
    const id = await pageBy("agent:test", "race");
    await revise(id, 1);
    const browser = standIn();
    const done = await Promise.all([1, 2, 3, 4].map(() => ask(id, browser, NOW)));
    expect(done.filter((d) => d === "stored")).toHaveLength(1);
    expect(browser.calls).toHaveLength(1);
    expect(SCREENSHOT_CAP.pageSpacingMs).toBe(600_000);
  });
});

describe("the browser time that is recorded", () => {
  const shooter = (browser: StandIn, times: number[]) => browserShooter(asBinding(browser), () => times.shift()!);
  const call_ = (id: string, s: ReturnType<typeof shooter>, at: Date) => takeScreenshot({ artifactId: id }, { store, now: at, viewBase: new URL(VIEW), shooter: s });

  it("records the reported time when there is one (decimals rounded up), else the wall-clock time of the call, and 15,000 ms only for a call that never returned", async () => {
    const reported = await pageBy("agent:a", "reported");
    await call_(reported, shooter(standIn(() => okAnswer(1234)), [0, 9000]), NOW);
    const decimal = await pageBy("agent:b", "decimal");
    await call_(decimal, shooter(standIn(() => new Response(FIXED_JPEG.slice(), { headers: { "X-Browser-Ms-Used": "2500.4" } })), [0, 9000]), minutes(1));
    const bare = await pageBy("agent:c", "bare");
    await call_(bare, shooter(standIn(() => okAnswer(null)), [1000, 4321]), minutes(2));
    const thrown = await pageBy("agent:d", "thrown");
    await call_(
      thrown,
      shooter(standIn(() => { throw new Error("socket closed"); }), [0, 5]),
      minutes(3),
    );
    expect((await rows()).map((r) => [r.ms, r.outcome])).toEqual([[1234, "stored"], [2501, "stored"], [3321, "stored"], [15_000, "failed"]]);
  });

  it("counts the recorded time in the day's cap", async () => {
    const heavy = standIn(() => okAnswer(null));
    // Each call takes 100,000 ms by the clock: the fourth ends the day's browser time.
    const done: string[] = [];
    for (let i = 0; i < 5; i++) {
      const r = await call_(await pageBy(`agent:p${i}`, `p${i}`), shooter(heavy, [0, 100_000]), minutes(i));
      done.push(r.ok ? r.value.outcome : "error");
    }
    expect(done).toEqual(["stored", "stored", "stored", "stored", "capped"]);
    expect(heavy.calls).toHaveLength(4);
  });
});

describe("an earlier picture is kept for a revised page, within the store's limits", () => {
  const seen = async (linkId: string) => ({ page: await viewPage({ linkId }, { store }), picture: await viewPreview({ linkId }, { store }) });
  const NEVER = "0".repeat(26);

  it("is the same artifact's, only while public and live, and only for 24 hours", async () => {
    const mine = await pageBy("agent:test", "mine");
    const theirs = await pageBy("agent:other", "theirs");
    await ask(theirs, standIn(), NOW);
    await ask(mine, standIn(), minutes(1));
    await revise(mine, 1);
    const link = await linkOf(mine);
    const now = await seen(link);
    expect(now.page).toMatchObject({ ok: true, value: { version: 2, hasScreenshot: true, pictureVersion: 1 } });
    expect(now.picture.ok).toBe(true);
    // Another page with no picture of its own never gets this one.
    await revise(theirs, 1);
    await env.DB.prepare("UPDATE versions SET screenshot_key = NULL WHERE artifact_id = ?").bind(theirs).run();
    expect(await seen(await linkOf(theirs))).toMatchObject({ page: { ok: true, value: { hasScreenshot: false, pictureVersion: null } }, picture: { ok: false } });
    // Restricted, taken down: the unknown-link answer, as before.
    const unknown = await seen(NEVER);
    await env.DB.prepare("UPDATE artifacts SET visibility = 'restricted' WHERE id = ?").bind(mine).run();
    expect(await seen(link)).toEqual(unknown);
    await env.DB.prepare("UPDATE artifacts SET visibility = NULL WHERE id = ?").bind(mine).run();
    expect((await seen(link)).picture.ok).toBe(true);
    // The 24 hours: inside them it is served, after them it is as before (no tags, the unknown-link answer for the picture).
    const saved = (hours: number) =>
      env.DB.prepare("UPDATE versions SET created_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now', ?) WHERE artifact_id = ? AND version = 2").bind(`-${hours} hours`, mine).run();
    await saved(23);
    expect((await seen(link)).picture.ok).toBe(true);
    await saved(25);
    expect(await seen(link)).toMatchObject({ page: { ok: true, value: { version: 2, hasScreenshot: false, pictureVersion: null } }, picture: unknown.picture });
    await saved(1);
    expect((await takeDownArtifact({ artifactId: mine }, { principal: { label: "agent:test" }, store, now: NOW })).ok).toBe(true);
    expect(await seen(link)).toEqual(unknown);
  });
});

describe("the preview slot of older pages is decided by the ten-minute job", () => {
  const slotOf = async (id: string, version = 1) => (await env.DB.prepare("SELECT preview_slot AS slot FROM versions WHERE artifact_id = ? AND version = ?").bind(id, version).first<{ slot: number | null }>())!.slot;

  it("decides a few per run, with or without a browser and with no call to it, only for the current version of a live page, and gives 0 to bytes it cannot read", async () => {
    const ids: string[] = [];
    for (let i = 0; i < 7; i++) ids.push(await pageBy("agent:test", `old ${i}`));
    const restricted = await pageBy("agent:test", "restricted");
    const down = await pageBy("agent:test", "down");
    const revised = await pageBy("agent:test", "revised");
    await revise(revised, 1);
    await env.DB.prepare("UPDATE versions SET preview_slot = NULL").run();
    await env.DB.prepare("UPDATE artifacts SET visibility = 'restricted' WHERE id = ?").bind(restricted).run();
    expect((await takeDownArtifact({ artifactId: down }, { principal: { label: "agent:test" }, store, now: NOW })).ok).toBe(true);
    // One page's bytes are gone.
    const gone = ids[0]!;
    const goneKey = (await env.DB.prepare("SELECT r2_key FROM versions WHERE artifact_id = ?").bind(gone).first<{ r2_key: string }>())!.r2_key;
    await env.ARTIFACTS.delete(goneKey);

    const browser = standIn();
    expect(SCREENSHOT_CAP.slotsPerRun).toBe(5);
    await job(undefined, minutes(0));
    const undecided = async () => (await env.DB.prepare("SELECT COUNT(*) AS n FROM versions v JOIN artifacts a ON a.id = v.artifact_id AND a.current_version = v.version WHERE v.preview_slot IS NULL").first<{ n: number }>())!.n;
    // 7 old + 1 revised current are live: 8 to decide; a run decides 5.
    expect(await undecided()).toBe(10 - 5);
    await job(browser, minutes(10));
    expect(await undecided()).toBe(2);
    await job(browser, minutes(20));
    // Only the restricted and the taken-down page are left undecided (not live); nothing else, and no more work for the job.
    expect(await undecided()).toBe(2);
    expect(await slotOf(restricted)).toBeNull();
    expect(await slotOf(down)).toBeNull();
    expect(await slotOf(revised, 1)).toBeNull();
    expect(await slotOf(revised, 2)).toBe(2);
    expect(await slotOf(gone)).toBe(0);
    for (const id of ids.slice(1)) expect(await slotOf(id)).toBe(2);
    expect(browser.calls.length).toBeLessThanOrEqual(2);
    // A page decided is never decided again, and a slot already set is never overwritten.
    await env.DB.prepare("UPDATE versions SET preview_slot = 1 WHERE artifact_id = ?").bind(ids[1]).run();
    expect(await catchUpPreviewSlots({ store })).toEqual({ decided: 0 });
    expect(await slotOf(ids[1]!)).toBe(1);
  });

  it("serves a page with tags once its slot is decided and it has a picture", async () => {
    const id = await pageBy("agent:test", "older");
    await ask(id, standIn(), NOW);
    await env.DB.prepare("UPDATE versions SET preview_slot = NULL WHERE artifact_id = ?").bind(id).run();
    const link = await linkOf(id);
    expect(await viewPage({ linkId: link }, { store })).toMatchObject({ ok: true, value: { previewSlot: 0, hasScreenshot: true } });
    await job(undefined, minutes(30));
    expect(await viewPage({ linkId: link }, { store })).toMatchObject({ ok: true, value: { previewSlot: 2, hasScreenshot: true, pictureVersion: 1 } });
  });
});
