// R-0003 §7 Task E. Runs in workerd; PostHog is stubbed at the global fetch.
import { ErrorCode, OpenFeature } from "@openfeature/server-sdk";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  FLAGS_URL,
  FLAG_TTL_MS,
  PostHogFlagsProvider,
  flagDistinctId,
  isFlagEnabled,
  resetFlags,
} from "../src/flags";
import { call, env, headers, httpPublish, KEY, META, migrate, tool } from "./helpers";

type Stub = (url: string, init: RequestInit) => Response | Promise<Response>;

const FLAG = "spectral-example";
const REVISE = "spectral-revise";
/** What /healthz answers with every flag off. */
const healthy = () => ({ status: "ok", version: env.CF_VERSION_METADATA!.id });
const OTHER = "spectral-other";
const answer = (enabled: Record<string, boolean>, extra: object = {}) =>
  Response.json({
    flags: Object.fromEntries(Object.entries(enabled).map(([k, v]) => [k, { key: k, enabled: v }])),
    errorsWhileComputingFlags: false,
    ...extra,
  });

const on: Stub = () => answer({ [FLAG]: true, [OTHER]: true, [REVISE]: true });
const off: Stub = () => answer({ [FLAG]: false, [REVISE]: false });
const unavailable: Stub = () => Promise.reject(new TypeError("network error"));
const quota: Stub = () => answer({ [FLAG]: true, [REVISE]: true }, { quotaLimited: ["feature_flags"] });
/** Brings the current lookup's deadline forward, so that no failure case waits it out. */
let expire: (() => void) | undefined;
/** Never answers; ends only when the caller's signal aborts, as a real fetch does. */
const hang: Stub = (_url, init) =>
  new Promise((_resolve, reject) => {
    init.signal!.addEventListener("abort", () => reject(init.signal!.reason));
    expire?.();
  });
/** Answers "on" after `ms`, unless the caller gives up first. */
const slow =
  (ms: number): Stub =>
  (_url, init) =>
    new Promise((resolve, reject) => {
      const timer = setTimeout(() => resolve(on(_url, init)), ms);
      init.signal!.addEventListener("abort", () => {
        clearTimeout(timer);
        reject(init.signal!.reason);
      });
    });

const FAILURES: [string, Stub, ErrorCode?][] = [
  ["a timeout", hang],
  ["a network error", unavailable],
  ["a synchronous fetch error", () => { throw new Error("boom"); }],
  // Only the status says these are bad: each body would otherwise turn the flag on.
  ...[300, 302, 400, 401, 403, 404, 429, 500, 503].map(
    (status): [string, Stub] => [
      `a ${status} with a flag-shaped body`,
      () => new Response(JSON.stringify({ flags: { [FLAG]: { enabled: true } }, errorsWhileComputingFlags: false }), { status }),
    ],
  ),
  ["malformed JSON", () => new Response('{"flags":{"spectral-example":{"enabled":true}', { status: 200 })],
  ["a null body", () => Response.json(null)],
  ["no flags object", () => Response.json({ errorsWhileComputingFlags: false })],
  ["a non-boolean value", () => Response.json({ flags: { [FLAG]: { enabled: "true" } }, errorsWhileComputingFlags: false }), ErrorCode.PARSE_ERROR],
  ["an unknown flag", () => answer({ [OTHER]: true }), ErrorCode.FLAG_NOT_FOUND],
  ["a quotaLimited response", quota],
  ["an empty quotaLimited list", () => answer({ [FLAG]: true }, { quotaLimited: [] })],
  ["a null quotaLimited", () => answer({ [FLAG]: true }, { quotaLimited: null })],
  ["errorsWhileComputingFlags: true", () => answer({ [FLAG]: true, [OTHER]: true }, { errorsWhileComputingFlags: true })],
  ["no errorsWhileComputingFlags field", () => Response.json({ flags: { [FLAG]: { enabled: true } } })],
];

