// The signs of abuse (T-0239): what is counted for each, that the counting stays cheap, the nightly comparison, who sees a notice,
// and that nothing secret is stored. The limiter is the stand-in of limiter-standin.ts.
import { createExecutionContext, createScheduledController, waitOnExecutionContext } from "cloudflare:test";
import { ABUSE_THRESHOLDS, ANYONE, countAbuse, RATE_LIMITS, signIn, utcDay, type AbuseKind, type AbuseStore, type Tally } from "@spectral/core";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { credentialLine, serviceLine, SERVICE_EXPLANATION } from "../app/src/lib/notice-words";
import { tally } from "../src/abuse";
import worker from "../src/index";
import { artifactStore } from "../src/store";
import { env, headers, KEY, META, migrate, ORIGIN } from "./helpers";
import { limiters } from "./limiter-standin";

const APP = "https://app.speck.page";
const ADDRESS = "192.0.2.77";
const WRONG = "w".repeat(64);
const TODAY = utcDay(new Date());

beforeAll(migrate);
afterEach(() => vi.restoreAllMocks());
beforeEach(async () => {
  tally.clear();
  await env.DB.batch(["abuse_counts", "abuse_notices"].map((t) => env.DB.prepare(`DELETE FROM ${t}`)));
});

type Limited = typeof env & ReturnType<typeof limiters>;
const limitedEnv = (): Limited => ({ ...env, ...limiters() });
const send = (e: Limited, url: string, init: RequestInit = {}) => {
  const request = new Request(url, { redirect: "manual", ...init });
  request.headers.set("cf-connecting-ip", ADDRESS);
  return worker.fetch(request as never, e);
};
const whoami = (e: Limited, key: string) => send(e, `${ORIGIN}/v1/whoami`, { headers: headers(key) });
const cookie = (token: string) => ({ Cookie: `__Host-session=${token}` });
const counts = async () =>
  (await env.DB.prepare("SELECT day, kind, subject, account, n FROM abuse_counts ORDER BY kind, subject").all<{ day: string; kind: string; subject: string; account: string; n: number }>()).results;
const countOf = async (kind: string, subject: string) => (await counts()).find((r) => r.kind === kind && r.subject === subject)?.n ?? 0;

let githubIds = 880_000;
async function person(subject = String(githubIds++)) {
  const ctx = { principal: null, store: artifactStore(env), now: new Date(), houseGithubId: env.HOUSE_GITHUB_ID };
  const signed = await signIn({ provider: "github", subject, name: "someone" }, ctx);
  if (!signed.ok) throw new Error("sign-in");
  return { token: signed.value.token, accountId: signed.value.accountId };
}
const notices = async (token: string) => (await send(limitedEnv(), `${APP}/_api/notices`, { headers: cookie(token) })).json<any>();

async function accountKey() {
  const response = await send(limitedEnv(), `${ORIGIN}/v1/accounts`, { method: "POST", headers: headers("founder-test-key", { "Content-Type": "application/json" }), body: "{}" });
  return (await response.json()) as { accountId: string; keyId: string; key: string };
}

