// Your own words in the chat view (T-0101, R-0017 task 2): the app-only tool save_comment, the label `author: {kind: "person", in}`
// it earns, and what must not earn it. The flag `spectral-profiles` is on except where a test says otherwise (every other flag is on).
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { resetFlags } from "../src/flags";
import { call, env, headers, httpPublish, E2E_KEY, KEY, META, migrate, rpc, tool } from "./helpers";

const FOUNDER = "founder-test-key";
const APP_VISIBLE = ["add_comment", "list_comments", "preview_page", "save_comment", "set_comment_resolved", "show_page"];

let flags: Record<string, boolean>;
beforeAll(migrate);
beforeEach(async () => {
  await env.DB.batch([env.DB.prepare("DELETE FROM comment_changes"), env.DB.prepare("DELETE FROM comments"), env.DB.prepare("DELETE FROM comment_threads")]);
  resetFlags();
  flags = {};
  vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
    const flag = JSON.parse((init as RequestInit).body as string).flag_keys_to_evaluate[0] as string;
    return Response.json({ flags: { [flag]: { enabled: flags[flag] ?? true } }, errorsWhileComputingFlags: false });
  });
});
afterEach(() => vi.restoreAllMocks());
function setFlag(name: string, value: boolean) {
  flags[name] = value;
  resetFlags();
}

const post = (path: string, body: unknown, key: string | null) =>
  call(path, { method: "POST", headers: headers(key, { "Content-Type": "application/json" }), body: JSON.stringify(body) });
async function account(name = "laptop", displayName: string | null = "Dana Ng") {
  const response = await post("/v1/accounts", { name }, FOUNDER);
  expect(response.status).toBe(201);
  const made = await response.json<{ accountId: string; key: string }>();
  if (displayName !== null) await env.DB.prepare("UPDATE accounts SET display_name = ? WHERE id = ?").bind(displayName, made.accountId).run();
  return made;
}
async function publish(key: string) {
  const response = await httpPublish({ title: "page", html: `<!doctype html>${META}<p>hello</p>` }, key);
  expect(response.status).toBe(201);
  return (await response.json<{ artifactId: string }>()).artifactId;
}
const typedRows = async () => (await env.DB.prepare("SELECT body, typed FROM comments ORDER BY rowid").all<{ body: string; typed: string | null }>()).results;
const listed = async (id: string, key: string) => (await tool("list_comments", { artifactId: id }, key)).structuredContent.threads.flatMap((t: any) => t.comments) as any[];

describe("tools/list (criterion 1)", () => {
  it("lists save_comment for the app alone, and leaves every other tool's visibility as it was", async () => {
    const { result } = await rpc("tools/list", {});
    const visibility = new Map<string, unknown>(result.tools.map((t: any) => [t.name, t._meta?.ui?.visibility]));
    expect(visibility.get("save_comment")).toEqual(["app"]);
    expect(visibility.get("preview_page")).toEqual(["app"]);
    for (const name of ["add_comment", "list_comments", "set_comment_resolved", "show_page"]) expect(visibility.get(name), name).toEqual(["model", "app"]);
    // Nothing else is offered to the app, and everything else is for the model alone.
    expect([...visibility].filter(([, v]) => (v as string[]).includes("app")).map(([n]) => n).sort()).toEqual(APP_VISIBLE);
    for (const [name, v] of visibility) if (!APP_VISIBLE.includes(name)) expect(v, name).toEqual(["model"]);
    const tool = result.tools.find((t: any) => t.name === "save_comment");
    expect(tool.description).toMatch(/only/);
    expect(tool.description).toMatch(/An agent never calls it/);
  });

  it("has no HTTP route for it", async () => {
    const id = await publish(KEY);
    const before = await typedRows();
    for (const path of ["/v1/save_comment", `/v1/artifacts/${id}/save_comment`, `/v1/artifacts/${id}/comments/save`, `/v1/artifacts/${id}/comments/typed`]) {
      const response = await post(path, { version: 1, text: "typed" }, KEY);
      expect(response.status, path).toBeGreaterThanOrEqual(400);
      expect(response.status, path).toBeLessThan(500);
    }
    expect(await typedRows()).toEqual(before);
  });
});

