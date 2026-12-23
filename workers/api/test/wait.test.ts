// wait_for_state (R-0008 Task W2): an MCP tool that answers with a task when nothing has changed.
// Requests are MCP revision 2026-07-28.
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { call, E2E_KEY, env, headers, httpPublish, KEY, META, migrate, OTHER_KEY, tool } from "./helpers";

beforeAll(migrate);
afterEach(() => vi.restoreAllMocks());

const TASKS = { extensions: { "io.modelcontextprotocol/tasks": {} } };

/** A request of the 2026-07-28 revision, as Claude Code sends it. */
async function modern(method: string, params: Record<string, unknown>, key: string | null, tasks: boolean) {
  const response = await call("/mcp", {
    method: "POST",
    headers: headers(key, {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      "MCP-Protocol-Version": "2026-07-28",
      "Mcp-Method": method,
      ...(typeof (params.name ?? params.taskId) === "string" ? { "Mcp-Name": String(params.name ?? params.taskId) } : {}),
    }),
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method,
      params: {
        ...params,
        _meta: {
          "io.modelcontextprotocol/protocolVersion": "2026-07-28",
          "io.modelcontextprotocol/clientInfo": { name: "test", version: "1" },
          "io.modelcontextprotocol/clientCapabilities": tasks ? TASKS : {},
        },
      },
    }),
  });
  const text = await response.text();
  expect(response.status, text).toBe(200);
  return JSON.parse(text.startsWith("{") ? text : /^data: ([^\r\n]*)/m.exec(text)![1]!);
}
const wait = (args: unknown, key: string | null = KEY, tasks = true) =>
  modern("tools/call", { name: "wait_for_state", arguments: args }, key, tasks);
const get = (taskId: string, key: string | null = KEY) => modern("tasks/get", { taskId }, key, true);

async function publish(key = KEY) {
  const response = await httpPublish({ title: "t", html: `<!doctype html>${META}<p>x</p>` }, key);
  expect(response.status).toBe(201);
  return (await response.json<{ artifactId: string }>()).artifactId;
}
const set = (artifactId: string, key: string, value: unknown, baseSeq: number) =>
  tool("set_state", { artifactId, key, value, baseSeq });

describe("wait_for_state", () => {
  it("names the tasks extension in server/discover, so a client knows to offer tasks", async () => {
    const found = (await modern("server/discover", {}, null, true)).result;
    expect(found.capabilities.extensions).toMatchObject(TASKS.extensions);
  });

  it("answers a caller that offers tasks with a task, and tasks/get with the change once there is one", async () => {
    const id = await publish();
    await set(id, "a", 1, 0);
    const started = (await wait({ artifactId: id, afterSeq: 1 })).result;
    expect(started).toMatchObject({ resultType: "task", status: "working", pollIntervalMs: 30000 });
    expect(started.taskId).toMatch(/^w1\./);
    expect(started.taskId.length).toBeLessThan(128);

    const again = (await get(started.taskId)).result;
    expect(again).toMatchObject({ taskId: started.taskId, status: "working", pollIntervalMs: 30000 });
    expect(again.result).toBeUndefined();

    await set(id, "a", 2, 1);
    const done = (await get(started.taskId)).result;
    const read = await tool("read_state", { artifactId: id, afterSeq: 1 });
    expect(done.status).toBe("completed");
    expect(done.result).toEqual(read);
    expect(read.structuredContent.changes).toHaveLength(1);
  });

  it("answers at once, as read_state does, when something has changed already", async () => {
    const id = await publish();
    await set(id, "a", 1, 0);
    const message = await wait({ artifactId: id, afterSeq: 0 });
    expect(message.result).toMatchObject(await tool("read_state", { artifactId: id, afterSeq: 0 }));
    expect(message.result.resultType).toBe("complete");
    expect(message.result.structuredContent.changes).toHaveLength(1);
  });

  it("answers a caller that does not offer tasks at once, with no changes, equal to read_state", async () => {
    const id = await publish();
    await set(id, "a", 1, 0);
    const message = await wait({ artifactId: id, afterSeq: 1 }, KEY, false);
    const read = await tool("read_state", { artifactId: id, afterSeq: 1 });
    // The read, plus the one field `waiting` (the only change to this test since T-0049).
    const { waiting, ...rest } = message.result.structuredContent;
    expect(rest).toEqual(read.structuredContent);
    expect(waiting).toBeTypeOf("string");
    expect(message.result.resultType).toBe("complete");
    expect(read.structuredContent.changes).toEqual([]);
    expect(message.result.structuredContent.waiting).toBe(
      "your client did not offer MCP tasks (protocol 2026-07-28; extensions it offered: none), so this is a plain read; call again later",
    );
    expect(JSON.parse(message.result.content[0].text).waiting).toBe(message.result.structuredContent.waiting);
  });

  it("names the extensions a client offered when none of them is tasks, and says nothing more", async () => {
    const id = await publish();
    const response = await call("/mcp", {
      method: "POST",
      headers: headers(KEY, {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
        "MCP-Protocol-Version": "2026-07-28",
        "Mcp-Method": "tools/call",
        "Mcp-Name": "wait_for_state",
      }),
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: {
          name: "wait_for_state",
          arguments: { artifactId: id, afterSeq: 0 },
          _meta: {
            "io.modelcontextprotocol/protocolVersion": "2026-07-28",
            "io.modelcontextprotocol/clientInfo": { name: "test", version: "1" },
            "io.modelcontextprotocol/clientCapabilities": { extensions: { "com.example/other": {} } },
          },
        },
      }),
    });
    const text = await response.text();
    const message = JSON.parse(text.startsWith("{") ? text : /^data: ([^\r\n]*)/m.exec(text)![1]!);
    expect(message.result.structuredContent.waiting).toContain("extensions it offered: com.example/other");
  });

  it("reads 2025-era callers the same way: an ordinary answer", async () => {
    const id = await publish();
    const result = await tool("wait_for_state", { artifactId: id, afterSeq: 0 });
    const { waiting, ...rest } = result.structuredContent;
    expect(rest).toEqual((await tool("read_state", { artifactId: id, afterSeq: 0 })).structuredContent);
    expect(waiting).toBeTypeOf("string");
  });

  it("a 2025-era caller with nothing new gets the read and the note, with the revision it sent", async () => {
    const id = await publish();
    await set(id, "a", 1, 0);
    const result = await tool("wait_for_state", { artifactId: id, afterSeq: 1 });
    expect(result.isError).toBe(false);
    expect(result.structuredContent.waiting).toMatch(/^your client did not offer MCP tasks \(protocol .+; extensions it offered: none\), so this is a plain read; call again later$/);
  });

  it("completes with no changes after seven days", async () => {
    const id = await publish();
    const started = Math.floor(Date.now() / 1000) - 7 * 86400;
    const done = (await get(`w1.${id}.0.${started}`)).result;
    expect(done.status).toBe("completed");
    expect(done.result).toEqual(await tool("read_state", { artifactId: id, afterSeq: 0 }));
    const fresh = (await get(`w1.${id}.0.${started + 5}`)).result;
    expect(fresh.status).toBe("working");
  });

  it("answers a task id that is not one of ours with an error, not a page", async () => {
    const done = (await get("made-up")).result;
    expect(done.status).toBe("completed");
    expect(done.result.isError).toBe(true);
  });

  it("asks for an afterSeq rather than wait for ever", async () => {
    const id = await publish();
    const result = (await wait({ artifactId: id })).result;
    expect(result.isError).toBe(true);
    expect(result.structuredContent.error.code).toBe("invalid_request");
  });
});