let stub: Stub = off;
let sent: { url: string; init: RequestInit }[] = [];

beforeAll(migrate);
beforeEach(() => {
  resetFlags();
  sent = [];
  stub = off;
  expire = undefined;
  vi.spyOn(AbortSignal, "timeout").mockImplementation(() => {
    const deadline = new AbortController();
    expire = () => deadline.abort(new DOMException("timed out", "TimeoutError"));
    return deadline.signal;
  });
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    sent.push({ url: String(input), init: init! });
    return stub(String(input), init!);
  });
});
afterEach(() => vi.restoreAllMocks());

let domains = 0;
/** The real provider behind the real OpenFeature client, with a clock the test moves. */
function flags(token: string | undefined = "phc_test") {
  const clock = { now: 1_000_000 };
  const domain = `test-${++domains}`;
  OpenFeature.setProvider(domain, new PostHogFlagsProvider(token, () => clock.now));
  const client = OpenFeature.getClient(domain);
  const get = (key = FLAG, targetingKey = "e2e") => client.getBooleanDetails(key, false, { targetingKey });
  return { clock, get, value: async (key?: string, id?: string) => (await get(key, id)).value };
}

describe("fail closed (criterion 1)", () => {
  it("is on when PostHog says so, so the failures below are not vacuous", async () => {
    stub = on;
    expect(await flags().value()).toBe(true);
  });

  it.each(FAILURES)("returns the default and caches nothing on %s", async (_name, failure) => {
    const f = flags();
    stub = failure;
    const details = await f.get();
    expect(details.value).toBe(false);
    expect(details.reason).toBe("ERROR");
    // Immediately afterwards a good answer is used: the failure was not cached.
    stub = on;
    expect(await f.value()).toBe(true);
    expect(sent).toHaveLength(2);
  });

  it("distrusts every flag of a response with errorsWhileComputingFlags, and caches none", async () => {
    const f = flags();
    stub = () => answer({ [FLAG]: true, [OTHER]: true }, { errorsWhileComputingFlags: true });
    expect([await f.value(FLAG), await f.value(OTHER)]).toEqual([false, false]);
    stub = on;
    expect([await f.value(FLAG), await f.value(OTHER)]).toEqual([true, true]);
  });

  it("asks nothing and stays off without a project token", async () => {
    stub = on;
    expect(await flags("").value()).toBe(false);
    expect(sent).toHaveLength(0);
  });
});