describe("what is counted", () => {
  it("a key's requests and its refusals, by its id, with its owner", async () => {
    const issued = await accountKey();
    tally.clear();
    await env.DB.prepare("DELETE FROM abuse_counts").run();
    const e = limitedEnv();
    for (let i = 0; i < 3; i++) expect((await whoami(e, issued.key)).status).toBe(200);
    e.LIMIT_KEY_BURST.counts.set(`key:${issued.keyId}`, RATE_LIMITS.LIMIT_KEY_BURST.limit);
    for (let i = 0; i < 2; i++) expect((await whoami(e, issued.key)).status).toBe(429);
    const subject = `key:${issued.keyId}`;
    expect(await counts()).toEqual([
      { day: TODAY, kind: "limited", subject, account: issued.accountId, n: 2 },
      { day: TODAY, kind: "requests", subject, account: issued.accountId, n: 5 },
    ]);
  });

  it("each message of a batch is a request", async () => {
    const batch = [1, 2, 3].map((id) => ({ jsonrpc: "2.0", id, method: "tools/list", params: {} }));
    await (await send(limitedEnv(), `${ORIGIN}/mcp`, { method: "POST", headers: headers(KEY, { "Content-Type": "application/json", Accept: "application/json, text/event-stream" }), body: JSON.stringify(batch) })).body?.cancel();
    expect(await countOf("requests", "label:agent:test")).toBe(3);
  });

  it("refused keys and cookies, then the refusals of a guesser, as totals; nothing secret or of the address is stored", async () => {
    const e = limitedEnv();
    for (let i = 0; i < 3; i++) expect((await whoami(e, WRONG)).status).toBe(401);
    expect((await send(e, `${APP}/_api/session`, { headers: cookie("a".repeat(64)) })).status).toBe(401);
    expect(await countOf("refused", ANYONE)).toBe(4);
    e.LIMIT_GUESS.counts.set(`address:${ADDRESS}`, RATE_LIMITS.LIMIT_GUESS.limit);
    expect((await whoami(e, WRONG)).status).toBe(429);
    expect(await countOf("limited", ANYONE)).toBe(1);
    // Now refused from the isolate's memory: counted, but nothing is written until a whole batch waits.
    for (let i = 0; i < 100; i++) await (await whoami(e, KEY)).body?.cancel();
    expect(await countOf("limited", ANYONE)).toBe(101);
    const stored = JSON.stringify(await counts());
    for (const secret of [WRONG, KEY, "a".repeat(64), ADDRESS]) expect(stored).not.toContain(secret);
  });

  it("a signed-in browser's refusals by its account", async () => {
    const me = await person();
    const e = limitedEnv();
    for (const limiter of [e.LIMIT_SESSION_BURST]) limiter.limit = async () => ({ success: false });
    expect((await send(e, `${APP}/_api/session`, { headers: cookie(me.token) })).status).toBe(429);
    expect(await counts()).toEqual([{ day: TODAY, kind: "limited", subject: `account:${me.accountId}`, account: me.accountId, n: 1 }]);
  });

  it("a sign-in callback that signs nobody in, and a limited sign-in", async () => {
    const e = { ...limitedEnv(), GITHUB_CLIENT_SECRET: "test-client-secret" };
    const callback = () => send(e, `${APP}/auth/github/callback?code=x&state=y`);
    expect((await callback()).headers.get("location")).toBe("/?signin=failed");
    expect(await countOf("sign_in_failed", ANYONE)).toBe(1);
    e.LIMIT_SIGN_IN.counts.set(`address:${ADDRESS}`, RATE_LIMITS.LIMIT_SIGN_IN.limit);
    expect((await callback()).status).toBe(429);
    expect(await countOf("limited", ANYONE)).toBe(1);
  });

  it("a count that cannot be written fails no request", async () => {
    const prepare = env.DB.prepare.bind(env.DB);
    const spy = vi.spyOn(env.DB, "prepare").mockImplementation((query: string) => {
      if (query.includes("abuse_counts")) throw new Error("D1 is full");
      return prepare(query);
    });
    expect((await whoami(limitedEnv(), KEY)).status).toBe(200);
    expect((await whoami(limitedEnv(), WRONG)).status).toBe(401);
    spy.mockRestore();
  });
});

describe("the count never slows a request (T-0245)", () => {
  it("answers before a slow write ends, and the count is still written", async () => {
    const prepare = env.DB.prepare.bind(env.DB);
    const spy = vi.spyOn(env.DB, "prepare").mockImplementation((query: string) => {
      const statement = prepare(query);
      if (!query.startsWith("INSERT INTO abuse_counts")) return statement;
      return {
        bind: (...values: unknown[]) => {
          const bound = statement.bind(...values);
          return { first: async () => (await new Promise((resolve) => setTimeout(resolve, 1500)), bound.first()) };
        },
      } as unknown as D1PreparedStatement;
    });
    const ctx = createExecutionContext();
    const request = new Request(`${ORIGIN}/v1/whoami`, { headers: headers(KEY) });
    const started = Date.now();
    const response = await worker.fetch(request as never, limitedEnv(), ctx);
    const took = Date.now() - started;
    expect(response.status).toBe(200);
    expect(await countOf("requests", "label:agent:test")).toBe(0);
    expect(took).toBeLessThan(1500);
    await waitOnExecutionContext(ctx);
    expect(await countOf("requests", "label:agent:test")).toBe(1);
    spy.mockRestore();
  });
});

