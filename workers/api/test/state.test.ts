// Slots of state on a page, for agents (R-0007 §4 and Task S1). The flag is on for every
// caller except where a test says otherwise.
import { MAX_STATE_VALUE_BYTES, setState, type ReviseContext } from "@spectral/core";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { resetFlags } from "../src/flags";
import { artifactStore } from "../src/store";
import { call, E2E_KEY, env, headers, httpPublish, KEY, META, migrate, OTHER_KEY, tool } from "./helpers";

let flag: () => boolean | Promise<Response>;
beforeAll(migrate);
beforeEach(() => {
  resetFlags();
  flag = () => true;
  vi.spyOn(globalThis, "fetch").mockImplementation(async () => {
    const on = await flag();
    if (on instanceof Response) return on;
    return Response.json({ flags: { "spectral-state": { enabled: on } }, errorsWhileComputingFlags: false });
  });
});
afterEach(() => vi.restoreAllMocks());

async function publish(key = KEY) {
  const response = await httpPublish({ title: "t", html: `<!doctype html>${META}<p>x</p>` }, key);
  expect(response.status).toBe(201);
  return (await response.json<{ artifactId: string }>()).artifactId;
}

const http = async (artifactId: string, route: "state" | "state/read", body: unknown, key: string | null = KEY) => {
  const response = await call(`/v1/artifacts/${artifactId}/${route}`, {
    method: "POST",
    headers: headers(key, { "Content-Type": "application/json" }),
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
  return [response.status, await response.json<any>()] as const;
};
const mcp = async (name: "set_state" | "read_state", args: unknown, key: string | null = KEY) => {
  const result = await tool(name, args, key);
  return [result.isError, result.structuredContent] as const;
};

const set = (artifactId: string, key: unknown, value: unknown, baseSeq: unknown) => ({ artifactId, key, value, baseSeq });

/** One change over HTTP and the same change over MCP. The second is a repeat of the first when it worked. */
async function both(artifactId: string, key: unknown, value: unknown, baseSeq: unknown, as: string | null = KEY) {
  const [status, body] = await http(artifactId, "state", { key, value, baseSeq }, as);
  const [isError, structured] = await mcp("set_state", set(artifactId, key, value, baseSeq), as);
  expect(structured).toEqual(body);
  expect(isError).toBe(status !== 200);
  return [status, body] as const;
}

const rows = async (artifactId: string) => ({
  slots: (await env.DB.prepare("SELECT * FROM state_slots WHERE artifact_id = ? ORDER BY key").bind(artifactId).all()).results,
  changes: (await env.DB.prepare("SELECT * FROM state_changes WHERE artifact_id = ? ORDER BY seq").bind(artifactId).all()).results,
});

describe("an agent's slots", () => {
  it("creates, reads back, changes and removes a slot, with the same answers over HTTP and MCP", async () => {
    const id = await publish();
    expect(await http(id, "state/read", {})).toEqual([200, { artifactId: id, seq: 0, slots: [], changes: [] }]);

    expect(await both(id, "wish.1", { text: "é 🪐", taken: false }, 0)).toEqual([200, { artifactId: id, key: "wish.1", seq: 1 }]);
    const read = await http(id, "state/read", {});
    expect(await mcp("read_state", { artifactId: id })).toEqual([false, read[1]]);
    expect(read[1]).toEqual({
      artifactId: id,
      seq: 1,
      slots: [{ key: "wish.1", value: { text: "é 🪐", taken: false }, seq: 1, at: expect.any(String), by: "agent:test" }],
      changes: [],
    });

    // Changed by another key, over the other adapter, from the seq just read.
    expect(await mcp("set_state", set(id, "wish.1", { text: "é 🪐", taken: true }, 1), OTHER_KEY)).toEqual([
      false,
      { artifactId: id, key: "wish.1", seq: 2 },
    ]);
    expect(await both(id, "other_slot", [1, "a", null], 0)).toEqual([200, { artifactId: id, key: "other_slot", seq: 3 }]);

    expect(await both(id, "wish.1", null, 2)).toEqual([200, { artifactId: id, key: "wish.1", seq: 4 }]);
    const after = (await http(id, "state/read", { afterSeq: 1 }))[1];
    expect(await mcp("read_state", { artifactId: id, afterSeq: 1 })).toEqual([false, after]);
    expect(after.seq).toBe(4);
    expect(after.slots).toEqual([{ key: "other_slot", value: [1, "a", null], seq: 3, at: expect.any(String), by: "agent:test" }]);
    expect(after.changes).toEqual([
      { seq: 2, key: "wish.1", value: { text: "é 🪐", taken: true }, at: expect.any(String), by: "agent:other" },
      { seq: 3, key: "other_slot", value: [1, "a", null], at: expect.any(String), by: "agent:test" },
      { seq: 4, key: "wish.1", value: null, at: expect.any(String), by: "agent:test" },
    ]);
  });

  it("stores every kind of JSON value as it was sent", async () => {
    const id = await publish();
    const values = [0, -1.5, "", "x", true, false, [], {}, { a: { b: [1, { c: null }] } }, "\u2028 \\ \" \u0000"];
    for (const [i, value] of values.entries()) {
      expect((await both(id, `k${i}`, value, 0))[0]).toBe(200);
    }
    const { slots } = (await http(id, "state/read", {}))[1];
    expect(slots.map((s: any) => s.value)).toEqual(values);
  });

  it("refuses a change from an old baseSeq, and changes nothing", async () => {
    const id = await publish();
    await both(id, "a", 1, 0);
    await both(id, "a", 2, 1);
    const before = await rows(id);

    for (const base of [0, 1, 3, 99]) {
      const [status, body] = await both(id, "a", 3, base);
      expect([status, body.error.code]).toEqual([409, "conflict"]);
      expect(body.error.message).toContain("seq 2");
    }
    // Removing from an old number is refused too; creating a slot that is gone needs 0.
    expect((await both(id, "a", null, 1))[1].error.code).toBe("conflict");
    expect(await rows(id)).toEqual(before);
    await both(id, "a", null, 2);
    const [status, body] = await both(id, "a", 5, 2);
    expect([status, body.error.code, body.error.message]).toEqual([409, "conflict", expect.stringContaining("baseSeq 0")]);
  });

  it("answers the same change sent again with success, and records it once", async () => {
    const id = await publish();
    const expected = { artifactId: id, key: "a", seq: 1 };
    // Over HTTP twice, then over MCP, each from the seq the first one read (0).
    expect(await http(id, "state", { key: "a", value: { n: 1 }, baseSeq: 0 })).toEqual([200, expected]);
    expect(await http(id, "state", { key: "a", value: { n: 1 }, baseSeq: 0 })).toEqual([200, expected]);
    expect(await mcp("set_state", set(id, "a", { n: 1 }, 0))).toEqual([false, expected]);
    expect((await rows(id)).changes).toHaveLength(1);

    // A repeat of a change that was followed by others still finds the slot as it asked.
    await http(id, "state", { key: "a", value: { n: 2 }, baseSeq: 1 });
    expect((await http(id, "state", { key: "a", value: { n: 2 }, baseSeq: 1 }))[1].seq).toBe(2);
    expect((await rows(id)).changes).toHaveLength(2);

    // A removal sent again succeeds, and records nothing.
    expect((await both(id, "a", null, 2))[0]).toBe(200);
    expect((await both(id, "a", null, 2))[0]).toBe(200);
    expect((await rows(id)).changes.map((c: any) => [c.seq, c.value])).toEqual([[1, '{"n":1}'], [2, '{"n":2}'], [3, null]]);
  });

  it("refuses a value that is too large, a 101st slot and a bad name, the same way over both adapters", async () => {
    const id = await publish();
    // 2,048 bytes written out is the most: the quotes count.
    const largest = "a".repeat(MAX_STATE_VALUE_BYTES - 2);
    expect((await both(id, "big", largest, 0))[0]).toBe(200);
    const [status, body] = await both(id, "toobig", `${largest}a`, 0);
    expect([status, body.error.code]).toEqual([413, "too_large"]);
    // Bytes, not characters.
    expect((await both(id, "toobig", "é".repeat(MAX_STATE_VALUE_BYTES / 2), 0))[1].error.code).toBe("too_large");

    for (let i = 1; i < 100; i++) await http(id, "state", { key: `s${i}`, value: i, baseSeq: 0 });
    const full = await both(id, "s100", 100, 0);
    expect([full[0], full[1].error.code, full[1].error.message]).toEqual([413, "too_large", "a page holds at most 100 slots"]);
    // An existing slot still changes, and a removal makes room.
    expect((await both(id, "s1", "again", 2))[0]).toBe(200);
    expect((await both(id, "s2", null, 3))[0]).toBe(200);
    expect((await both(id, "s100", 100, 0))[0]).toBe(200);
    expect((await both(id, "s3", null, 4))[0]).toBe(200);
    expect((await both(id, "s4", null, 5))[0]).toBe(200);

    for (const key of ["", "A", "a b", "a/b", "é", "a".repeat(65), 7, null, undefined]) {
      const [s, b] = await both(id, key, 1, 0);
      expect([s, b.error.code]).toEqual([400, "invalid_request"]);
    }
    expect((await both(id, "a".repeat(64), 1, 0))[0]).toBe(200);
    for (const base of [-1, 1.5, "0", null, undefined, 2 ** 53]) {
      expect((await both(id, "fresh", 1, base))[1].error.code).toBe("invalid_request");
    }
    // `value` must be given: null removes, and leaving it out is not the same.
    expect((await http(id, "state", { key: "fresh", baseSeq: 0 }))[1].error.code).toBe("invalid_request");
    expect((await mcp("set_state", { artifactId: id, key: "fresh", baseSeq: 0 }))[1].error.code).toBe("invalid_request");
    expect((await http(id, "state", "not json"))[1].error.code).toBe("invalid_request");
    expect((await http(id, "state/read", { afterSeq: -1 }))[1].error.code).toBe("invalid_request");
    expect((await mcp("read_state", { artifactId: id, afterSeq: "1" }))[1].error.code).toBe("invalid_request");
    expect((await http(id, "state", { key: "fresh", value: 1, baseSeq: 0 }))[0]).toBe(200);
    // big, s1 to s100 less s2, s3 and s4, the 64-character name and fresh.
    expect((await rows(id)).slots).toHaveLength(100);
  });

  it("keeps the last 1,000 changes, and numbers on", async () => {
    const id = await publish();
    const ctx: ReviseContext = { principal: { label: "agent:test" }, store: artifactStore(env), now: new Date() };
    for (let seq = 0; seq < 1005; seq++) {
      const result = await setState({ artifactId: id, key: "a", value: seq, baseSeq: seq }, ctx);
      expect(result).toEqual({ ok: true, value: { artifactId: id, key: "a", seq: seq + 1 } });
    }
    const { changes, slots } = await rows(id);
    expect(changes).toHaveLength(1000);
    expect([changes[0]!.seq, changes.at(-1)!.seq]).toEqual([6, 1005]);
    expect(slots).toHaveLength(1);
    const read = (await http(id, "state/read", { afterSeq: 1000 }))[1];
    expect([read.seq, read.changes.map((c: any) => c.seq)]).toEqual([1005, [1001, 1002, 1003, 1004, 1005]]);
  });
});

describe("who reaches a page's state", () => {
  it("lets any key but e2e reach the pages of keys but e2e, and e2e only its own", async () => {
    const mine = await publish();
    const theirs = await publish(E2E_KEY);
    await both(mine, "a", 1, 0);
    await both(theirs, "a", 1, 0, E2E_KEY);

    // Any other key, as revising allows.
    expect((await both(mine, "a", 2, 1, OTHER_KEY))[0]).toBe(200);
    expect((await http(mine, "state/read", {}, OTHER_KEY))[1].slots[0].value).toBe(2);

    const none = { error: { code: "not_found", message: "no such artifact" } };
    expect(await http("0198f0f0-0000-7000-8000-000000000000", "state/read", {})).toEqual([404, none]);
    for (const [id, key] of [[mine, E2E_KEY], [theirs, KEY], [theirs, OTHER_KEY]] as const) {
      const before = await rows(id);
      expect(await http(id, "state", { key: "a", value: 9, baseSeq: 1 }, key)).toEqual([404, none]);
      // Not even a new slot, so that nothing tells whether the page exists.
      expect(await http(id, "state", { key: "new", value: 1, baseSeq: 0 }, key)).toEqual([404, none]);
      expect(await http(id, "state/read", {}, key)).toEqual([404, none]);
      expect(await mcp("set_state", set(id, "a", 9, 1), key)).toEqual([true, none]);
      expect(await mcp("read_state", { artifactId: id }, key)).toEqual([true, none]);
      expect(await rows(id)).toEqual(before);
    }
  });

  it("refuses a call without a valid key, and a bad page id, and asks PostHog about neither", async () => {
    const id = await publish();
    const asked = vi.mocked(globalThis.fetch).mock.calls.length;
    for (const key of [null, "not-a-key"]) {
      expect((await http(id, "state", { key: "a", value: 1, baseSeq: 0 }, key))[0]).toBe(401);
      expect((await http(id, "state/read", {}, key))[0]).toBe(401);
      expect((await mcp("set_state", set(id, "a", 1, 0), key))[1].error.code).toBe("unauthorized");
      expect((await mcp("read_state", { artifactId: id }, key))[1].error.code).toBe("unauthorized");
    }
    expect(vi.mocked(globalThis.fetch).mock.calls).toHaveLength(asked);
    for (const bad of ["x", "..", "0198F0F0-0000-7000-8000-000000000000"]) {
      expect((await http(bad, "state/read", {}))[0]).toBe(404);
    }
    expect((await rows(id)).changes).toEqual([]);
  });

  it("is not reached from a web page, even one the network gave a key", async () => {
    const id = await publish();
    const response = await call(`/v1/artifacts/${id}/state`, {
      method: "POST",
      headers: headers(KEY, { "Content-Type": "application/json", Origin: "https://speck.page" }),
      body: JSON.stringify({ key: "a", value: 1, baseSeq: 0 }),
    });
    expect(response.status).toBe(401);
    expect((await rows(id)).slots).toEqual([]);
  });
});

describe("page state is behind spectral-state", () => {
  const OFF = { error: { code: "not_found", message: "page state is switched off right now" } };

  it.each([
    ["off", () => false],
    ["not asked for at all", () => Promise.resolve(Response.json({ flags: {}, errorsWhileComputingFlags: false }))],
    ["a PostHog failure", () => Promise.resolve(new Response("down", { status: 500 }))],
  ])("writes nothing when it is %s, and still reads", async (_name, failure) => {
    const id = await publish();
    await both(id, "a", 1, 0);
    const before = await rows(id);
    flag = failure as () => boolean;
    resetFlags();

    expect(await http(id, "state", { key: "a", value: 2, baseSeq: 1 })).toEqual([404, OFF]);
    expect(await http(id, "state", { key: "b", value: 2, baseSeq: 0 })).toEqual([404, OFF]);
    expect(await http(id, "state", { key: "a", value: null, baseSeq: 1 })).toEqual([404, OFF]);
    expect(await mcp("set_state", set(id, "b", 2, 0))).toEqual([true, OFF]);
    expect(await rows(id)).toEqual(before);
    expect((await http(id, "state/read", {}))[1].slots).toHaveLength(1);
    expect((await mcp("read_state", { artifactId: id }))[0]).toBe(false);
  });

  it("is asked for the caller's label, after the key", async () => {
    const asked: unknown[] = [];
    vi.mocked(globalThis.fetch).mockImplementation(async (_url, init) => {
      const { distinct_id, flag_keys_to_evaluate } = JSON.parse((init as RequestInit).body as string);
      asked.push([distinct_id, flag_keys_to_evaluate]);
      return Response.json({ flags: { "spectral-state": { enabled: distinct_id === "e2e" } }, errorsWhileComputingFlags: false });
    });
    const mine = await publish();
    const e2e = await publish(E2E_KEY);
    expect((await http(mine, "state", { key: "a", value: 1, baseSeq: 0 }))[0]).toBe(404);
    expect((await http(e2e, "state", { key: "a", value: 1, baseSeq: 0 }, E2E_KEY))[0]).toBe(200);
    expect(asked).toEqual([["agent:test", ["spectral-state"]], ["e2e", ["spectral-state"]]]);
  });
});

describe("deleting a page deletes its state", () => {
  it("removes slots and changes with the artifact row, and no other page's", async () => {
    const id = await publish();
    const other = await publish();
    await both(id, "a", 1, 0);
    await both(id, "b", 2, 0);
    await both(other, "a", 1, 0);
    await env.DB.batch([
      env.DB.prepare("DELETE FROM links WHERE artifact_id = ?").bind(id),
      env.DB.prepare("DELETE FROM versions WHERE artifact_id = ?").bind(id),
      env.DB.prepare("DELETE FROM artifacts WHERE id = ?").bind(id),
    ]);
    expect(await rows(id)).toEqual({ slots: [], changes: [] });
    expect((await rows(other)).slots).toHaveLength(1);
    expect((await http(id, "state", { key: "a", value: 1, baseSeq: 0 }))[0]).toBe(404);
  });
});
