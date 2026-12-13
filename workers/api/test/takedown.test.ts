// Taking a page down and putting it back (R-0005 §6, Task D). There is no flag, so
// nothing here switches anything on: PostHog is unreachable in every test, and a
// test that asks it anything fails.
import {
  putBackArtifact,
  reviseArtifact,
  takeDownArtifact,
  viewArtifact,
  type ArtifactStore,
  type ReviseContext,
} from "@spectral/core";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { resetFlags } from "../src/flags";
import { artifactStore } from "../src/store";
import { call, E2E_KEY, env, headers, httpPublish, KEY, linkIdOf, META, migrate, OTHER_KEY, tool } from "./helpers";

beforeAll(migrate);
let asked: number;
beforeEach(() => {
  resetFlags();
  asked = 0;
  vi.spyOn(globalThis, "fetch").mockImplementation(async () => {
    asked++;
    throw new TypeError("PostHog is unreachable");
  });
});
afterEach(() => {
  // Neither capability reads a flag, so PostHog was never asked.
  expect(asked).toBe(0);
  vi.restoreAllMocks();
});

const FOUNDER = "founder-test-key";
const page = (text: string) => `<!doctype html>${META}<p>${text}</p>`;

async function publish(key = KEY, html = page("one")) {
  const response = await httpPublish({ title: "Page", html }, key);
  expect(response.status).toBe(201);
  const { artifactId, viewUrl } = await response.json<{ artifactId: string; viewUrl: string }>();
  return { artifactId, linkId: linkIdOf(viewUrl) };
}

