// Listing pages (R-0010 §9, task 1): who sees what, take-down, the cursor, and HTTP = MCP.
import { beforeAll, describe, expect, it } from "vitest";
import { call, E2E_KEY, headers, httpPublish, KEY, META, migrate, OTHER_KEY, tool } from "./helpers";

beforeAll(migrate);

const page = `<!doctype html>${META}<p>x</p>`;
async function publish(title: string, key = KEY): Promise<string> {
  const response = await httpPublish({ title, html: page }, key);
  expect(response.status).toBe(201);
  return (await response.json<{ artifactId: string }>()).artifactId;
}
const listHttp = (query = "", key: string | null = KEY, extra: Record<string, string> = {}) =>
  call(`/v1/artifacts${query}`, { headers: headers(key, extra) });

describe("list_artifacts", () => {
  it("lists the newest page first, the same over HTTP and MCP, with no link, key or fingerprint", async () => {
    await publish("older");
    const id = await publish("newest");
    const response = await listHttp();
    expect(response.status).toBe(200);
    const body = await response.json<any>();
    expect(body.artifacts[0]).toMatchObject({
      artifactId: id,
      title: "newest",
      currentVersion: 1,
      live: true,
      createdBy: "agent:test",
    });
    expect(Object.keys(body.artifacts[0]).sort()).toEqual(
      ["artifactId", "createdAt", "createdBy", "currentVersion", "live", "title", "updatedAt"].sort(),
    );
    expect(JSON.stringify(body)).not.toMatch(/\/a\/|[0-9a-z]{26}"|[0-9a-f]{64}/);
    const mcp = await tool("list_artifacts", {});
    expect(mcp.isError).toBe(false);
    expect(mcp.structuredContent).toEqual(body);
  });

  it("shows live false after a take-down and true after the put-back", async () => {
    const id = await publish("down");
    const down = await call(`/v1/artifacts/${id}/take-down`, {
      method: "POST",
      headers: headers(KEY, { "Content-Type": "application/json" }),
      body: "{}",
    });
    const { takedownId } = await down.json<{ takedownId: number }>();
    expect((await (await listHttp()).json<any>()).artifacts[0]).toMatchObject({ artifactId: id, live: false });
    await call(`/v1/artifacts/${id}/put-back`, {
      method: "POST",
      headers: headers(KEY, { "Content-Type": "application/json" }),
      body: JSON.stringify({ takedownId }),
    });
    expect((await (await listHttp()).json<any>()).artifacts[0]).toMatchObject({ artifactId: id, live: true });
  });

  it("keeps e2e and every other key apart, also through the cursor", async () => {
    const mine = await publish("mine");
    const theirs = await publish("theirs", OTHER_KEY);
    const e2e = await publish("e2e page", E2E_KEY);
    const ids = async (key: string, query = "") => (await (await listHttp(query, key)).json<any>()).artifacts.map((a: any) => a.artifactId);
    expect(await ids(E2E_KEY)).toEqual([e2e]);
    const others = await ids(KEY);
    expect(others).toContain(mine);
    expect(others).toContain(theirs);
    expect(others).not.toContain(e2e);
    // A cursor taken from another key's answer does not widen what e2e sees.
    const first = await (await listHttp("?limit=1", KEY)).json<any>();
    expect(first.next).not.toBeNull();
    expect(await ids(E2E_KEY, `?before=${first.next}`)).toEqual([]);
    await publish("e2e older", E2E_KEY);
    const e2eFirst = await (await listHttp("?limit=1", E2E_KEY)).json<any>();
    expect(await ids(KEY, `?before=${e2eFirst.next}`)).not.toContain(e2e);
  });

  it("pages with limit and before: 2 and a next, then the rest, and the next end is null", async () => {
    for (const t of ["p1", "p2", "p3"]) await publish(t);
    const all = (await (await listHttp("?limit=100")).json<any>()).artifacts;
    const first = await (await listHttp("?limit=2")).json<any>();
    expect(first.artifacts).toHaveLength(2);
    expect(typeof first.next).toBe("string");
    const walked = [...first.artifacts];
    let next: string | null = first.next;
    while (next !== null) {
      const more = await (await listHttp(`?limit=2&before=${next}`)).json<any>();
      walked.push(...more.artifacts);
      next = more.next;
    }
    expect(walked).toEqual(all);
    // The last page of three: 3 pages, limit 2, leaves one and a null.
    const lastTwo = await (await listHttp(`?limit=${all.length - 1}`)).json<any>();
    expect((await (await listHttp(`?limit=1&before=${lastTwo.next}`)).json<any>()).next).toBeNull();
    expect((await tool("list_artifacts", { limit: 2 })).structuredContent).toEqual(first);
  });

  it("refuses a bad limit or cursor, and a request with no key or from a web page", async () => {
    for (const query of ["?limit=0", "?limit=101", "?limit=abc", "?limit=1.5", "?before=not-a-cursor", "?before=" + btoa("x|y")]) {
      expect((await listHttp(query)).status, query).toBe(400);
    }
    expect((await listHttp("", null)).status).toBe(401);
    expect((await listHttp("", KEY, { Origin: "https://example.invalid" })).status).toBe(401);
    expect((await tool("list_artifacts", { limit: "2" })).isError).toBe(true);
    expect((await tool("list_artifacts", {}, null)).isError).toBe(true);
  });
});