describe("an agent that waits (T-0245)", () => {
  const META_2026 = { "io.modelcontextprotocol/protocolVersion": "2026-07-28", "io.modelcontextprotocol/clientInfo": { name: "test", version: "1" }, "io.modelcontextprotocol/clientCapabilities": { extensions: { "io.modelcontextprotocol/tasks": {} } } };
  const mcp = async (method: string, params: Record<string, unknown>) => {
    const response = await send(limitedEnv(), `${ORIGIN}/mcp`, {
      method: "POST",
      headers: headers(KEY, { "Content-Type": "application/json", Accept: "application/json, text/event-stream", "MCP-Protocol-Version": "2026-07-28", "Mcp-Method": method, "Mcp-Name": String(params.name ?? params.taskId) }),
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params: { ...params, _meta: META_2026 } }),
    });
    const text = await response.text();
    expect(response.status, text).toBe(200);
    return text;
  };
  const night = async () => {
    await worker.scheduled(createScheduledController({ scheduledTime: new Date(Date.parse(TODAY) + 86_400_000 + 3 * 3_600_000), cron: "17 3 * * *" }), env);
    return (await env.DB.prepare("SELECT kind, subject FROM abuse_notices").all()).results;
  };

  it("600 checks by tasks/get make no notice", async () => {
    for (let i = 0; i < 600; i++) expect(await mcp("tasks/get", { taskId: "made-up" })).toContain("no such task");
    expect(await countOf("requests", "label:agent:test")).toBe(0);
    expect(await night()).toEqual([]);
  }, 60_000);

  it("600 publishes make one", async () => {
    for (let i = 0; i < 600; i++) {
      const published = await mcp("tools/call", { name: "publish_artifact", arguments: { title: "t", html: `<!doctype html>${META}<p>${i}</p>` } });
      expect(published).toContain("artifactId");
    }
    expect(await night()).toEqual([{ kind: "unusual", subject: "label:agent:test" }]);
  }, 120_000);

  it("in a batch, every message but a check counts, and a refused check still counts as a refusal", async () => {
    const batch = [{ jsonrpc: "2.0", id: 1, method: "tasks/get", params: { taskId: "a" } }, { jsonrpc: "2.0", id: 2, method: "tools/list" }, { jsonrpc: "2.0", id: 3, method: "tasks/get", params: { taskId: "b" } }];
    const post = (e: Limited) => send(e, `${ORIGIN}/mcp`, { method: "POST", headers: headers(KEY, { "Content-Type": "application/json", Accept: "application/json, text/event-stream" }), body: JSON.stringify(batch) });
    await (await post(limitedEnv())).body?.cancel();
    expect(await countOf("requests", "label:agent:test")).toBe(1);
    const e = limitedEnv();
    e.LIMIT_KEY_BURST.counts.set("label:agent:test", RATE_LIMITS.LIMIT_KEY_BURST.limit);
    const refused = await send(e, `${ORIGIN}/mcp`, { method: "POST", headers: headers(KEY, { "Content-Type": "application/json" }), body: JSON.stringify(batch[0]) });
    expect(refused.status).toBe(429);
    expect(await countOf("limited", "label:agent:test")).toBe(1);
    // Refused unread (T-0248), so it is not known to be a check and counts as a request.
    expect(await countOf("requests", "label:agent:test")).toBe(2);
  });

  it("a refused request is answered without its body being read, and an unrefused check is read and left out", async () => {
    const check = new TextEncoder().encode(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tasks/get", params: { taskId: "a" } }));
    let read = false;
    const post = async (e: Limited) => {
      read = false;
      // No high water mark: nothing is pulled until someone reads.
      const body = new ReadableStream({ pull: (c) => { read = true; c.enqueue(check); c.close(); } }, { highWaterMark: 0 });
      const response = await send(e, `${ORIGIN}/mcp`, { method: "POST", headers: headers(KEY, { "Content-Type": "application/json", Accept: "application/json, text/event-stream" }), body, duplex: "half" } as RequestInit);
      await response.body?.cancel();
      return response.status;
    };
    expect(await post(limitedEnv())).not.toBe(429);
    expect(read).toBe(true);
    expect(await countOf("requests", "label:agent:test")).toBe(0);
    const e = limitedEnv();
    e.LIMIT_KEY_BURST.counts.set("label:agent:test", RATE_LIMITS.LIMIT_KEY_BURST.limit);
    expect(await post(e)).toBe(429);
    expect(read).toBe(false);
  });
});

