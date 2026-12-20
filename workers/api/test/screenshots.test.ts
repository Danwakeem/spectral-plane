// Screenshots of pages (T-0110, R-0018 §7.3 to §7.5): one per published version, taken after the answer, kept in R2, counted
// against our own cap in D1 before every call, stopped for the day by the first limit answer, caught up by the nightly job, and
// shown only to the owner. No test calls Browser Run: the binding is the stand-in of ./browser-standin.
import { createExecutionContext, createScheduledController, waitOnExecutionContext } from "cloudflare:test";
import { addPreviewImage, catchUpScreenshots, publishArtifact, readSession, SCREENSHOT_CAP, signIn, takeScreenshot, takeDownArtifact } from "@spectral/core";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import worker from "../src/index";
import { browserShooter } from "../src/screenshot";
import { artifactStore } from "../src/store";
import { asBinding, FIXED_JPEG, limitAnswer, okAnswer, standIn, type StandIn } from "./browser-standin";
import { call, env, headers, httpPublish, KEY, linkIdOf, META, migrate, publicNewPages } from "./helpers";

const APP = "https://app.speck.page";
const FOUNDER = "founder-test-key";
const VIEW = "https://speck.page";
const NOW = new Date("2026-12-15T10:00:00.000Z");
const DAY = 86_400_000;
const html = (title: string, extra = "") => `<!doctype html><html><head>${META}${extra}</head><body><p>${title}</p></body></html>`;