// The provider's own contract, without the OpenFeature client's fallbacks around it.
describe("PostHogFlagsProvider", () => {
  const provider = (token: string | undefined = "phc_test", now?: () => number) => new PostHogFlagsProvider(token, now);
  const context = { targetingKey: "e2e" };

  it.each(FAILURES)("resolves to the caller's default with an error on %s", async (_name, failure, code) => {
    stub = failure;
    for (const defaultValue of [true, false]) {
      await expect(provider().resolveBooleanEvaluation(FLAG, defaultValue, context)).resolves.toEqual({
        value: defaultValue,
        reason: "ERROR",
        errorCode: code ?? ErrorCode.GENERAL,
      });
    }
  });

  it.each([
    ["no targeting key", "phc_test", {}, ErrorCode.TARGETING_KEY_MISSING],
    ["an empty targeting key", "phc_test", { targetingKey: "" }, ErrorCode.TARGETING_KEY_MISSING],
    ["no token", "", context, ErrorCode.PROVIDER_NOT_READY],
  ])("asks nothing and resolves to the default with %s", async (_name, token, ctx, errorCode) => {
    stub = on;
    for (const defaultValue of [true, false]) {
      expect(await provider(token).resolveBooleanEvaluation(FLAG, defaultValue, ctx)).toEqual({
        value: defaultValue,
        reason: "ERROR",
        errorCode,
      });
    }
    expect(sent).toHaveLength(0);
  });

  it("reports where a value came from", async () => {
    stub = on;
    const p = provider();
    expect(await p.resolveBooleanEvaluation(FLAG, false, context)).toEqual({ value: true, reason: "TARGETING_MATCH" });
    expect(await p.resolveBooleanEvaluation(FLAG, false, context)).toEqual({ value: true, reason: "CACHED" });
  });

  it("supports boolean flags only", async () => {
    const p = provider();
    const refused = (value: unknown) => ({ value, reason: "ERROR", errorCode: ErrorCode.TYPE_MISMATCH });
    expect(await p.resolveStringEvaluation(FLAG, "d")).toEqual(refused("d"));
    expect(await p.resolveNumberEvaluation(FLAG, 7)).toEqual(refused(7));
    expect(await p.resolveObjectEvaluation(FLAG, { d: 1 })).toEqual(refused({ d: 1 }));
    expect(sent).toHaveLength(0);
  });

  it("bounds the whole request with a signal of exactly 1,000 ms", async () => {
    const controller = new AbortController();
    const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(controller.signal);
    stub = hang;
    const pending = provider().resolveBooleanEvaluation(FLAG, false, context);
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    expect(timeout.mock.calls).toEqual([[1000]]);
    expect(sent[0]!.init.signal).toBe(controller.signal);
    controller.abort();
    expect(await pending).toMatchObject({ value: false, reason: "ERROR" });
  });

  it("releases the body of a refused response", async () => {
    const cancel = vi.fn();
    stub = () => new Response(new ReadableStream({ cancel }), { status: 503 });
    await provider().resolveBooleanEvaluation(FLAG, false, context);
    expect(cancel).toHaveBeenCalledOnce();
  });

  it("ages an entry from when it was requested, not when the answer arrived", async () => {
    let now = 0;
    const p = provider("phc_test", () => now);
    stub = () => {
      now += 10_000; // a slow answer
      return answer({ [FLAG]: true });
    };
    await p.resolveBooleanEvaluation(FLAG, false, context);
    stub = off;
    now = FLAG_TTL_MS;
    expect((await p.resolveBooleanEvaluation(FLAG, false, context)).value).toBe(false);
  });
});

describe("isFlagEnabled", () => {
  it("is off, not an error, if the OpenFeature client itself fails", async () => {
    vi.spyOn(OpenFeature, "getClient").mockImplementation(() => {
      throw new Error("boom");
    });
    await expect(isFlagEnabled(env, FLAG, null)).resolves.toBe(false);
  });

  it("keeps one provider, so its cache outlives a request", async () => {
    stub = on;
    expect([await isFlagEnabled(env, FLAG, null), await isFlagEnabled(env, FLAG, null)]).toEqual([true, true]);
    expect(sent).toHaveLength(1);
  });
});

describe("cache bound (criterion 2)", () => {
  it("reuses a value for less than 30 seconds, then re-evaluates", async () => {
    const f = flags();
    stub = on;
    expect(await f.value()).toBe(true);
    stub = off;
    f.clock.now += FLAG_TTL_MS - 1;
    expect(await f.value()).toBe(true);
    expect(sent).toHaveLength(1);
    f.clock.now += 1;
    expect(await f.value()).toBe(false);
    expect(sent).toHaveLength(2);
    expect(FLAG_TTL_MS).toBe(30_000);
  });

  it("does not extend an entry's life when it is read", async () => {
    const f = flags();
    stub = on;
    await f.value();
    stub = off;
    f.clock.now += 20_000;
    expect(await f.value()).toBe(true);
    f.clock.now += 10_000;
    expect(await f.value()).toBe(false);
  });

  it("serves no stale true when re-evaluation fails", async () => {
    const f = flags();
    stub = on;
    await f.value();
    f.clock.now += FLAG_TTL_MS;
    stub = unavailable;
    expect(await f.value()).toBe(false);
  });

  it("keeps entries apart by flag and distinct id", async () => {
    const f = flags();
    stub = on;
    expect(await f.value(FLAG, "e2e")).toBe(true);
    stub = () => answer({ [FLAG]: false, [OTHER]: false });
    expect(await f.value(FLAG, "guest")).toBe(false);
    expect(await f.value(OTHER, "e2e")).toBe(false);
    expect(await f.value(FLAG, "e2e")).toBe(true);
  });
});