describe("the words (T-0245)", () => {
  const now = Date.parse("2026-07-20T12:00:00.000Z");
  const unusual = (usual: number) => ({ kind: "unusual" as const, count: 600, usual, daysAgo: 1 });
  const old = { madeAt: "2026-06-01T00:00:00.000Z", inUse: true };

  it("callers with no valid credential are not called strangers, and the card says who else they are", () => {
    const line = serviceLine({ kind: "refused", count: 200, usual: null, daysAgo: 1, label: null });
    expect(line).toBe("Callers with no valid key or sign-in: 200 keys or sign-ins were refused yesterday.");
    expect(SERVICE_EXPLANATION).toContain("your own expired agent tokens and ended sessions");
  });

  it("says none before only when there was none, and no usual yet in a credential's first week", async () => {
    expect(credentialLine(unusual(0), old, now)).toContain("(none in the days before)");
    expect(credentialLine(unusual(1 / 7), old, now)).toContain("(fewer than 1 a day in the days before)");
    expect(credentialLine(unusual(70), old, now)).toContain("(about 70 a day)");
    // The notice is of 19 July: a key made on the 13th is 6 days old then, one made on the 12th has its 7 days before it.
    expect(credentialLine(unusual(0), { ...old, madeAt: "2026-07-13T23:00:00.000Z" }, now)).toBe("600 requests yesterday, in its first week, so there is no usual yet. Not you? Revoke it.");
    expect(credentialLine(unusual(0), { ...old, madeAt: "2026-07-12T01:00:00.000Z" }, now)).toContain("(none in the days before)");
  });

  it("the nightly check keeps an average that rounds to 0 apart from none", async () => {
    const put = (day: string, subject: string, units: number) => artifactStore(env).addAbuseCount({ day, kind: "requests", subject, account: "", units });
    await put(TODAY, "key:some", 600);
    await put(utcDay(new Date(), 3), "key:some", 1);
    await put(TODAY, "key:none", 600);
    await worker.scheduled(createScheduledController({ scheduledTime: new Date(Date.parse(TODAY) + 86_400_000 + 3 * 3_600_000), cron: "17 3 * * *" }), env);
    const { results } = await env.DB.prepare("SELECT subject, usual FROM abuse_notices ORDER BY subject").all<{ subject: string; usual: number }>();
    expect(results).toEqual([{ subject: "key:none", usual: 0 }, { subject: "key:some", usual: 1 / 7 }]);
  });

  it("does not say to revoke what is revoked", () => {
    expect(credentialLine({ kind: "limited", count: 412, usual: null, daysAgo: 1 }, { ...old, inUse: false }, now)).toBe("Limited 412 times yesterday.");
  });
});

describe("what counting costs", () => {
  it("writes in flight are thinned too: a new isolate does not write every event before its first answer (T-0245)", async () => {
    let writes = 0;
    let answer = () => {};
    const answered = new Promise<void>((resolve) => (answer = resolve));
    const store = { addAbuseCount: async ({ units }: { units: number }) => (writes++, await answered, units) } as unknown as AbuseStore;
    const mine: Tally = new Map();
    const all = Array.from({ length: 3000 }, () => countAbuse(mine, store, { kind: "requests", subject: "key:k" }, new Date()));
    expect(writes).toBeLessThan(150);
    answer();
    await Promise.all(all);
  });

  it("one row written for a hundred requests once a count is large, and the count stays close", async () => {
    let stored = 0;
    let writes = 0;
    const store = { addAbuseCount: async ({ units }: { units: number }) => (writes++, (stored += units)) } as unknown as AbuseStore;
    const mine: Tally = new Map();
    for (let i = 0; i < 100_000; i++) await countAbuse(mine, store, { kind: "requests", subject: "key:k" }, new Date());
    expect(writes).toBeLessThan(1_200);
    expect(stored).toBeGreaterThan(99_900);
    expect(stored).toBeLessThanOrEqual(100_000);
  });
});