describe("who may wait", () => {
  const refusal = async (id: string, key: string | null) => {
    const read = await tool("read_state", { artifactId: id, afterSeq: 0 }, key);
    expect(read.isError).toBe(true);
    const first = (await wait({ artifactId: id, afterSeq: 0 }, key)).result;
    expect(first).toMatchObject(read);
    const checked = (await get(`w1.${id}.0.${Math.floor(Date.now() / 1000)}`, key)).result;
    expect(checked.status).toBe("completed");
    expect(checked.result).toEqual(read);
    return read.structuredContent;
  };

  it.each([
    ["no key", null],
    ["a wrong key", "not-a-key"],
    ["the e2e key on another key's page", E2E_KEY],
  ])("refuses %s exactly as read_state does, on the first call and on tasks/get", async (_name, key) => {
    const id = await publish(OTHER_KEY);
    await refusal(id, key);
  });

  it("does not let a made-up task id read a page the caller's key may not", async () => {
    const id = await publish(OTHER_KEY);
    await set(id, "a", 1, 0).catch(() => undefined);
    const made = (await get(`w1.${id}.0.1`, E2E_KEY)).result;
    expect(JSON.stringify(made)).not.toContain('"slots":[{');
    expect(made.result.isError).toBe(true);
  });

  it("answers a request from a web page (Origin) as keyless", async () => {
    const id = await publish();
    const response = await call("/mcp", {
      method: "POST",
      headers: headers(KEY, {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
        Origin: ORIGIN_X,
      }),
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "wait_for_state", arguments: { artifactId: id, afterSeq: 0 } } }),
    });
    expect(await response.text()).toContain("unauthorized");
  });
});
const ORIGIN_X = "https://example.com";

describe("what one check costs", () => {
  it("reads the same number of rows on every check", async () => {
    const id = await publish();
    await set(id, "a", 1, 0);
    // Counts the rows D1 says it read: `first()` is run as `all()` so that its meta can be seen.
    let rowsRead = 0;
    const prepare = env.DB.prepare.bind(env.DB);
    const batch = env.DB.batch.bind(env.DB);
    vi.spyOn(env.DB, "prepare").mockImplementation((query: string) => {
      const statement = prepare(query);
      // T-0239: each check of a waiting agent is its own request. A `wait_for_state` call, as made here, costs 7 rows, one of them
      // the day count of the caller's requests; that write is left out, so that what is measured is what the check itself reads.
      // A later check by `tasks/get` is not counted (T-0245) and writes none.
      if (query.includes("abuse_counts")) return statement;
      const wrap = (s: D1PreparedStatement): D1PreparedStatement =>
        new Proxy(s, {
          get(target, name) {
            if (name === "bind") return (...values: unknown[]) => wrap(target.bind(...values));
            if (name === "first") return async () => {
              const r = await target.all();
              rowsRead += r.meta.rows_read;
              return r.results[0] ?? null;
            };
            const value = Reflect.get(target, name);
            return typeof value === "function" ? value.bind(target) : value;
          },
        });
      return wrap(statement);
    });
    vi.spyOn(env.DB, "batch").mockImplementation(async (statements: D1PreparedStatement[]) => {
      const results = await batch(statements);
      for (const r of results) rowsRead += r.meta.rows_read;
      return results;
    });
    // A page with one slot and nothing new: 6 rows (T-0166: one more, the owner's account row, which says whether the page is suspended).
    const first = (await wait({ artifactId: id, afterSeq: 1 })).result;
    expect(first.status).toBe("working");
    const firstRows = rowsRead;
    rowsRead = 0;
    await wait({ artifactId: id, afterSeq: 1 });
    expect({ firstRows, rows: rowsRead }).toEqual({ firstRows: 6, rows: 6 });
  });
});
