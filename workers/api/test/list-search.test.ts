// Searching your pages by title (T-0106): a filter on the same list, never a wider one.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { resetFlags } from "../src/flags";
import { call, headers, httpPublish, KEY, META, migrate, tool } from "./helpers";

const FOUNDER = "founder-test-key";
beforeAll(migrate);
beforeEach(() => {
  resetFlags();
  vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
    const body = JSON.parse(init!.body as string);
    return Response.json({
      flags: Object.fromEntries(body.flag_keys_to_evaluate.map((k: string) => [k, { enabled: true }])),
      errorsWhileComputingFlags: false,
    });
  });
});
afterEach(() => vi.restoreAllMocks());

async function publish(title: string, key = KEY): Promise<string> {
  const response = await httpPublish({ title, html: `<!doctype html>${META}<p>x</p>` }, key);
  expect(response.status).toBe(201);
  return (await response.json<{ artifactId: string }>()).artifactId;
}
const search = async (query: string, key = KEY, extra = "") => {
  const response = await call(`/v1/artifacts?query=${encodeURIComponent(query)}${extra}`, { headers: headers(key) });
  expect(response.status).toBe(200);
  return response.json<{ artifacts: Array<{ artifactId: string; title: string }>; next: string | null }>();
};
const ids = async (query: string, key = KEY) => (await search(query, key)).artifacts.map((a) => a.artifactId);

describe("list_artifacts with query", () => {
  it("finds a page by part of its title in any letter case, and an empty list for one that is not there", async () => {
    const id = await publish("Quarterly Budget Review");
    expect(await ids("budget")).toEqual([id]);
    expect(await ids("QUARTERLY bUdGeT")).toEqual([id]);
    expect(await ids("  review ")).toEqual([id]);
    expect(await search("no-such-title-zq9")).toEqual({ artifacts: [], next: null });
  });

  it("needs every word, in any order", async () => {
    const both = await publish("alpha omega notes");
    await publish("alpha only notes");
    expect(await ids("omega alpha")).toEqual([both]);
    expect(await ids("alpha  \t omega")).toEqual([both]);
    expect(await ids("alpha zeta")).toEqual([]);
  });

  it("matches % _ and the escape character as themselves", async () => {
    const percent = await publish("sale 50% off");
    const underscore = await publish("snake_case name");
    const slash = await publish("back\\slash");
    await publish("sale 500 off");
    await publish("snakeXcase name");
    await publish("backXslash");
    expect(await ids("50%")).toEqual([percent]);
    expect(await ids("%")).toEqual([percent]);
    expect(await ids("snake_case")).toEqual([underscore]);
    expect(await ids("_")).toEqual([underscore]);
    expect(await ids("back\\slash")).toEqual([slash]);
    expect(await ids("'; DROP TABLE artifacts; --")).toEqual([]);
  });

  it("pages with before and limit under a query, in the same order as the plain list", async () => {
    const made: string[] = [];
    for (const n of [1, 2, 3]) {
      made.unshift(await publish(`pagetest ${n}`));
      await publish(`unrelated ${n}`);
    }
    const first = await search("pagetest", KEY, "&limit=2");
    expect(first.artifacts.map((a) => a.artifactId)).toEqual(made.slice(0, 2));
    expect(first.next).not.toBeNull();
    const second = await search("pagetest", KEY, `&limit=2&before=${first.next}`);
    expect(second.artifacts.map((a) => a.artifactId)).toEqual(made.slice(2));
    expect(second.next).toBeNull();
  });

  it("never returns another account's page, and its title does not change next", async () => {
    const accountKey = async () => {
      const response = await call("/v1/accounts", {
        method: "POST",
        headers: headers(FOUNDER, { "Content-Type": "application/json" }),
        body: "{}",
      });
      expect(response.status).toBe(201);
      return (await response.json<{ key: string }>()).key;
    };
    const mine = await accountKey();
    const theirs = await accountKey();
    const a1 = await publish("shared zebra title", mine);
    const a2 = await publish("shared zebra title two", mine);
    const b = await publish("shared zebra title", theirs);
    const houseId = await publish("shared zebra title", KEY);
    // The same title in three other places: the account sees only its own two, and a cursor ends where its own pages end.
    expect(new Set(await ids("zebra", mine))).toEqual(new Set([a1, a2]));
    const first = await search("zebra", mine, "&limit=1");
    expect(first.artifacts).toHaveLength(1);
    expect(first.next).not.toBeNull();
    const rest = await search("zebra", mine, `&limit=1&before=${first.next}`);
    expect(rest.artifacts).toHaveLength(1);
    expect(rest.next).toBeNull();
    expect(await ids("zebra", theirs)).toEqual([b]);
    expect(await ids("zebra", KEY)).toContain(houseId);
    expect(await ids("zebra", KEY)).not.toContain(a1);
    expect(await ids("zebra", KEY)).not.toContain(b);
  });

  it("lists a taken-down page with live false", async () => {
    const id = await publish("search takedown");
    await call(`/v1/artifacts/${id}/take-down`, {
      method: "POST",
      headers: headers(KEY, { "Content-Type": "application/json" }),
      body: "{}",
    });
    expect((await search("search takedown")).artifacts).toMatchObject([{ artifactId: id, live: false }]);
  });

  it("refuses a query that is not 1 to 100 characters of text, with a fixed message", async () => {
    for (const query of ["", "   ", "x".repeat(101), `${"y".repeat(50)} ${" ".repeat(60)}${"z".repeat(60)}`]) {
      const response = await call(`/v1/artifacts?query=${encodeURIComponent(query)}`, { headers: headers(KEY) });
      expect(response.status, query).toBe(400);
      const body = await response.json<any>();
      expect(body.error.code).toBe("invalid_request");
      expect(JSON.stringify(body)).not.toContain(query.trim() || "\u0000");
    }
    expect((await search("x".repeat(100))).artifacts).toEqual([]);
    for (const query of [7, true, ["a"], null, ""]) {
      expect((await tool("list_artifacts", { query })).isError, String(query)).toBe(true);
    }
  });

  it("answers the same over HTTP and MCP", async () => {
    await publish("twin answer page");
    const http = await search("twin answer");
    const mcp = await tool("list_artifacts", { query: "twin answer" });
    expect(mcp.isError).toBe(false);
    expect(mcp.structuredContent).toEqual(http);
    expect(http.artifacts).toHaveLength(1);
    const listed = await rpc_tools();
    expect(listed.find((t: any) => t.name === "list_artifacts").inputSchema.properties.query).toBeDefined();
  });
});

async function rpc_tools(): Promise<any[]> {
  const { rpc } = await import("./helpers");
  const answer = await rpc("tools/list", {});
  return answer.result.tools;
}