const post = (artifactId: string, action: "take-down" | "put-back", body: unknown = {}, key: string | null = KEY) =>
  call(`/v1/artifacts/${artifactId}/${action}`, {
    method: "POST",
    headers: headers(key, { "Content-Type": "application/json" }),
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

async function http(artifactId: string, action: "take-down" | "put-back", body?: unknown, key: string | null = KEY) {
  const response = await post(artifactId, action, body, key);
  return [response.status, await response.json<any>()] as const;
}
const takeDown = async (artifactId: string, key = KEY) => {
  const [status, body] = await http(artifactId, "take-down", {}, key);
  expect([status, Object.keys(body)]).toEqual([201, ["artifactId", "takedownId"]]);
  expect(body.artifactId).toBe(artifactId);
  return body.takedownId as number;
};
const putBack = (artifactId: string, takedownId: unknown, key = KEY) =>
  http(artifactId, "put-back", { takedownId }, key);

/** What a guest with the link is shown: the capability the viewer calls. */
async function shown(linkId: string): Promise<string | null> {
  const result = await viewArtifact({ linkId }, { store: artifactStore(env) });
  return result.ok ? new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(result.value.html) : null;
}
const unknownAnswer = () => viewArtifact({ linkId: "0".repeat(26) }, { store: artifactStore(env) });
const viewAnswer = (linkId: string) => viewArtifact({ linkId }, { store: artifactStore(env) });

/**
 * A second open take-down on a page that is already down. The API no longer makes one (T-0065), but data
 * written before that may hold them, and the rules for putting back must keep working on it.
 */
const legacyTakeDown = async (artifactId: string, by: string, at = new Date()) =>
  (
    await env.DB.prepare("INSERT INTO takedowns (artifact_id, created_at, created_by) VALUES (?, ?, ?) RETURNING id")
      .bind(artifactId, at.toISOString(), by)
      .first<{ id: number }>()
  )!.id;

const latest = async (artifactId: string) =>
  (await tool("get_artifact", { artifactId })).structuredContent.takedown;
const rows = async (artifactId: string) =>
  (
    await env.DB.prepare("SELECT * FROM takedowns WHERE artifact_id = ? ORDER BY id").bind(artifactId).all<any>()
  ).results;

describe("taking a page down and putting it back, over HTTP", () => {
  it("hides the page as a link that never existed, and shows the current version again at the same link", async () => {
    const { artifactId, linkId } = await publish();
    expect(await shown(linkId)).toBe(page("one"));
    expect(await latest(artifactId)).toBeNull();

    const takedownId = await takeDown(artifactId);
    expect(takedownId).toBeGreaterThanOrEqual(1);
    expect(await viewAnswer(linkId)).toEqual(await unknownAnswer());
    expect(await shown(linkId)).toBeNull();
    // The page is still there for a key, and says whose take-down it is.
    expect(await latest(artifactId)).toEqual({ id: takedownId, createdAt: expect.any(String), createdBy: "agent:test" });
    const record = (await tool("get_artifact", { artifactId })).structuredContent;
    expect(record.link.revokedAt).toBe(record.takedown.createdAt);

    // An update while it is down is saved, and the page stays hidden.
    const ctx: ReviseContext = { principal: { label: "agent:other" }, store: artifactStore(env), now: new Date() };
    const revised = await reviseArtifact({ artifactId, baseVersion: 1, html: page("two") }, ctx);
    expect(revised).toMatchObject({ ok: true, value: { version: 2, live: false } });
    expect(await shown(linkId)).toBeNull();

    // Putting it back shows what is current now, not what was taken down.
    expect(await putBack(artifactId, takedownId)).toEqual([200, { artifactId, takedownId }]);
    expect(await shown(linkId)).toBe(page("two"));
    const after = (await tool("get_artifact", { artifactId })).structuredContent;
    expect(after.link.revokedAt).toBeNull();
    expect(after.takedown).toMatchObject({ id: takedownId });
    expect((await rows(artifactId))[0]).toMatchObject({ undone_at: expect.any(String), undone_by: "agent:test" });
  });

  it("lets any key act on a page whose ID it has, and records who did", async () => {
    const { artifactId, linkId } = await publish(KEY);
    const takedownId = await takeDown(artifactId, OTHER_KEY);
    expect(await shown(linkId)).toBeNull();
    expect((await latest(artifactId)).createdBy).toBe("agent:other");
    expect(await putBack(artifactId, takedownId, KEY)).toEqual([200, { artifactId, takedownId }]);
    expect(await shown(linkId)).toBe(page("one"));
    expect((await rows(artifactId))[0]).toMatchObject({ created_by: "agent:other", undone_by: "agent:test" });
  });

  it("puts back twice with the latest number, and numbers two take-downs so that only the second undoes", async () => {
    const { artifactId, linkId } = await publish();
    const first = await takeDown(artifactId);
    expect((await putBack(artifactId, first))[0]).toBe(200);
    const second = await takeDown(artifactId);
    expect(second).toBeGreaterThan(first);
    expect((await rows(artifactId)).map((r) => r.id)).toEqual([first, second]);

    // The first number no longer undoes anything, and the page stays hidden.
    const [status, body] = await putBack(artifactId, first);
    expect([status, body.error.code]).toEqual([409, "conflict"]);
    expect(await shown(linkId)).toBeNull();

    expect(await putBack(artifactId, second)).toEqual([200, { artifactId, takedownId: second }]);
    expect(await putBack(artifactId, second)).toEqual([200, { artifactId, takedownId: second }]);
    expect(await shown(linkId)).toBe(page("one"));
    // The repeat did not rewrite who undid it.
    expect((await rows(artifactId))[1]).toMatchObject({ undone_by: "agent:test" });
  });

  it("never lets a late or repeated put-back undo a newer take-down", async () => {
    const { artifactId, linkId } = await publish();
    const a = await takeDown(artifactId);
    expect((await putBack(artifactId, a))[0]).toBe(200);
    const b = await takeDown(artifactId, OTHER_KEY); // someone takes it down again
    expect(await shown(linkId)).toBeNull();
    for (const stale of [a, a]) expect((await putBack(artifactId, stale))[0]).toBe(409);
    expect(await shown(linkId)).toBeNull();
    // A repeated take-down is a new one: it hides what was put back in between.
    expect((await putBack(artifactId, b))[0]).toBe(200);
    expect(await shown(linkId)).toBe(page("one"));
    const c = await takeDown(artifactId);
    expect(c).toBeGreaterThan(b);
    expect((await putBack(artifactId, b))[0]).toBe(409);
    expect(await shown(linkId)).toBeNull();
  });

  it("lets exactly one of many simultaneous take-downs write a row, and says the page is already down to the rest", async () => {
    const { artifactId, linkId } = await publish();
    const answers = await Promise.all(
      Array.from({ length: 8 }, (_, i) => http(artifactId, "take-down", {}, i % 2 ? KEY : OTHER_KEY)),
    );
    expect(answers.filter(([status]) => status === 201)).toHaveLength(1);
    for (const [status, body] of answers.filter(([status]) => status !== 201)) {
      expect([status, body.error.code, body.error.message]).toEqual([409, "conflict", expect.stringMatching(/already taken down/)]);
    }
    expect(await rows(artifactId)).toHaveLength(1);
    const [only] = answers.filter(([status]) => status === 201);
    expect((await putBack(artifactId, only![1].takedownId))[0]).toBe(200);
    expect(await shown(linkId)).toBe(page("one"));
  });

  it("refuses a take-down of a page that is already down, adds no row, and the founder's still takes force", async () => {
    const { artifactId, linkId } = await publish();
    const own = await takeDown(artifactId);
    for (const key of [KEY, OTHER_KEY]) {
      const [status, body] = await http(artifactId, "take-down", {}, key);
      expect([status, body.error.code, body.error.message]).toEqual([409, "conflict", expect.stringMatching(/already taken down/)]);
      const viaMcp = await tool("take_down_artifact", { artifactId }, key);
      expect([viaMcp.isError, viaMcp.structuredContent]).toEqual([true, body]);
    }
    expect((await rows(artifactId)).map((r) => r.id)).toEqual([own]);
    // The founder takes down a page its owner took down: a row of its own, in force over the owner's.
    const founder = await takeDown(artifactId, FOUNDER);
    expect(founder).toBeGreaterThan(own);
    expect((await putBack(artifactId, founder))[0]).toBe(409);
    expect(await shown(linkId)).toBeNull();
    // Its own twice is refused, as for anyone.
    expect((await http(artifactId, "take-down", {}, FOUNDER))[0]).toBe(409);
    expect(await rows(artifactId)).toHaveLength(2);
    expect((await putBack(artifactId, founder, FOUNDER))[0]).toBe(200);
    expect(await shown(linkId)).toBe(page("one"));
    // A page that is up again can be taken down again.
    await takeDown(artifactId);
  });

  it("the founder's take-down is written when a link is live, even with an older open founder row (T-0065 review, P8)", async () => {
    // The state T-0061's code could leave: the founder's row is open, another take-down was put back, the link is live.
    const { artifactId, linkId } = await publish();
    const old = await legacyTakeDown(artifactId, "founder");
    expect(await shown(linkId)).toBe(page("one"));
    const founder = await takeDown(artifactId, FOUNDER);
    expect(founder).toBeGreaterThan(old);
    expect(await shown(linkId)).toBeNull();
    expect(await viewAnswer(linkId)).toEqual(await unknownAnswer());
    // Now that the page is down, its own twice is refused again.
    expect((await http(artifactId, "take-down", {}, FOUNDER))[0]).toBe(409);
  });
});

describe("the receipt is the request's own (R-0005 §6.2)", () => {
  /** A store whose take-down is written at once, but whose answer is held back until `release`. */
  function held(label: string, at: Date) {
    let release!: () => void;
    let wrote!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const written = new Promise<void>((resolve) => (wrote = resolve));
    const real = artifactStore(env);
    const store: ArtifactStore = {
      ...real,
      takeDown: async (takedown) => {
        const id = await real.takeDown(takedown);
        wrote();
        await gate;
        return id;
      },
    };
    return { release, written, ctx: { principal: { label }, store, now: at } satisfies ReviseContext };
  }
  const plain = (label: string, at: Date): ReviseContext => ({
    principal: { label },
    store: artifactStore(env),
    now: at,
  });

  it.each([
    ["distinct timestamps", new Date("2026-12-09T10:00:00.000Z"), new Date("2026-12-09T10:00:01.000Z")],
    ["equal timestamps", new Date("2026-12-09T10:00:00.000Z"), new Date("2026-12-09T10:00:00.000Z")],
    ["B's earlier than A's", new Date("2026-12-09T10:00:05.000Z"), new Date("2026-12-09T10:00:01.000Z")],
  ])("A's held answer holds A's number, not B's, with %s", async (_name, atA, atB) => {
    const { artifactId, linkId } = await publish();
    const a = held("agent:test", atA);
    const aAnswer = takeDownArtifact({ artifactId }, a.ctx); // written, answer held back
    // B takes it down while A's answer is on its way. The API would refuse B's now (the page is down), so B's
    // row is written as older data may hold it.
    await a.written;
    const b = { ok: true as const, value: { takedownId: await legacyTakeDown(artifactId, "agent:other", atB) } };
    a.release();
    const mine = await aAnswer;
    if (!mine.ok) throw new Error("take-down failed");

    expect(mine.value.takedownId).not.toBe(b.value.takedownId);
    // Each number is the row its own request created.
    const byId = Object.fromEntries((await rows(artifactId)).map((r) => [r.id, r.created_by]));
    expect(byId[mine.value.takedownId]).toBe("agent:test");
    expect(byId[b.value.takedownId]).toBe("agent:other");
    expect(b.value.takedownId).toBeGreaterThan(mine.value.takedownId);

    // A undoes with its receipt: conflict, and the link is still a 404.
    const undone = await putBackArtifact({ artifactId, takedownId: mine.value.takedownId }, plain("agent:test", atA));
    expect(undone).toMatchObject({ ok: false, error: { code: "conflict" } });
    expect(await shown(linkId)).toBeNull();
    expect(await viewAnswer(linkId)).toEqual(await unknownAnswer());
    expect(await putBackArtifact({ artifactId, takedownId: b.value.takedownId }, plain("agent:other", atB))).toMatchObject({
      ok: true,
    });
    expect(await shown(linkId)).toBe(page("one"));
  });

  it("holds when the earlier request's write comes second as well", async () => {
    // The mirror order: B writes first and A second, but B's answer is the one held back.
    const { artifactId, linkId } = await publish();
    const at = new Date("2026-12-09T10:00:00.000Z");
    const b = held("agent:other", at);
    const bAnswer = takeDownArtifact({ artifactId }, b.ctx);
    await b.written;
    const a = { ok: true as const, value: { takedownId: await legacyTakeDown(artifactId, "agent:test", at) } };
    b.release();
    const theirs = await bAnswer;
    if (!theirs.ok) throw new Error("take-down failed");
    expect(theirs.value.takedownId).toBeLessThan(a.value.takedownId);
    expect(await putBackArtifact({ artifactId, takedownId: theirs.value.takedownId }, plain("agent:other", at))).toMatchObject({
      ok: false,
      error: { code: "conflict" },
    });
    expect(await shown(linkId)).toBeNull();
  });

  it("is not changed by an update that lands between the write and its answer", async () => {
    const { artifactId, linkId } = await publish();
    const at = new Date("2026-12-09T10:00:00.000Z");
    const a = held("agent:test", at);
    const aAnswer = takeDownArtifact({ artifactId }, a.ctx);
    // The take-down is written; an update and a restore arrive before its answer does.
    const updated = await reviseArtifact({ artifactId, baseVersion: 1, html: page("two") }, plain("agent:other", at));
    expect(updated).toMatchObject({ ok: true, value: { live: false } });
    const restored = await reviseArtifact({ artifactId, baseVersion: 2, fromVersion: 1 }, plain("agent:other", at));
    expect(restored).toMatchObject({ ok: true, value: { version: 3, live: false } });
    expect(await shown(linkId)).toBeNull();
    a.release();
    expect((await aAnswer).ok).toBe(true);
    expect(await shown(linkId)).toBeNull();
  });
});

describe("over MCP", () => {
  it("takes down, shows the take-down, and puts back, the same as HTTP", async () => {
    const { artifactId, linkId } = await publish();
    const down = await tool("take_down_artifact", { artifactId });
    expect(down.isError).toBe(false);
    const takedownId = down.structuredContent.takedownId;
    expect(down.structuredContent).toEqual({ artifactId, takedownId });
    expect(await shown(linkId)).toBeNull();
    expect((await tool("get_artifact", { artifactId })).structuredContent.takedown).toEqual({
      id: takedownId,
      createdAt: expect.any(String),
      createdBy: "agent:test",
    });

    expect((await tool("put_back_artifact", { artifactId, takedownId })).isError).toBe(false);
    const second = (await tool("take_down_artifact", { artifactId }, OTHER_KEY)).structuredContent.takedownId;
    expect(second).toBeGreaterThan(takedownId);
    const stale = await tool("put_back_artifact", { artifactId, takedownId });
    expect([stale.isError, stale.structuredContent.error.code]).toEqual([true, "conflict"]);
    expect(await shown(linkId)).toBeNull();
    for (let i = 0; i < 2; i++) {
      const done = await tool("put_back_artifact", { artifactId, takedownId: second }, KEY);
      expect([done.isError, done.structuredContent]).toEqual([false, { artifactId, takedownId: second }]);
    }
    expect(await shown(linkId)).toBe(page("one"));
  });
});

describe("a receipt that can be read two ways never shows a page", () => {
  /** Raw JSON texts for a put-back, built around the two receipts: the stale one and the current. */
  const forms = (stale: number, current: number) => [
    `{"takedownId":${stale},"takedownId":${current}}`, // a repeated field, the current one last
    `{"takedownId":${current},"takedownId":${stale}}`, // and first
    `{"takedown\\u0049d":${stale},"takedownId":${current}}`, // the same name, escaped
    `{"takedownId":${current}.0000000000000001}`, // rounds to the current receipt
    `{"takedownId":${current}.0}`,
    `{"takedownId":${current}e0}`,
    `{"takedownId":${current}E+0}`,
    `{"takedownId":0${current}}`,
    `{"takedownId":+${current}}`,
    `{"takedownId":"${current}"}`,
    `{"takedownId":${current},"x":{"y":1,"y":2}}`, // a repeat anywhere in the document
  ];

  it("is refused over HTTP and MCP, and the page stays down", async () => {
    const { artifactId, linkId } = await publish();
    const stale = await takeDown(artifactId);
    const current = await legacyTakeDown(artifactId, "agent:test");
    for (const raw of forms(stale, current)) {
      const over = await post(artifactId, "put-back", raw);
      expect([raw, over.status]).toEqual([raw, 400]);
      expect(await shown(linkId)).toBeNull();

      const arguments_ = raw.replace(/^\{/, `{"artifactId":"${artifactId}",`);
      const message = `{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"put_back_artifact","arguments":${arguments_}}}`;
      const reply = await call("/mcp", {
        method: "POST",
        headers: headers(KEY, { "Content-Type": "application/json", Accept: "application/json, text/event-stream" }),
        body: message,
      });
      const text = await reply.text();
      // A tool error, or (for text that is not JSON at all) the SDK's own JSON-RPC error.
      expect([raw, /"isError":true|"error":\{/.test(text)]).toEqual([raw, true]);
      expect(await shown(linkId)).toBeNull();
    }
    expect((await rows(artifactId)).map((r) => r.undone_at)).toEqual([null, null]);
    // The same receipt, written plainly once, still works.
    expect((await post(artifactId, "put-back", `{"takedownId":${current}}`)).status).toBe(200);
    expect(await shown(linkId)).toBe(page("one"));
  });

  it("refuses a deeply nested body as invalid, not as a server error, and the page stays down", async () => {
    const { artifactId, linkId } = await publish();
    await takeDown(artifactId);
    for (const raw of ["[".repeat(200_000), `{"takedownId":1,"x":${"[".repeat(5000)}${"]".repeat(5000)}}`, `{"a":`.repeat(3000)]) {
      expect([raw.slice(0, 12), (await post(artifactId, "put-back", raw)).status]).toEqual([raw.slice(0, 12), 400]);
      expect(await shown(linkId)).toBeNull();
    }
  });

  it("answers every call of an MCP batch: put-backs refused, other tools as usual", async () => {
    const { artifactId, linkId } = await publish();
    const stale = await takeDown(artifactId);
    const current = await legacyTakeDown(artifactId, "agent:test");
    const call_ = (id: number, name: string, args: string) =>
      `{"jsonrpc":"2.0","id":${id},"method":"tools/call","params":{"name":"${name}","arguments":${args}}}`;
    const batch = `[${call_(1, "put_back_artifact", `{"artifactId":"${artifactId}","takedownId":${stale},"takedownId":${current}}`)},${call_(
      2,
      "get_artifact",
      `{"artifactId":"${artifactId}"}`,
    )},${call_(3, "put_back_artifact", `{"artifactId":"${artifactId}","takedownId":${stale}}`)}]`;
    const reply = await call("/mcp", {
      method: "POST",
      headers: headers(KEY, { "Content-Type": "application/json", Accept: "application/json, text/event-stream" }),
      body: batch,
    });
    const text = await reply.text();
    const messages = (text.startsWith("[") ? JSON.parse(text) : [...text.matchAll(/^data: (.*)$/gm)].flatMap((m) => JSON.parse(m[1]!))).flat();
        const byId = Object.fromEntries(messages.map((m: any) => [m.id, m.result]));
    expect(Object.keys(byId).sort()).toEqual(["1", "2", "3"]);
    expect(byId[1].isError).toBe(true);
    expect(byId[1].structuredContent.error.code).toBe("invalid_request");
    expect(byId[2].isError).toBe(false);
    // Every put-back of a batch that can be read two ways is refused, the plain one too: an answer, never a gap.
    expect(byId[3].structuredContent.error.code).toBe("invalid_request");
    expect(await shown(linkId)).toBeNull();
  });

  it("is still answered 401 without a key", async () => {
    const { artifactId } = await publish();
    const n = await takeDown(artifactId);
    expect((await post(artifactId, "put-back", `{"takedownId":${n},"takedownId":${n}}`, null)).status).toBe(401);
  });
});

describe("who may, and what is refused (both adapters answer the same)", () => {
  /** Runs one request over HTTP and over MCP and returns both answers as `[status or isError, body]`. */
  async function both(action: "take-down" | "put-back", input: Record<string, unknown>, key: string | null) {
    const { artifactId, ...rest } = input;
    const over = await http(String(artifactId), action, rest, key);
    const name = action === "take-down" ? "take_down_artifact" : "put_back_artifact";
    const mcp = await tool(name, input, key);
    return { http: over, mcp };
  }
  const codeOf = (body: any) => body.error?.code;

  it("answers no key, a wrong key, and a malformed or unknown id the same way, and changes nothing", async () => {
    const { artifactId, linkId } = await publish();
    const before = (await env.DB.prepare("SELECT COUNT(*) AS n FROM takedowns").first<number>("n"))!;
    const unknown = "01890000-0000-7000-8000-00000000abcd";
    for (const action of ["take-down", "put-back"] as const) {
      for (const key of [null, "wrong-key"]) {
        const r = await both(action, { artifactId, takedownId: 1 }, key);
        expect([r.http[0], codeOf(r.http[1])]).toEqual([401, "unauthorized"]);
        expect([r.mcp.isError, codeOf(r.mcp.structuredContent)]).toEqual([true, "unauthorized"]);
      }
      const answers = [];
      for (const id of [unknown, "not-an-id", "a b", artifactId.toUpperCase(), `${artifactId}0`]) {
        const r = await both(action, { artifactId: id, takedownId: 1 }, KEY);
        expect([r.http[0], r.http[1]]).toEqual([404, { error: { code: "not_found", message: "no such artifact" } }]);
        answers.push(r.mcp.structuredContent);
      }
      expect(new Set(answers.map((a) => JSON.stringify(a))).size).toBe(1);
    }
    expect(await shown(linkId)).toBe(page("one"));
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM takedowns").first<number>("n")).toBe(before);
  });

  it("refuses a take-down number that is not a whole number, 1 or more", async () => {
    const { artifactId } = await publish();
    const takedownId = await takeDown(artifactId);
    for (const bad of [0, -1, 1.5, "1", null, true, [1], { n: 1 }, undefined, 2 ** 60]) {
      const r = await both("put-back", { artifactId, takedownId: bad }, KEY);
      expect([r.http[0], codeOf(r.http[1])]).toEqual([400, "invalid_request"]);
      expect([r.mcp.isError, r.mcp.structuredContent]).toEqual([true, r.http[1]]);
    }
    for (const raw of ["not json", "[]", "null", `{"takedownId":1,"takedownId":${takedownId}`]) {
      expect((await post(artifactId, "put-back", raw)).status).toBe(400);
    }
  });

  it("does not take a page down, or put it back, across the e2e boundary", async () => {
    const mine = await publish(KEY);
    const smoke = await publish(E2E_KEY);
    const mineDown = await takeDown(mine.artifactId);
    const smokeDown = await takeDown(smoke.artifactId, E2E_KEY);
    expect(await shown(mine.linkId)).toBeNull();
    expect(await shown(smoke.linkId)).toBeNull();
    const rowsBefore = [(await rows(mine.artifactId)).length, (await rows(smoke.artifactId)).length];

    for (const [artifactId, number, key] of [
      [mine.artifactId, mineDown, E2E_KEY],
      [smoke.artifactId, smokeDown, KEY],
      [smoke.artifactId, smokeDown, OTHER_KEY],
    ] as const) {
      for (const action of ["take-down", "put-back"] as const) {
        const r = await both(action, { artifactId, takedownId: number }, key);
        expect([r.http[0], r.http[1]]).toEqual([404, { error: { code: "not_found", message: "no such artifact" } }]);
        expect([r.mcp.isError, codeOf(r.mcp.structuredContent)]).toEqual([true, "not_found"]);
      }
    }
    // Nothing changed on either side, and the pages stay down.
    expect([(await rows(mine.artifactId)).length, (await rows(smoke.artifactId)).length]).toEqual(rowsBefore);
    expect(await shown(mine.linkId)).toBeNull();
    expect(await shown(smoke.linkId)).toBeNull();
    // Each side still manages its own.
    expect((await putBack(smoke.artifactId, smokeDown, E2E_KEY))[0]).toBe(200);
    expect((await putBack(mine.artifactId, mineDown, OTHER_KEY))[0]).toBe(200);
    expect(await shown(smoke.linkId)).toBe(page("one"));
    expect(await shown(mine.linkId)).toBe(page("one"));
  });

  it("hides every link of the page, and never touches another page", async () => {
    const one = await publish();
    const two = await publish();
    await env.DB.prepare("INSERT INTO links (link_hash, artifact_id, created_at) VALUES (?, ?, ?)")
      .bind("f".repeat(64), one.artifactId, "2026-01-01T00:00:00.000Z")
      .run();
    const down = await takeDown(one.artifactId);
    const revoked = await env.DB.prepare("SELECT artifact_id, revoked_at FROM links WHERE artifact_id IN (?, ?)")
      .bind(one.artifactId, two.artifactId)
      .all<any>();
    expect(revoked.results.filter((l) => l.artifact_id === one.artifactId).every((l) => l.revoked_at)).toBe(true);
    expect(revoked.results.filter((l) => l.artifact_id === two.artifactId).every((l) => l.revoked_at === null)).toBe(true);
    expect(await shown(two.linkId)).toBe(page("one"));
    // A number of another page's take-down undoes nothing here.
    const other = await takeDown(two.artifactId);
    expect((await putBack(one.artifactId, other))[0]).toBe(409);
    expect((await putBack(one.artifactId, down))[0]).toBe(200);
    expect(await shown(two.linkId)).toBeNull();
  });
});