describe("identifiers sent to PostHog (criterion 4)", () => {
  it.each([
    ["an agent key", "test-publish-key", "agent:test"],
    ["the e2e key", "e2e-publish-key", "e2e"],
    ["no key", null, "guest"],
    ["a wrong key", "not-a-key", "guest"],
  ])("sends only token, flag key and distinct id for %s", async (_name, key, distinctId) => {
    const extra = { Cookie: "a=1", "User-Agent": "private/1", "CF-Connecting-IP": "203.0.113.9" };
    await call("/healthz?link=abcdefghijklmnopqrstuvwxyz", { headers: headers(key, extra) });
    await call("/healthz", { headers: headers(key, extra) });
    expect(sent.map((s) => s.url)).toContain(FLAGS_URL);
    expect(sent.every((s) => s.url === FLAGS_URL)).toBe(true); // no event capture
    const { init } = sent[0]!;
    expect(init.method).toBe("POST");
    expect(init.redirect).toBe("manual"); // the body is never forwarded to another host
    expect(init.headers).toEqual({ "Content-Type": "application/json" });
    expect(JSON.parse(init.body as string)).toEqual({
      api_key: "phc_test",
      distinct_id: distinctId,
      person_properties: { distinct_id: distinctId },
      flag_keys_to_evaluate: [FLAG],
      geoip_disable: true,
    });
  });

  it.each([
    ["agent:claude", "agent:claude"],
    ["e2e", "e2e"],
    ["dan@example.com", "guest"],
    ["agent:", "guest"],
    ["agent:a b", "guest"],
    ["e2e-other", "guest"],
    ["xe2e", "guest"],
    ["not agent:claude", "guest"],
  ])("maps the key label %s to %s", (label, distinctId) => {
    expect(flagDistinctId({ label })).toBe(distinctId);
  });
});

describe("the gated behaviour on /healthz", () => {
  const health = async (key: string | null = null) => {
    const response = await call("/healthz", { headers: headers(key) });
    return [response.status, await response.json()];
  };

  it("adds example only for the distinct id the flag is on for", async () => {
    stub = (_url, init) => answer({ [FLAG]: JSON.parse(init.body as string).distinct_id === "e2e" });
    expect(await health("e2e-publish-key")).toEqual([200, { ...healthy(), example: true }]);
    expect(await health()).toEqual([200, healthy()]);
    expect(await health(KEY)).toEqual([200, healthy()]);
  });

  it.each(FAILURES)("answers 200 without it on %s", async (_name, failure) => {
    stub = failure;
    expect(await health("e2e-publish-key")).toEqual([200, healthy()]);
  });
});