describe("the nightly check", () => {
  const NIGHT = new Date("2026-07-20T03:17:00.000Z");
  const put = (day: string, kind: AbuseKind, subject: string, n: number, account = "") =>
    artifactStore(env).addAbuseCount({ day, kind, subject, account, units: n });
  const run = () => worker.scheduled(createScheduledController({ scheduledTime: NIGHT, cron: "17 3 * * *" }), env);
  const found = async () =>
    (await env.DB.prepare("SELECT day, kind, subject, n, usual FROM abuse_notices ORDER BY kind, subject").all()).results;

  it("records what yesterday crossed, at its number and not below", async () => {
    const day = "2026-07-19";
    const t = ABUSE_THRESHOLDS;
    await put(day, "limited", "key:a", t.limited);
    await put(day, "limited", "key:b", t.limited - 1);
    await put(day, "limited", ANYONE, t.limitedAnyone - 1);
    await put(day, "refused", ANYONE, t.refused);
    await put(day, "sign_in_failed", ANYONE, t.signInFailed);
    // Far above its own days (70 a day on average); busy, but as usual (200 a day); under the floor; the smoke test's key.
    await put(day, "requests", "key:far", t.unusualAtLeast);
    await put("2026-07-15", "requests", "key:far", 490);
    await put(day, "requests", "key:steady", 900);
    for (let i = 12; i < 19; i++) await put(`2026-07-${i}`, "requests", "key:steady", 200);
    await put(day, "requests", "key:small", t.unusualAtLeast - 1);
    await put(day, "requests", "label:e2e", 100_000);
    // Today's counts wait for tomorrow.
    await put("2026-07-20", "refused", "key:today", 1000);
    await run();
    await run();
    expect(await found()).toEqual([
      { day, kind: "limited", subject: "key:a", n: t.limited, usual: null },
      { day, kind: "refused", subject: ANYONE, n: t.refused, usual: null },
      { day, kind: "sign_in_failed", subject: ANYONE, n: t.signInFailed, usual: null },
      { day, kind: "unusual", subject: "key:far", n: t.unusualAtLeast, usual: 70 },
    ]);
  });

  it("removes counts and notices older than 30 days", async () => {
    await put("2026-06-19", "refused", ANYONE, 1);
    await put("2026-06-20", "refused", ANYONE, 1);
    await artifactStore(env).recordAbuseNotices([
      { day: "2026-06-19", kind: "refused", subject: ANYONE, account: "", count: 1, usual: null },
      { day: "2026-06-20", kind: "refused", subject: ANYONE, account: "", count: 1, usual: null },
    ]);
    await run();
    expect((await counts()).map((r) => r.day)).toEqual(["2026-06-20"]);
    expect((await found()).map((r) => r.day)).toEqual(["2026-06-20"]);
  });
});

describe("who sees a notice", () => {
  const notice = (daysAgo: number, subject: string, account: string, count: number) => ({ day: utcDay(new Date(), daysAgo), kind: "limited" as const, subject, account, count, usual: null });

  it("the owner of the credential, the newest day of each, and nobody else; the service's only the founder", async () => {
    const [mine, other, founder] = [await person(), await person(), await person(env.HOUSE_GITHUB_ID)];
    await artifactStore(env).recordAbuseNotices([
      notice(2, "key:k1", mine.accountId, 50),
      notice(1, "key:k1", mine.accountId, 412),
      notice(1, "agent:g1", mine.accountId, 30),
      notice(3, `account:${mine.accountId}`, mine.accountId, 25),
      notice(8, "key:old", mine.accountId, 99),
      notice(1, ANYONE, "", 200),
      notice(1, "label:agent:test", "", 21),
    ]);
    expect(await notices(mine.token)).toEqual({
      credentials: [
        { credential: "agent", id: "g1", kind: "limited", count: 30, usual: null, daysAgo: 1 },
        { credential: "key", id: "k1", kind: "limited", count: 412, usual: null, daysAgo: 1 },
      ],
      sessions: [{ kind: "limited", count: 25, usual: null, daysAgo: 3 }],
      service: null,
    });
    expect(await notices(other.token)).toEqual({ credentials: [], sessions: [], service: null });
    expect(await notices(founder.token)).toEqual({
      credentials: [],
      sessions: [],
      service: [
        { label: null, kind: "limited", count: 200, usual: null, daysAgo: 1 },
        { label: "agent:test", kind: "limited", count: 21, usual: null, daysAgo: 1 },
      ],
    });
    expect((await send(limitedEnv(), `${APP}/_api/notices`)).status).toBe(401);
  });
});
