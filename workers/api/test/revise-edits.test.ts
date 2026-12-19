// Editing part of a page by exact text (T-0167, R-0025): `edits` on revise_artifact and on POST /v1/artifacts/:id/versions.
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { call, env, headers, httpPublish, KEY, META, migrate, publicNewPages, tool } from "./helpers";

beforeAll(migrate);
afterEach(() => vi.restoreAllMocks());

const FOUNDER = "founder-test-key";
const START = `<!doctype html>${META}<main><h1>Log</h1><ol id="log"><li>first é</li></ol></main>`;
const ENTRY = { oldText: "</ol>", newText: "<li>second 🙂</li></ol>" };
const AFTER = START.replace(ENTRY.oldText, ENTRY.newText);

async function publish(html = START) {
  const response = await httpPublish({ title: "Log", html }, KEY);
  expect(response.status).toBe(201);
  return (await response.json<{ artifactId: string }>()).artifactId;
}

const over = {
  http: async (artifactId: string, body: object, key = KEY) => {
    const response = await call(`/v1/artifacts/${artifactId}/versions`, {
      method: "POST",
      headers: headers(key, { "Content-Type": "application/json" }),
      body: JSON.stringify(body),
    });
    return [response.status, await response.json<any>()] as const;
  },
  mcp: async (artifactId: string, body: object, key = KEY) => {
    const result = await tool("revise_artifact", { artifactId, ...body }, key);
    return [result.isError, result.structuredContent] as const;
  },
};

const versions = async (artifactId: string) =>
  (await env.DB.prepare("SELECT COUNT(*) AS n FROM versions WHERE artifact_id = ?").bind(artifactId).first<{ n: number }>())!.n;
const html = async (artifactId: string, version: number) =>
  (await tool("read_artifact", { artifactId, version })).structuredContent.html as string;