describe("flags cannot change security or authorization (criterion 3, API)", () => {
  async function snapshot(response: Response) {
    const body = (await response.text())
      .replace(/[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[0-9a-f]{4}-[0-9a-f]{12}/g, "<id>")
      .replace(/\/a\/[0-9a-z]{26}/g, "/a/<link>")
      .replace(/\d{4}-\d\d-\d\dT[\d:.]+Z/g, "<time>");
    return { status: response.status, headers: Object.fromEntries(response.headers), body };
  }

  const postVersion = (artifactId: string, key: string | null) =>
    call(`/v1/artifacts/${artifactId}/versions`, {
      method: "POST",
      headers: headers(key, { "Content-Type": "application/json" }),
      body: JSON.stringify({ baseVersion: 1, html: `${META}<p>y</p>` }),
    });
  const UNKNOWN_ID = "00000000-0000-7000-8000-000000000000";

  async function observe(artifactId: string) {
    const publish = { title: "t", html: `${META}<p>x</p>` };
    const get = async (path: string, key: string | null) => snapshot(await call(path, { headers: headers(key) }));
    const health = await call("/healthz", { headers: headers("e2e-publish-key") });
    const refusal = await tool("publish_artifact", publish, null);
    return {
      example: ((await health.json()) as { example?: boolean }).example === true,
      healthHeaders: Object.fromEntries([...health.headers].filter(([k]) => k !== "content-length")),
      publishNoKey: await snapshot(await httpPublish(publish, null)),
      publishBadKey: await snapshot(await httpPublish(publish, "not-a-key")),
      publish: await snapshot(await httpPublish(publish)),
      getNoKey: await get(`/v1/artifacts/${artifactId}`, null),
      get: await get(`/v1/artifacts/${artifactId}`, KEY),
      getUnknown: await get("/v1/artifacts/00000000-0000-7000-8000-000000000000", KEY),
      unknownLink: await get("/a/abcdefghijklmnopqrstuvwxyz", null),
      mcpNoKey: refusal,
      reviseNoKey: await snapshot(await postVersion(artifactId, null)),
      reviseBadKey: await snapshot(await postVersion(artifactId, "not-a-key")),
      mcpReviseNoKey: await tool("revise_artifact", { artifactId, baseVersion: 1, fromVersion: 1 }, null),
    };
  }

  it("is identical with the flag on, off, PostHog unavailable and quota-limited", async () => {
    const { artifactId } = (await (await httpPublish({ title: "t", html: `${META}<p>x</p>` })).json()) as {
      artifactId: string;
    };
    const observed: Record<string, Omit<Awaited<ReturnType<typeof observe>>, "example">> = {};
    for (const [state, behaviour] of Object.entries({ on, off, unavailable, quota })) {
      resetFlags();
      stub = behaviour;
      const { example, ...rest } = await observe(artifactId);
      // The state really is in effect.
      expect(example, state).toBe(state === "on");
      observed[state] = rest;
    }
    const baseline = observed.off!;
    expect(
      [baseline.publishNoKey, baseline.publishBadKey, baseline.getNoKey, baseline.publish, baseline.get, baseline.getUnknown, baseline.unknownLink].map((r) => r.status),
    ).toEqual([401, 401, 401, 201, 200, 404, 404]);
    expect([baseline.reviseNoKey.status, baseline.reviseBadKey.status]).toEqual([401, 401]);
    for (const state of ["on", "unavailable", "quota"]) expect(observed[state], state).toEqual(baseline);
  });

  // The flag's own subject: it may refuse a permitted caller, and nothing else.
  it("never lets a key revise what it may not, and keeps unknown and not permitted alike", async () => {
    const publish = async (key: string) =>
      ((await (await httpPublish({ title: "t", html: `${META}<p>x</p>` }, key)).json()) as { artifactId: string })
        .artifactId;
    const mine = await publish(KEY);
    const e2e = await publish("e2e-publish-key");
    const before = await written();
    for (const [state, behaviour] of Object.entries({ on, off, unavailable, quota })) {
      resetFlags();
      stub = behaviour;
      for (const [artifactId, key] of [
        [e2e, KEY],
        [mine, "e2e-publish-key"],
      ] as const) {
        const refused = await snapshot(await postVersion(artifactId, key));
        expect(refused.status, state).toBe(404);
        expect(refused, state).toEqual(await snapshot(await postVersion(UNKNOWN_ID, key)));
        const input = { baseVersion: 1, fromVersion: 1 };
        expect(await tool("revise_artifact", { artifactId, ...input }, key), state).toEqual(
          await tool("revise_artifact", { artifactId: UNKNOWN_ID, ...input }, key),
        );
      }
      expect(await written(), state).toEqual(before);
    }
  });
});

/** Every row and file there is. */
async function written() {
  const all = async (sql: string) => (await env.DB.prepare(sql).all()).results;
  return {
    artifacts: await all("SELECT * FROM artifacts ORDER BY id"),
    versions: await all("SELECT * FROM versions ORDER BY artifact_id, version"),
    links: await all("SELECT * FROM links ORDER BY link_hash"),
    files: (await env.ARTIFACTS.list()).objects.map((o) => `${o.key} ${o.etag}`),
  };
}

describe("updating pages is behind spectral-revise", () => {
  const SWITCHED_OFF = { error: { code: "not_found", message: "updating pages is switched off right now" } };

  async function target() {
    const response = await httpPublish({ title: "t", html: `${META}<p>x</p>` });
    return ((await response.json()) as { artifactId: string }).artifactId;
  }
  const update = (artifactId: string, key = KEY) =>
    call(`/v1/artifacts/${artifactId}/versions`, {
      method: "POST",
      headers: headers(key, { "Content-Type": "application/json" }),
      body: JSON.stringify({ baseVersion: 1, html: `${META}<p>y</p>` }),
    });

  it.each([["off", off], ["missing", () => answer({ [FLAG]: true })] as [string, Stub], ...FAILURES])(
    "writes nothing and says so on %s",
    async (_name, failure) => {
      const artifactId = await target();
      const before = await written();
      stub = failure as Stub;

      const response = await update(artifactId);
      expect([response.status, await response.json()]).toEqual([404, SWITCHED_OFF]);
      for (const input of [{ baseVersion: 1, html: `${META}<p>y</p>` }, { baseVersion: 1, fromVersion: 1 }]) {
        const result = await tool("revise_artifact", { artifactId, ...input });
        expect([result.isError, result.structuredContent]).toEqual([true, SWITCHED_OFF]);
      }
      expect(await written()).toEqual(before);
    },
  );

  it("is asked for the caller's label, and on for e2e only refuses everyone else", async () => {
    const asked: unknown[] = [];
    stub = (_url, init) => {
      const { distinct_id, flag_keys_to_evaluate } = JSON.parse(init.body as string);
      asked.push([distinct_id, flag_keys_to_evaluate]);
      return answer({ [REVISE]: distinct_id === "e2e" });
    };
    const mine = await target();
    expect((await update(mine)).status).toBe(404);
    const e2e = (
      (await (await httpPublish({ title: "t", html: META }, "e2e-publish-key")).json()) as { artifactId: string }
    ).artifactId;
    expect((await update(e2e, "e2e-publish-key")).status).toBe(201);
    expect(asked).toEqual([
      ["agent:test", [REVISE]],
      ["e2e", [REVISE]],
    ]);
  });

  it("is not asked about a caller without a valid key", async () => {
    stub = on;
    expect((await update(await target(), "not-a-key")).status).toBe(401);
    expect(sent).toHaveLength(0);
  });

  // Real time and the real deadline: the two cases the 1,000 ms limit is about.
  it("uses an answer that takes 500 ms, which 300 ms would have refused", async () => {
    vi.mocked(AbortSignal.timeout).mockRestore();
    const artifactId = await target();
    stub = slow(500);
    expect((await update(artifactId)).status).toBe(201);
  });

  it("gives up on an answer that takes longer than 1,000 ms, and writes nothing", async () => {
    vi.mocked(AbortSignal.timeout).mockRestore();
    const artifactId = await target();
    const before = await written();
    stub = slow(5000);
    const started = Date.now();
    const response = await update(artifactId);
    expect([response.status, await response.json()]).toEqual([404, SWITCHED_OFF]);
    expect(Date.now() - started).toBeGreaterThanOrEqual(950);
    expect(Date.now() - started).toBeLessThan(4000);
    expect(await written()).toEqual(before);
  });

  it("does not stop finding or reading", async () => {
    const artifactId = await target();
    stub = unavailable;
    expect((await call(`/v1/artifacts/${artifactId}/versions/1`, { headers: headers(KEY) })).status).toBe(200);
  });
});