describe("who wrote it (criterion 2)", () => {
  it("a person's key through save_comment lists as a person with `in`; through add_comment as an agent; the same over HTTP and MCP", async () => {
    const owner = await account("laptop", "Dana Ng");
    const id = await publish(owner.key);
    const saved = await tool("save_comment", { artifactId: id, version: 1, text: "typed in the view" }, owner.key);
    expect(saved.isError).toBe(false);
    const written = await tool("add_comment", { artifactId: id, version: 1, text: "the model's" }, owner.key);
    expect(written.isError).toBe(false);
    const comments = await listed(id, owner.key);
    expect(comments.map((c) => c.author)).toEqual([
      { kind: "person", name: "Dana Ng", in: "laptop", key: expect.stringMatching(/^[0-9a-f]{32}$/) },
      { kind: "agent", name: "laptop", for: "Dana Ng" },
    ]);
    // The label's words are the credential's, as ever, and nothing but name and kind is added.
    expect(comments[0]).toMatchObject({ via: "account-key", viaName: "laptop", label: `user:${owner.accountId}` });
    expect(JSON.stringify(comments)).not.toMatch(/typed"|@|picture|subject/);
    const http = await call(`/v1/artifacts/${id}/comments`, { headers: headers(owner.key) });
    expect((await http.json<any>()).threads.flatMap((t: any) => t.comments).map((c: any) => c.author)).toEqual(comments.map((c) => c.author));
    expect(await typedRows()).toEqual([
      { body: "typed in the view", typed: "view" },
      { body: "the model's", typed: null },
    ]);
  });

  it("a reply through save_comment is the person's too, and a rename shows on it", async () => {
    const owner = await account("laptop", "Dana Ng");
    const id = await publish(owner.key);
    const first = (await tool("save_comment", { artifactId: id, version: 1, text: "one" }, owner.key)).structuredContent;
    expect((await tool("save_comment", { artifactId: id, threadId: first.threadId, text: "two" }, owner.key)).isError).toBe(false);
    await env.DB.prepare("UPDATE accounts SET display_name = ? WHERE id = ?").bind("Dana N.", owner.accountId).run();
    expect((await listed(id, owner.key)).map((c) => c.author)).toEqual([
      { kind: "person", name: "Dana N.", in: "laptop", key: expect.stringMatching(/^[0-9a-f]{32}$/) },
      { kind: "person", name: "Dana N.", in: "laptop", key: expect.stringMatching(/^[0-9a-f]{32}$/) },
    ]);
  });

  it("no argument to add_comment, and no HTTP body, makes the person label", async () => {
    const owner = await account();
    const id = await publish(owner.key);
    const forged = { typed: "view", via: "session", label: `user:${owner.accountId}`, kind: "person", author: { kind: "person", name: "Dana Ng", in: "Claude" }, in: "Claude" };
    expect((await tool("add_comment", { artifactId: id, version: 1, text: "mcp", ...forged }, owner.key)).isError).toBe(false);
    expect((await post(`/v1/artifacts/${id}/comments`, { version: 1, text: "http", ...forged }, owner.key)).status).toBe(201);
    // save_comment takes the same inputs: a `typed` of null (or anything) in them changes nothing either, and a key without the tool cannot call it.
    expect((await tool("save_comment", { artifactId: id, version: 1, text: "view", typed: null }, owner.key)).isError).toBe(false);
    expect((await listed(id, owner.key)).map((c) => c.author.kind)).toEqual(["agent", "agent", "person"]);
    expect(await typedRows()).toEqual([
      { body: "mcp", typed: null },
      { body: "http", typed: null },
      { body: "view", typed: "view" },
    ]);
  });

  it("a house key or e2e may call it and gets no person label", async () => {
    const owner = await account();
    const id = await publish(KEY);
    for (const key of [KEY, E2E_KEY]) {
      const page = key === KEY ? id : await publish(E2E_KEY);
      const saved = await tool("save_comment", { artifactId: page, version: 1, text: `by ${key}` }, key);
      expect(saved.isError, JSON.stringify(saved.structuredContent)).toBe(false);
    }
    expect((await typedRows()).map((r) => r.typed)).toEqual([null, null]);
    expect((await listed(id, KEY)).map((c) => c.author.kind)).toEqual(["agent"]);
    // And another account's page is the same refusal as through add_comment.
    const refused = await tool("save_comment", { artifactId: id, version: 1, text: "mine?" }, owner.key);
    const same = await tool("add_comment", { artifactId: id, version: 1, text: "mine?" }, owner.key);
    expect(refused.isError).toBe(true);
    expect(refused.structuredContent).toEqual(same.structuredContent);
  });

  it("refuses with the same words as add_comment: bad input, and comments switched off", async () => {
    const owner = await account();
    const id = await publish(owner.key);
    const bad = await tool("save_comment", { artifactId: id, version: 1, text: "" }, owner.key);
    expect(bad.isError).toBe(true);
    expect(bad.structuredContent).toEqual((await tool("add_comment", { artifactId: id, version: 1, text: "" }, owner.key)).structuredContent);
    setFlag("spectral-comments", false);
    const off = await tool("save_comment", { artifactId: id, version: 1, text: "x" }, owner.key);
    expect(off.structuredContent).toEqual({ error: { code: "not_found", message: "comments are switched off right now" } });
    expect(await typedRows()).toEqual([]);
  });
});

describe("the flag (criterion 4)", () => {
  it("off, save_comment is not listed and answers as a tool that does not exist; nothing is written; list and preview are as before", async () => {
    const owner = await account();
    const id = await publish(owner.key);
    setFlag("spectral-profiles", false);
    const { result } = await rpc("tools/list", {}, owner.key);
    expect(result.tools.map((t: any) => t.name)).not.toContain("save_comment");
    const message = await rpc("tools/call", { name: "save_comment", arguments: { artifactId: id, version: 1, text: "x" } }, owner.key);
    expect(JSON.stringify(message)).toMatch(/Tool save_comment not found/);
    expect(message.result?.structuredContent?.threadId).toBeUndefined();
    expect(await typedRows()).toEqual([]);
    // As today: a comment lists with no `author`, and the preview says nothing of saving.
    expect((await tool("add_comment", { artifactId: id, version: 1, text: "plain" }, owner.key)).isError).toBe(false);
    expect((await listed(id, owner.key))[0]).not.toHaveProperty("author");
    expect((await tool("preview_page", { artifactId: id }, owner.key)).structuredContent).not.toHaveProperty("saveComment");
  });

  it("fails closed: with the flag unanswerable, it is not listed", async () => {
    const owner = await account();
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => {
      throw new Error("no network");
    });
    resetFlags();
    const { result } = await rpc("tools/list", {}, owner.key);
    expect(result.tools.map((t: any) => t.name)).not.toContain("save_comment");
  });

  it("on, preview_page says nothing of saving to a house key (the post-deploy smoke's e2e answer stays as it was)", async () => {
    const id = await publish(KEY);
    expect((await tool("preview_page", { artifactId: id }, KEY)).structuredContent).not.toHaveProperty("saveComment");
    const http = await call(`/v1/artifacts/${id}/preview`, { headers: headers(KEY) });
    expect(await http.json<any>()).not.toHaveProperty("saveComment");
  });

  it("on, preview_page tells an account's interface that Save may call it", async () => {
    const owner = await account();
    const id = await publish(owner.key);
    expect((await tool("preview_page", { artifactId: id }, owner.key)).structuredContent.saveComment).toBe(true);
    const http = await call(`/v1/artifacts/${id}/preview`, { headers: headers(owner.key) });
    expect((await http.json<any>()).saveComment).toBe(true);
  });
});