describe("edits", () => {
  it("add an entry over /v1 and over MCP: the new version is the old one with exactly that change", async () => {
    const artifactId = await publish();
    const [status, saved] = await over.http(artifactId, { baseVersion: 1, edits: [ENTRY] });
    expect([status, saved.version, saved.currentVersion]).toEqual([201, 2, 2]);
    expect(await html(artifactId, 2)).toBe(AFTER);

    const [isError, viaMcp] = await over.mcp(artifactId, { baseVersion: 2, edits: [{ oldText: "<h1>Log</h1>", newText: "<h1>Journal</h1>" }, { oldText: "first é", newText: "" }], title: "Journal" });
    expect([isError, viaMcp.version]).toEqual([false, 3]);
    expect(await html(artifactId, 3)).toBe(AFTER.replace("<h1>Log</h1>", "<h1>Journal</h1>").replace("first é", ""));
    // The first edit's result is what the second one is matched in.
    const [chained] = await over.http(artifactId, {
      baseVersion: 3,
      edits: [{ oldText: "<h1>Journal</h1>", newText: "<h1>Zed</h1>" }, { oldText: "Zed", newText: "Last" }],
    });
    expect(chained).toBe(201);
    expect(await html(artifactId, 4)).toContain("<h1>Last</h1>");
  });

  it("refuse text that is not there and text that is there twice, the same way over both, and save nothing", async () => {
    const artifactId = await publish();
    for (const [edits, message] of [
      [[{ oldText: "no such text", newText: "x" }], "edits[0].oldText is not in version 1"],
      [[ENTRY, { oldText: "<li>", newText: "x" }], "edits[1].oldText occurs 2 times in version 1; include more of the text around it"],
    ] as const) {
      const [status, body] = await over.http(artifactId, { baseVersion: 1, edits });
      const [isError, viaMcp] = await over.mcp(artifactId, { baseVersion: 1, edits });
      expect([status, body.error.code, isError, viaMcp.error]).toEqual([400, "invalid_request", true, body.error]);
      expect(body.error.message).toBe(message);
    }
    expect(await versions(artifactId)).toBe(1);
  });

  it("count the places of oldText as before: none, one, two, three, overlapping, and a very long repetitive page in linear time (T-0176)", async () => {
    const body = (text: string) => `<!doctype html>${META}<p>${text}</p>`;
    const edit = async (page: string, oldText: string) => {
      const artifactId = await publish(body(page));
      return over.http(artifactId, { baseVersion: 1, edits: [{ oldText, newText: "Z" }] });
    };
    expect((await edit("abc", "zzz"))[1].error.message).toBe("edits[0].oldText is not in version 1");
    expect((await edit("abc", "b"))[0]).toBe(201);
    expect((await edit("a-b-b", "b"))[1].error.message).toBe("edits[0].oldText occurs 2 times in version 1; include more of the text around it");
    expect((await edit("b b b", "b"))[1].error.message).toBe("edits[0].oldText occurs 3 times in version 1; include more of the text around it");
    // Overlapping matches count: "aa" is in "aaa" twice, "aba" in "ababa" twice, and "aa" in "aa" once.
    expect((await edit("aaa", "aa"))[1].error.message).toBe("edits[0].oldText occurs 2 times in version 1; include more of the text around it");
    expect((await edit("ababa", "aba"))[1].error.message).toContain("occurs 2 times");
    expect((await edit("xaax", "aa"))[0]).toBe(201);
    // 500,000 characters of one letter, a 100,000-character oldText: 400,001 places; and a needle that is almost there but is not.
    const long = "a".repeat(500_000);
    const started = Date.now();
    expect((await edit(long, "a".repeat(100_000)))[1].error.message).toBe("edits[0].oldText occurs 400001 times in version 1; include more of the text around it");
    expect((await edit(long, `${"a".repeat(100_000)}b`))[1].error.message).toBe("edits[0].oldText is not in version 1");
    expect(Date.now() - started).toBeLessThan(10_000);
  });

  it("refuse an edit whose result fails a page check, and bad input, saving nothing", async () => {
    const artifactId = await publish();
    const cases: [object, RegExp][] = [
      [{ edits: [{ oldText: META, newText: "" }] }, /./],
      [{ edits: [{ oldText: "</ol>", newText: '<script src="/_sdk/@ui-sdk/web@9.9.9/x.js"></script></ol>' }] }, /unsupported/],
      [{ edits: [] }, /1 to 20/],
      [{ edits: Array.from({ length: 21 }, () => ENTRY) }, /1 to 20/],
      [{ edits: [{ oldText: "", newText: "x" }] }, /edits\[0\]\.oldText must be a non-empty string/],
      [{ edits: [{ oldText: "</ol>" }] }, /edits\[0\]\.newText must be a string/],
      [{ edits: [ENTRY], html: START }, /exactly one of html, fromVersion or edits/],
      [{ edits: [ENTRY], fromVersion: 1 }, /exactly one of html, fromVersion or edits/],
      [{}, /exactly one of html, fromVersion or edits/],
    ];
    for (const [body, message] of cases) {
      const [status, http] = await over.http(artifactId, { baseVersion: 1, ...body });
      const [isError, mcp] = await over.mcp(artifactId, { baseVersion: 1, ...body });
      expect([status, http.error.code, isError, mcp.error]).toEqual([400, "invalid_request", true, http.error]);
      expect(http.error.message).toMatch(message);
    }
    expect(await versions(artifactId)).toBe(1);
  });

  it("answer a stale base as a conflict that says the same edits may be sent again, and an unknown base as not found", async () => {
    const artifactId = await publish();
    expect((await over.http(artifactId, { baseVersion: 1, edits: [ENTRY] }))[0]).toBe(201);
    const [own, conflict] = await over.http(artifactId, { baseVersion: 1, edits: [{ oldText: "<h1>Log</h1>", newText: "<h1>X</h1>" }] });
    expect([own, conflict.error.code]).toEqual([409, "conflict"]);
    expect(conflict.error.message).toBe(
      "the page is at version 2, not 1. Read version 2, redo your change on it, and send baseVersion 2. " +
        "If the same edits still apply to it, you may send them again with that baseVersion.",
    );
    const [isError, viaMcp] = await over.mcp(artifactId, { baseVersion: 1, edits: [{ oldText: "<h1>Log</h1>", newText: "<h1>X</h1>" }] });
    expect([isError, viaMcp.error]).toEqual([true, conflict.error]);
    // Past the current version too, with the added words; an html call keeps the old message.
    expect((await over.http(artifactId, { baseVersion: 9, edits: [ENTRY] }))[1].error.message).toContain("send them again");
    expect((await over.http(artifactId, { baseVersion: 1, html: START }))[1].error.message).not.toContain("send them again");
    expect(await versions(artifactId)).toBe(2);
  });

  it("answer an edit that does not apply to an old base with the conflict a whole page gets, over HTTP and MCP", async () => {
    const artifactId = await publish();
    expect((await over.http(artifactId, { baseVersion: 1, edits: [ENTRY] }))[0]).toBe(201);
    const [htmlStatus, html] = await over.http(artifactId, { baseVersion: 1, html: START });
    const lost = [{ oldText: "<li>second 🙂</li>", newText: "" }];
    const [status, body] = await over.http(artifactId, { baseVersion: 1, edits: lost });
    const [isError, viaMcp] = await over.mcp(artifactId, { baseVersion: 1, edits: lost });
    expect([htmlStatus, html.error.code]).toEqual([409, "conflict"]);
    expect([status, body.error.code, isError, viaMcp.error]).toEqual([htmlStatus, html.error.code, true, body.error]);
    // On the current base the same edit still works, and one that does not apply is still invalid_request.
    expect((await over.http(artifactId, { baseVersion: 2, edits: lost }))[0]).toBe(201);
    expect((await over.http(artifactId, { baseVersion: 3, edits: lost }))[1].error.code).toBe("invalid_request");
    expect(await versions(artifactId)).toBe(3);
  });

  it("save one version when the same call is sent twice, with the hash of the result", async () => {
    const artifactId = await publish();
    const first = await over.http(artifactId, { baseVersion: 1, edits: [ENTRY] });
    const again = await over.http(artifactId, { baseVersion: 1, edits: [ENTRY] });
    const viaMcp = await over.mcp(artifactId, { baseVersion: 1, edits: [ENTRY] });
    expect(first[0]).toBe(201);
    expect(again).toEqual(first);
    expect(viaMcp).toEqual([false, first[1]]);
    expect(await versions(artifactId)).toBe(2);
    const sha = async (n: number) =>
      (await env.DB.prepare("SELECT sha256 FROM versions WHERE artifact_id = ? AND version = ?").bind(artifactId, n).first<{ sha256: string }>())!.sha256;
    const plain = await publish(AFTER);
    expect(await sha(2)).toBe((await env.DB.prepare("SELECT sha256 FROM versions WHERE artifact_id = ? AND version = 1").bind(plain).first<{ sha256: string }>())!.sha256);
  });

  it("count one write against the account's day, and the repeat of it none", async () => {
    const made = await call("/v1/accounts", { method: "POST", headers: headers(FOUNDER, { "Content-Type": "application/json" }), body: "{}" });
    const { accountId, key } = await made.json<{ accountId: string; key: string }>();
    await publicNewPages(accountId);
    await env.DB.prepare("UPDATE accounts SET limit_per_day = 2 WHERE id = ?").bind(accountId).run();
    const response = await httpPublish({ title: "Log", html: START }, key);
    const { artifactId } = await response.json<{ artifactId: string }>();
    expect((await over.http(artifactId, { baseVersion: 1, edits: [ENTRY] }, key))[0]).toBe(201);
    // The repeat is no new write; a different edit would be the third.
    expect((await over.http(artifactId, { baseVersion: 1, edits: [ENTRY] }, key))[0]).toBe(201);
    const [status, body] = await over.http(artifactId, { baseVersion: 2, edits: [{ oldText: "<h1>Log</h1>", newText: "<h1>X</h1>" }] }, key);
    expect([status, body.error.code]).toEqual([429, "limit_reached"]);
    expect(await versions(artifactId)).toBe(2);
  });
});