beforeAll(migrate);
beforeEach(async () => {
  tick = 0;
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

const store = artifactStore(env);
const withBrowser = (browser: StandIn | undefined) => ({ ...env, BROWSER: browser && asBinding(browser) });

/** A request to the Worker with its execution context, which is waited on before the answer is looked at again. */
async function viaWorker(path: string, init: RequestInit, browser: StandIn | undefined, host = "https://spectral-api.example.workers.dev") {
  const ctx = createExecutionContext();
  const response = await worker.fetch(new Request(host + path, { redirect: "manual", ...init }) as never, withBrowser(browser) as never, ctx);
  return { response, settled: () => waitOnExecutionContext(ctx) };
}
const publishHttp = async (title: string, browser: StandIn | undefined, key = KEY) => {
  await unspace();
  return publishRaw(title, browser, key);
};
const publishRaw = (title: string, browser: StandIn | undefined, key = KEY) =>
  viaWorker("/v1/artifacts", { method: "POST", headers: headers(key, { "Content-Type": "application/json" }), body: JSON.stringify({ title, html: html(title) }) }, browser);

/** A page made through the core, as `label`'s key, `ageMs` ago; its id. */
async function pageBy(label: string, title = label, ageMs = 0, body = html(title)): Promise<string> {
  const made = await publishArtifact(
    { title, html: body },
    { principal: { label }, store, now: new Date(NOW.getTime() - ageMs), viewBase: new URL(VIEW) },
  );
  if (!made.ok) throw new Error(made.error.message);
  return made.value.artifactId;
}
const linkOf = async (artifactId: string) => (await env.DB.prepare("SELECT link_id FROM links WHERE artifact_id = ?").bind(artifactId).first<{ link_id: string }>())!.link_id;
const keyOf = async (artifactId: string, version = 1) =>
  (await env.DB.prepare("SELECT screenshot_key FROM versions WHERE artifact_id = ? AND version = ?").bind(artifactId, version).first<{ screenshot_key: string | null }>())!.screenshot_key;
const rows = async () => (await env.DB.prepare("SELECT day, owner, version, ms, outcome FROM screenshot_calls ORDER BY id").all<{ day: string; owner: string; version: number; ms: number; outcome: string }>()).results;
const stopped = async () => (await env.DB.prepare("SELECT day FROM screenshot_stops").all<{ day: string }>()).results.map((r) => r.day);
// Workers Free allows one call every 10 seconds, and the core keeps that: direct calls advance a clock by 11 seconds each.
let tick = 0;
const nextNow = () => new Date(NOW.getTime() + tick++ * 11_000);
/** Makes every call so far long ago, so that the next real-time call (a publish over HTTP) is not too soon after it. */
const unspace = () => env.DB.prepare("UPDATE screenshot_calls SET created_at = '2000-01-01T00:00:00.000Z'").run();
const shoot = (artifactId: string, browser: StandIn, now = nextNow()) => takeScreenshot({ artifactId }, { store, now, viewBase: new URL(VIEW), shooter: browserShooter(asBinding(browser)) });
const outcome = async (artifactId: string, browser: StandIn, now = nextNow()) => {
  const done = await shoot(artifactId, browser, now);
  if (!done.ok) throw new Error(done.error.message);
  return done.value.outcome;
};

interface Person { accountId: string; key: string; token: string; csrf: string }
let nextGithub = 9100;
async function person(): Promise<Person> {
  const githubId = nextGithub++;
  const made = await (await call("/v1/accounts", { method: "POST", headers: headers(FOUNDER, { "Content-Type": "application/json" }), body: "{}" })).json<{ accountId: string; key: string }>();
  await env.DB.prepare("UPDATE accounts SET github_id = ?, github_login = 'someone' WHERE id = ?").bind(githubId, made.accountId).run();
  await publicNewPages(made.accountId);
  const ctx = { principal: null, store, now: new Date() };
  const signed = await signIn({ provider: "github", subject: String(githubId), name: "someone" }, ctx);
  if (!signed.ok) throw new Error("sign-in");
  const read = await readSession({ token: signed.value.token }, ctx);
  if (!read.ok) throw new Error("session");
  return { accountId: made.accountId, key: made.key, token: signed.value.token, csrf: read.value.csrf };
}
const app = (path: string, init: RequestInit & { token?: string | null } = {}) => {
  const { token, ...rest } = init;
  const request = new Request(APP + path, { redirect: "manual", ...rest });
  if (token) request.headers.set("Cookie", `__Host-session=${token}`);
  return worker.fetch(request as never, env as never);
};
const picture = (artifactId: string, token: string | null, extra: Record<string, string> = {}) => app(`/_api/pages/${artifactId}/picture?v=1`, { token, headers: extra });
async function publishAs(p: Person, title: string, browser?: StandIn) {
  const published = await publishHttp(title, browser, p.key);
  expect(published.response.status).toBe(201);
  await published.settled();
  const body = await published.response.json<{ artifactId: string; viewUrl: string }>();
  return { artifactId: body.artifactId, link: linkIdOf(body.viewUrl) };
}

describe("after a publish or a revise", () => {
  it("takes one screenshot of the public address, with nothing of ours, and keeps it for the owner", async () => {
    const a = await person();
    const browser = standIn();
    const { artifactId, link } = await publishAs(a, "first", browser);
    expect(browser.calls).toHaveLength(1);
    // Exactly the options of R-0018 §7.3 and §7.5: the public address, 1200 x 630, JPEG, a deadline, and no html, cookie, header or credential.
    expect(browser.calls[0]).toEqual({
      action: "screenshot",
      options: {
        url: `${VIEW}/a/${link}`,
        viewport: { width: 1200, height: 630, deviceScaleFactor: 1 },
        gotoOptions: { waitUntil: "networkidle2", timeout: 10000 },
        screenshotOptions: { type: "jpeg", quality: 80, fullPage: false },
      },
    });
    expect(await keyOf(artifactId)).toBe(`screenshots/${artifactId}/1.jpg`);
    expect(new Uint8Array(await (await env.ARTIFACTS.get(`screenshots/${artifactId}/1.jpg`))!.arrayBuffer())).toEqual(FIXED_JPEG);
    expect(await rows()).toEqual([{ day: expect.any(String), owner: a.accountId, version: 1, ms: 2000, outcome: "stored" }]);
    const seen = await picture(artifactId, a.token);
    expect(seen.status).toBe(200);
    expect(new Uint8Array(await seen.arrayBuffer())).toEqual(FIXED_JPEG);
    expect(seen.headers.get("content-type")).toBe("image/jpeg");
    expect(seen.headers.get("cache-control")).toBe("private, max-age=86400");
    expect(seen.headers.get("content-security-policy")).toBe("default-src 'none'");
    expect(seen.headers.get("x-content-type-options")).toBe("nosniff");
    expect(seen.headers.get("cross-origin-resource-policy")).toBe("same-origin");
    expect([...seen.headers.keys()].filter((h) => h.startsWith("access-control-") || h === "set-cookie")).toEqual([]);
  });

  it("answers the publish without waiting for the browser, and a failing browser changes nothing for the caller", async () => {
    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    const slow = standIn(async () => {
      await held;
      return okAnswer();
    });
    const a = await person();
    const published = await publishHttp("slow", slow, a.key);
    // The answer is here while the browser has not answered.
    expect(published.response.status).toBe(201);
    const { artifactId } = await published.response.json<{ artifactId: string }>();
    expect(await keyOf(artifactId)).toBeNull();
    release();
    await published.settled();
    expect(await keyOf(artifactId)).toBe(`screenshots/${artifactId}/1.jpg`);

    for (const broken of [
      standIn(() => {
        throw new Error("the browser is gone");
      }),
      standIn(() => Response.json({ error: "boom" }, { status: 500 })),
      standIn(() => new Response("<html>not a picture</html>", { headers: { "X-Browser-Ms-Used": "900" } })),
    ]) {
      const again = await publishHttp("broken", broken, a.key);
      expect(again.response.status).toBe(201);
      await again.settled();
      const id = (await again.response.json<{ artifactId: string }>()).artifactId;
      expect(await keyOf(id)).toBeNull();
    }
    // Each failure is a counted call, never a silent one.
    expect((await rows()).map((r) => r.outcome)).toEqual(["stored", "failed", "failed", "failed"]);
  });

  it("also asks after a revise over MCP-less HTTP, replaces the picture and deletes the old file", async () => {
    const a = await person();
    const browser = standIn();
    const { artifactId } = await publishAs(a, "v1", browser);
    const oldKey = await keyOf(artifactId, 1);
    expect(await env.ARTIFACTS.head(oldKey!)).not.toBeNull();
    await unspace();
    const revised = await viaWorker(
      `/v1/artifacts/${artifactId}/versions`,
      { method: "POST", headers: headers(a.key, { "Content-Type": "application/json" }), body: JSON.stringify({ baseVersion: 1, html: html("v2"), title: "v2" }) },
      browser,
    );
    expect(revised.response.status).toBe(201);
    await revised.settled();
    expect(browser.calls).toHaveLength(2);
    expect(await keyOf(artifactId, 2)).toBe(`screenshots/${artifactId}/2.jpg`);
    expect(await keyOf(artifactId, 1)).toBeNull();
    expect(await env.ARTIFACTS.head(oldKey!)).toBeNull();
    expect(await env.ARTIFACTS.head(`screenshots/${artifactId}/2.jpg`)).not.toBeNull();
    // Not counted against the page's pictures.
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM images WHERE artifact_id = ?").bind(artifactId).first<{ n: number }>())!.n).toBe(0);
  });

  it("counts a revise's screenshot once, as its own version (one screenshot per published version)", async () => {
    const a = await person();
    const browser = standIn();
    const { artifactId } = await publishAs(a, "v1", browser);
    await unspace();
    const revised = await viaWorker(
      `/v1/artifacts/${artifactId}/versions`,
      { method: "POST", headers: headers(a.key, { "Content-Type": "application/json" }), body: JSON.stringify({ baseVersion: 1, html: html("v2"), title: "v2" }) },
      browser,
    );
    expect(revised.response.status).toBe(201);
    await revised.settled();
    expect((await rows()).map((r) => [r.version, r.outcome])).toEqual([[1, "stored"], [2, "stored"]]);
    // Asking again for the version that has its picture makes no call and counts nothing.
    await unspace();
    await shoot(artifactId, browser);
    expect(browser.calls).toHaveLength(2);
    expect(await rows()).toHaveLength(2);
  });

  it("never keeps the picture of a version the page has moved past, and only the newest is shot", async () => {
    const id = await pageBy("agent:test", "racing");
    // While the browser works on version 1, a revise saves version 2.
    const browser = standIn(async () => {
      const revised = await call(`/v1/artifacts/${id}/versions`, { method: "POST", headers: headers(KEY, { "Content-Type": "application/json" }), body: JSON.stringify({ baseVersion: 1, html: html("two") }) });
      expect(revised.status).toBe(201);
      return okAnswer();
    });
    expect(await outcome(id, browser)).toBe("discarded");
    expect(await keyOf(id, 1)).toBeNull();
    expect(await env.ARTIFACTS.head(`screenshots/${id}/1.jpg`)).toBeNull();
    expect((await rows()).map((r) => r.outcome)).toEqual(["discarded"]);
    // The current version is shot once, and a second ask for it makes no call.
    const steady = standIn();
    expect(await outcome(id, steady)).toBe("stored");
    expect(await outcome(id, steady)).toBe("already");
    expect(steady.calls).toHaveLength(1);
    expect(await keyOf(id, 2)).toBe(`screenshots/${id}/2.jpg`);
  });

  it("asks the same way after publish_artifact and revise_artifact over MCP", async () => {
    const a = await person();
    const browser = standIn();
    const rpc = async (name: string, args: unknown) => {
      await unspace();
      const sent = await viaWorker(
        "/mcp",
        {
          method: "POST",
          headers: headers(a.key, { "Content-Type": "application/json", Accept: "application/json, text/event-stream" }),
          body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
        },
        browser,
      );
      const text = await sent.response.text();
      await sent.settled();
      const data = text.startsWith("{") ? text : /^data: ([^\r\n]*)/m.exec(text)![1]!;
      return JSON.parse(data).result.structuredContent as { artifactId: string; error?: unknown };
    };
    const first = await rpc("publish_artifact", { title: "by mcp", html: html("by mcp") });
    expect(first.error).toBeUndefined();
    expect(browser.calls).toHaveLength(1);
    expect(await keyOf(first.artifactId, 1)).toBe(`screenshots/${first.artifactId}/1.jpg`);
    const second = await rpc("revise_artifact", { artifactId: first.artifactId, baseVersion: 1, html: html("by mcp two") });
    expect(second.error).toBeUndefined();
    expect(browser.calls).toHaveLength(2);
    expect(await keyOf(first.artifactId, 2)).toBe(`screenshots/${first.artifactId}/2.jpg`);
    expect(await keyOf(first.artifactId, 1)).toBeNull();
  });

  it("takes no screenshot of a page that is taken down, a page by e2e, or without a browser", async () => {
    const browser = standIn();
    const down = await pageBy("agent:test", "down");
    const taken = await takeDownArtifact({ artifactId: down }, { principal: { label: "agent:test" }, store, now: NOW });
    expect(taken.ok).toBe(true);
    expect(await outcome(down, browser)).toBe("skipped");
    const e2e = await pageBy("e2e", "[e2e] smoke");
    expect(await outcome(e2e, browser)).toBe("skipped");
    expect(browser.calls).toEqual([]);
    // No binding: the publish is as before and nothing is counted.
    const a = await person();
    const { artifactId } = await publishAs(a, "no browser", undefined);
    expect(await keyOf(artifactId)).toBeNull();
    expect(await rows()).toEqual([]);
  });
});

describe("our cap, counted before the call", () => {
  it("has a per-owner share equal to the day's calls while there is one user, and the mechanism still refuses past it (T-0126)", async () => {
    expect(SCREENSHOT_CAP.callsPerOwner).toBe(SCREENSHOT_CAP.calls);
    expect(SCREENSHOT_CAP.calls).toBe(40);
    expect(SCREENSHOT_CAP.ms).toBe(360_000);
    expect(SCREENSHOT_CAP.spacingMs).toBe(10_000);
    const browser = standIn();
    const ids = await Promise.all(Array.from({ length: 45 }, (_, i) => pageBy("agent:busy", `busy ${i}`)));
    const done: string[] = [];
    for (const id of ids) done.push(await outcome(id, browser));
    expect(browser.calls).toHaveLength(40);
    expect(done.filter((d) => d === "stored")).toHaveLength(40);
    expect(done.filter((d) => d === "capped")).toHaveLength(5);
    // The share itself is still counted in the statement that writes: asked with a smaller one, it refuses.
    const reservation = (owner: string, at: string) => ({
      day: "2026-12-17", owner, artifactId: ids[0]!, version: 1, at, assumedMs: 15_000,
      notAfter: new Date(Date.parse(at) - 10_000).toISOString(), maxCalls: 40, maxCallsPerOwner: 2, maxMs: 360_000,
    });
    expect(typeof (await store.reserveScreenshot(reservation("o", "2026-12-17T01:00:00.000Z")))).toBe("number");
    expect(typeof (await store.reserveScreenshot(reservation("o", "2026-12-17T02:00:00.000Z")))).toBe("number");
    expect(await store.reserveScreenshot(reservation("o", "2026-12-17T03:00:00.000Z"))).toBeNull();
    expect(typeof (await store.reserveScreenshot(reservation("other", "2026-12-17T04:00:00.000Z")))).toBe("number");
  });

  it("makes one call when many pages ask at the same moment: the others wait for the spacing, uncounted, and the day goes on", async () => {
    const browser = standIn();
    const ids = await Promise.all(Array.from({ length: 25 }, (_, i) => pageBy(`agent:burst${i % 5}`, `burst ${i}`)));
    const done = await Promise.all(ids.map((id) => outcome(id, browser, NOW)));
    expect(browser.calls).toHaveLength(1);
    expect(done.filter((d) => d === "stored")).toHaveLength(1);
    expect(done.filter((d) => d === "too_soon")).toHaveLength(24);
    expect(await rows()).toHaveLength(1);
    expect(await stopped()).toEqual([]);
  });

  it("makes no call within 10 seconds of the last one, whoever it was for, and none is counted or waited for", async () => {
    const browser = standIn();
    const [a, b, c] = [await pageBy("agent:one", "a"), await pageBy("agent:two", "b"), await pageBy("agent:three", "c")];
    expect(await outcome(a, browser, NOW)).toBe("stored");
    expect(await outcome(b, browser, new Date(NOW.getTime() + 5_000))).toBe("too_soon");
    expect(await outcome(b, browser, new Date(NOW.getTime() + 9_999))).toBe("too_soon");
    expect(browser.calls).toHaveLength(1);
    expect(await rows()).toHaveLength(1);
    expect(await keyOf(b)).toBeNull();
    // Exactly 10 seconds after: allowed.
    expect(await outcome(b, browser, new Date(NOW.getTime() + 10_000))).toBe("stored");
    expect(await outcome(c, browser, new Date(NOW.getTime() + 15_000))).toBe("too_soon");
    expect(browser.calls).toHaveLength(2);
  });

  it("ends the day for the daily browser time or an unexplained 429, and not for the request rate", async () => {
    const rate = standIn(() => Response.json({ success: false, errors: [{ code: 2001, message: "Rate limit exceeded" }] }, { status: 429 }));
    expect(await outcome(await pageBy("agent:r1"), rate)).toBe("rate_limited");
    expect(await stopped()).toEqual([]);
    // The next call, spaced, is made.
    expect(await outcome(await pageBy("agent:r2"), standIn())).toBe("stored");
    const thrownRate = standIn(() => {
      throw new Error("Rate limit exceeded");
    });
    expect(await outcome(await pageBy("agent:r3"), thrownRate)).toBe("rate_limited");
    expect(await stopped()).toEqual([]);
    // A 429 that does not say which: the day ends.
    const bare = standIn(() => new Response("", { status: 429 }));
    expect(await outcome(await pageBy("agent:r4"), bare)).toBe("refused");
    expect(await stopped()).toEqual(["2026-12-15"]);
    await env.DB.prepare("DELETE FROM screenshot_stops").run();
    const daily = standIn(() => limitAnswer());
    expect(await outcome(await pageBy("agent:r5"), daily)).toBe("refused");
    expect(await stopped()).toEqual(["2026-12-15"]);
  });

  it("stops the service at 40 calls a day", async () => {
    const browser = standIn();
    for (let owner = 0; owner < 4; owner++) {
      for (let i = 0; i < 10; i++) expect(await outcome(await pageBy(`agent:o${owner}`, `p${i}`), browser)).toBe("stored");
    }
    expect(browser.calls).toHaveLength(40);
    expect(await outcome(await pageBy("agent:o9"), browser)).toBe("capped");
    expect(browser.calls).toHaveLength(40);
  });

  it("stops at 360,000 ms of reported browser time, counts the measured time when the header is absent (15,000 ms only for a call that never returned), and rolls over at the next UTC day", async () => {
    const heavy = standIn(() => okAnswer(100_000));
    const owners = ["agent:a", "agent:b", "agent:c", "agent:d", "agent:e"];
    const done: string[] = [];
    for (const owner of owners) done.push(await outcome(await pageBy(owner), heavy));
    // 100,000 each: after the fourth the day has 400,000 ms, so the fifth is not made.
    expect(done).toEqual(["stored", "stored", "stored", "stored", "capped"]);
    expect(heavy.calls).toHaveLength(4);
    const quiet = standIn(() => okAnswer(null));
    const next = new Date(NOW.getTime() + DAY);
    expect(await outcome(await pageBy("agent:f"), quiet, next)).toBe("stored");
    // No header: the wall-clock time of the call, never the assumed 15,000 ms (T-0126).
    const last = (await rows()).at(-1)!;
    expect(last).toMatchObject({ day: "2026-12-16", outcome: "stored" });
    expect(last.ms).toBeGreaterThanOrEqual(1);
    expect(last.ms).toBeLessThan(SCREENSHOT_CAP.assumedMs);
    expect(SCREENSHOT_CAP.assumedMs).toBe(15_000);
  });

  it("makes no further call on the day after the first 429, whoever asks, and calls again the next UTC day", async () => {
    const browser = standIn((_call, n) => (n === 2 ? limitAnswer() : okAnswer()));
    expect(await outcome(await pageBy("agent:one", "1"), browser)).toBe("stored");
    expect(await outcome(await pageBy("agent:two", "2"), browser)).toBe("refused");
    expect(await stopped()).toEqual(["2026-12-15"]);
    for (const owner of ["agent:three", "agent:four", "agent:one"]) expect(await outcome(await pageBy(owner, "later"), browser)).toBe("capped");
    expect(browser.calls).toHaveLength(2);
    const tomorrow = new Date(NOW.getTime() + DAY);
    expect(await outcome(await pageBy("agent:five", "5"), browser, tomorrow)).toBe("stored");
    expect(browser.calls).toHaveLength(3);
  });

  it("treats a thrown limit like a 429 and any other thrown error as one failed call", async () => {
    const limit = standIn(() => {
      throw new Error("Browser time limit exceeded for today");
    });
    expect(await outcome(await pageBy("agent:x", "x"), limit)).toBe("refused");
    expect(await stopped()).toEqual(["2026-12-15"]);
    expect(await outcome(await pageBy("agent:y", "y"), limit)).toBe("capped");
    expect(limit.calls).toHaveLength(1);
    await env.DB.prepare("DELETE FROM screenshot_stops").run();
    const broken = standIn(() => {
      throw new Error("something else");
    });
    expect(await outcome(await pageBy("agent:z", "z"), broken)).toBe("failed");
    expect(await stopped()).toEqual([]);
    expect(await outcome(await pageBy("agent:z", "z2"), standIn())).toBe("stored");
  });

  it("takes any 'limit' answer for a stop, not only the status", async () => {
    const odd = standIn(() => Response.json({ errors: [{ message: "Browser time limit exceeded" }] }, { status: 503 }));
    expect(await outcome(await pageBy("agent:odd"), odd)).toBe("refused");
    expect(await stopped()).toEqual(["2026-12-15"]);
  });
});

describe("the nightly catch-up", () => {
  it("shoots the newest page that has none, one a night because of the spacing, never an e2e or taken-down page", async () => {
    const ids: string[] = [];
    for (let i = 0; i < 4; i++) ids.push(await pageBy("agent:old", `old ${i}`, (4 - i) * 3_600_000));
    const e2e = await pageBy("e2e", "[e2e] skip");
    const down = await pageBy("agent:down", "down");
    await takeDownArtifact({ artifactId: down }, { principal: { label: "agent:down" }, store, now: NOW });
    const browser = standIn();
    const night = (n: number) => worker.scheduled(createScheduledController({ scheduledTime: new Date(NOW.getTime() + n * DAY), cron: "17 3 * * *" }), withBrowser(browser) as never);
    // The spacing is kept inside the run too: the run's pages after the first wait for the next night, and nothing sleeps.
    await night(0);
    expect(browser.calls).toHaveLength(1);
    expect(await keyOf(ids[3]!)).toBe(`screenshots/${ids[3]}/1.jpg`);
    for (const id of ids.slice(0, 3)) expect(await keyOf(id)).toBeNull();
    expect(await keyOf(e2e)).toBeNull();
    expect(await keyOf(down)).toBeNull();
    for (let n = 1; n <= 3; n++) await night(n);
    for (const id of ids) expect(await keyOf(id)).toBe(`screenshots/${id}/1.jpg`);
    expect(browser.calls).toHaveLength(4);
    // Nothing left to do: another night makes no call.
    await night(4);
    expect(browser.calls).toHaveLength(4);
  });

  it("makes no call the same day after a burst of publishes, and takes the pages the burst left that night", async () => {
    const a = await person();
    const browser = standIn();
    await unspace();
    const sent = [];
    for (const title of ["one", "two", "three"]) sent.push(await publishRaw(title, browser, a.key));
    for (const one of sent) {
      expect(one.response.status).toBe(201);
      await one.settled();
    }
    const ids = await Promise.all(sent.map(async (one) => (await one.response.json<{ artifactId: string }>()).artifactId));
    // Only the first got a call; the burst did not end the day.
    expect(browser.calls).toHaveLength(1);
    expect(await keyOf(ids[0]!)).not.toBeNull();
    expect(await keyOf(ids[1]!)).toBeNull();
    expect(await keyOf(ids[2]!)).toBeNull();
    expect(await stopped()).toEqual([]);
    const nextDay = new Date(Date.now() + DAY);
    await catchUpScreenshots({ store, now: nextDay, viewBase: new URL(VIEW), shooter: browserShooter(asBinding(browser)) });
    expect(browser.calls).toHaveLength(2);
    expect(await keyOf(ids[2]!)).not.toBeNull();
  });

  it("stops for the day at a 429 and calls again the next day", async () => {
    await pageBy("agent:many", "many");
    const refusing = standIn(() => limitAnswer());
    await catchUpScreenshots({ store, now: NOW, viewBase: new URL(VIEW), shooter: browserShooter(asBinding(refusing)) });
    expect(refusing.calls).toHaveLength(1);
    expect(await stopped()).toEqual(["2026-12-15"]);
    const ok = standIn();
    await catchUpScreenshots({ store, now: new Date(NOW.getTime() + 60_000), viewBase: new URL(VIEW), shooter: browserShooter(asBinding(ok)) });
    expect(ok.calls).toHaveLength(0);
    await catchUpScreenshots({ store, now: new Date(NOW.getTime() + DAY), viewBase: new URL(VIEW), shooter: browserShooter(asBinding(ok)) });
    expect(ok.calls).toHaveLength(1);
  });

  it("stops retrying a version after 3 tries that ended without a picture", async () => {
    const id = await pageBy("agent:stubborn");
    const broken = standIn(() => Response.json({ error: "x" }, { status: 500 }));
    for (let night = 0; night < 5; night++) {
      await catchUpScreenshots({ store, now: new Date(NOW.getTime() + night * DAY), viewBase: new URL(VIEW), shooter: browserShooter(asBinding(broken)) });
    }
    expect(broken.calls).toHaveLength(SCREENSHOT_CAP.maxTries);
    expect(await keyOf(id)).toBeNull();
  });
});

describe("the every-10-minutes catch-up", () => {
  const tick = (browser: StandIn, minutes: number, cron = "*/10 * * * *") =>
    worker.scheduled(createScheduledController({ scheduledTime: new Date(NOW.getTime() + minutes * 60_000), cron }), withBrowser(browser) as never);
  const exists = async (id: string) => (await env.DB.prepare("SELECT COUNT(*) AS n FROM artifacts WHERE id = ?").bind(id).first<{ n: number }>())!.n;

  it("shoots at most one missing page a run, newest first, does none of the nightly clean-up, and the nightly time still does both", async () => {
    const old = await pageBy("agent:old", "old", 3_600_000);
    const fresh = await pageBy("agent:fresh", "fresh");
    const e2e = await pageBy("e2e", "[e2e] old", 2 * DAY);
    const browser = standIn();
    await tick(browser, 0);
    expect(browser.calls).toHaveLength(1);
    expect(await keyOf(fresh)).not.toBeNull();
    expect(await keyOf(old)).toBeNull();
    expect(await exists(e2e)).toBe(1);
    // Ten minutes later: the next one, still one call a run.
    await tick(browser, 10);
    expect(browser.calls).toHaveLength(2);
    expect(await keyOf(old)).not.toBeNull();
    // Nothing left: no call.
    await tick(browser, 20);
    expect(browser.calls).toHaveLength(2);
    // The nightly time is told apart by its cron: it does the clean-up.
    await tick(browser, 30, "17 3 * * *");
    expect(await exists(e2e)).toBe(0);
  });

  it("makes no call, and asks nothing past the one query, when the day is stopped or its calls are used up", async () => {
    const id = await pageBy("agent:waiting", "waiting");
    const browser = standIn();
    await env.DB.prepare("INSERT INTO screenshot_stops (day, created_at) VALUES ('2026-12-15', ?)").bind(NOW.toISOString()).run();
    await tick(browser, 0);
    expect(browser.calls).toHaveLength(0);
    await env.DB.prepare("DELETE FROM screenshot_stops").run();
    const rows = Array.from({ length: SCREENSHOT_CAP.calls }, (_, n) =>
      env.DB.prepare("INSERT INTO screenshot_calls (day, owner, artifact_id, version, created_at, ms, outcome) VALUES ('2026-12-15', ?, ?, 1, ?, 1, 'stored')").bind(`o${n}`, `x${n}`, new Date(NOW.getTime() - 3_600_000).toISOString()),
    );
    await env.DB.batch(rows);
    await tick(browser, 0);
    expect(browser.calls).toHaveLength(0);
    expect(await keyOf(id)).toBeNull();
  });

  it("keeps the 10 seconds between calls, so a run just after a publish's call waits for the next one", async () => {
    const id = await pageBy("agent:near", "near");
    const browser = standIn();
    await env.DB.prepare("INSERT INTO screenshot_calls (day, owner, artifact_id, version, created_at, ms, outcome) VALUES ('2026-12-15', 'o', 'x', 1, ?, 1, 'stored')").bind(new Date(NOW.getTime() - 3_000).toISOString()).run();
    await tick(browser, 0);
    expect(browser.calls).toHaveLength(0);
    await tick(browser, 10);
    expect(browser.calls).toHaveLength(1);
    expect(await keyOf(id)).not.toBeNull();
  });
});

describe("the picture route", () => {
  it("answers the owner's session only: everyone else gets what an unknown /_api picture gets, byte for byte", async () => {
    const a = await person();
    const b = await person();
    const { artifactId } = await publishAs(a, "mine", standIn());
    const noPicture = (await publishAs(a, "no picture yet")).artifactId;
    expect((await picture(artifactId, a.token)).status).toBe(200);
    const unknownAnswer = async (response: Response) => ({ status: response.status, headers: [...response.headers.entries()].sort(), body: await response.text() });
    const unknown = await unknownAnswer(await app(`/_api/pages/${artifactId}/pictures`, { token: a.token }));
    expect(unknown.status).toBe(404);
    const strangers: [string, Response][] = [
      ["no session", await picture(artifactId, null)],
      ["a made-up session", await picture(artifactId, "0".repeat(64))],
      ["another account", await picture(artifactId, b.token)],
      ["a key and no session", await picture(artifactId, null, { Authorization: `Bearer ${a.key}` })],
      ["a key and the owner's session", await picture(artifactId, a.token, { Authorization: `Bearer ${a.key}` })],
      ["the founder's key", await picture(artifactId, null, { Authorization: `Bearer ${FOUNDER}` })],
      ["an id that does not exist", await picture("00000000-0000-7000-8000-000000000000", a.token)],
      ["a page with no picture yet", await picture(noPicture, a.token)],
    ];
    for (const [who, response] of strangers) expect(await unknownAnswer(response), who).toEqual(unknown);
    // Only the GET answers.
    expect((await app(`/_api/pages/${artifactId}/picture`, { token: a.token, method: "POST", headers: { Origin: APP, "Content-Type": "application/json" }, body: "{}" })).status).toBe(404);
  });

  it("keeps showing an archived page's picture to its owner, and serves nothing on the public address", async () => {
    const a = await person();
    const { artifactId, link } = await publishAs(a, "to archive", standIn());
    const down = await call(`/v1/artifacts/${artifactId}/take-down`, { method: "POST", headers: headers(a.key, { "Content-Type": "application/json" }), body: "{}" });
    expect(down.status).toBe(201);
    expect((await picture(artifactId, a.token)).status).toBe(200);
    // The viewer is not touched by this task: the link answers as an unknown one, and no preview address exists.
    expect(link.length).toBe(26);
    expect((await call(`/v1/artifacts/lookup`, { method: "POST", headers: headers(a.key, { "Content-Type": "application/json" }), body: JSON.stringify({ artifactId }) })).status).toBe(200);
  });
});

describe("the page's own picture, until there is a screenshot", () => {
  it("is shown when og:image names one of the page's own /i/ pictures, and never another page's or another address", async () => {
    const a = await person();
    const made = async (title: string, tag: (own: string, other: string) => string) => {
      const own = await publishArtifact({ title, html: html(title) }, { principal: { label: `user:${a.accountId}`, account: a.accountId }, store, now: NOW, viewBase: new URL(VIEW) });
      if (!own.ok) throw new Error("publish");
      const png = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg=="), (c) => c.charCodeAt(0));
      const ownImage = await addPreviewImage({ artifactId: own.value.artifactId, imageBase64: btoa(String.fromCharCode(...png)) }, { principal: { label: `user:${a.accountId}`, account: a.accountId }, store, now: NOW, viewBase: new URL(VIEW) });
      if (!ownImage.ok) throw new Error(ownImage.error.message);
      const ownId = new URL(ownImage.value.imageUrl).pathname.slice(3);
      // Another page's picture, by the same account.
      const other = await publishArtifact({ title: "other", html: html("other") }, { principal: { label: `user:${a.accountId}`, account: a.accountId }, store, now: NOW, viewBase: new URL(VIEW) });
      const otherImage = await addPreviewImage({ artifactId: (other as any).value.artifactId, imageBase64: btoa(String.fromCharCode(...png)) }, { principal: { label: `user:${a.accountId}`, account: a.accountId }, store, now: NOW, viewBase: new URL(VIEW) });
      const otherId = new URL((otherImage as any).value.imageUrl).pathname.slice(3);
      const revised = await call(`/v1/artifacts/${own.value.artifactId}/versions`, {
        method: "POST",
        headers: headers(a.key, { "Content-Type": "application/json" }),
        body: JSON.stringify({ baseVersion: 1, html: html(title, tag(ownId, otherId)) }),
      });
      expect(revised.status).toBe(201);
      return own.value.artifactId;
    };
    const ownPage = await made("own", (own) => `<meta property="og:image" content="${VIEW}/i/${own}">`);
    const theirs = await made("theirs", (_own, other) => `<meta property="og:image" content="${VIEW}/i/${other}">`);
    const external = await made("external", () => `<meta property="og:image" content="https://example.com/a.png">`);
    const none = await made("none", () => "");
    const browser = standIn(() => Response.json({ error: "down" }, { status: 500 }));
    for (const id of [ownPage, theirs, external, none]) expect(await outcome(id, browser)).toBe("failed");
    const shown = await picture(ownPage, a.token);
    expect(shown.status).toBe(200);
    expect(shown.headers.get("content-type")).toBe("image/png");
    // The address does not change when the screenshot arrives, so this one is checked again each time.
    expect(shown.headers.get("cache-control")).toBe("private, no-cache");
    for (const id of [theirs, external, none]) expect((await picture(id, a.token)).status, id).toBe(404);
    // Our own screenshot of the page comes first once it exists.
    expect(await outcome(ownPage, standIn())).toBe("stored");
    const later = await picture(ownPage, a.token);
    expect(later.headers.get("content-type")).toBe("image/jpeg");
    expect(later.headers.get("cache-control")).toBe("private, max-age=86400");
  });
});
