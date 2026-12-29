// A page shown in a chat saves changes to its data (T-0280): `preview_page` with `write`, through the core's `previewWriteState`. Who may
// write, each refusal and status, that no write answer holds the html, and that nothing new is reachable over HTTP /v1.
import { beforeAll, describe, expect, it } from "vitest";
import worker from "../src/index";
import { authorizationServer } from "../src/oauth";
import { call, E2E_KEY, env, headers, httpPublish, KEY, META, migrate, tool } from "./helpers";

const FOUNDER = "founder-test-key";
const APP = "https://app.speck.page";
const NEVER = "0194f1a2-0000-7000-8000-000000000000";
const GONE = { error: { code: "not_found", message: "no such artifact" } };

beforeAll(migrate);

const post = (path: string, body: unknown, key: string | null) =>
  call(path, { method: "POST", headers: headers(key, { "Content-Type": "application/json" }), body: JSON.stringify(body) });
async function makeAccount() {
  const response = await post("/v1/accounts", {}, FOUNDER);
  expect(response.status).toBe(201);
  return response.json<{ accountId: string; key: string }>();
}
async function publish(key: string) {
  const response = await httpPublish({ title: "written", html: `<!doctype html>${META}<p>secret words</p>` }, key);
  expect(response.status).toBe(201);
  return (await response.json<{ artifactId: string }>()).artifactId;
}
const grant = (id: string, to: string, role: "view" | "edit", by: string) =>
  env.DB.prepare("INSERT OR REPLACE INTO page_grants (artifact_id, grantee_kind, grantee_id, role, granted_by, created_at) VALUES (?, 'account', ?, ?, ?, ?)").bind(id, to, role, by, new Date().toISOString()).run();

const write = (artifactId: unknown, change: unknown, key: string | null = KEY) => tool("preview_page", { artifactId, write: change }, key);
const change = (key: string, value: unknown, baseSeq = 0) => ({ key, baseSeq, valueJson: JSON.stringify(value) });
const canChange = async (artifactId: string, key: string) => (await tool("preview_page", { artifactId, stateOnly: true }, key)).structuredContent.visitorsCanChange;
const rows = async (artifactId: string) => (await env.DB.prepare("SELECT key, value, created_by AS by FROM state_changes WHERE artifact_id = ? ORDER BY seq").bind(artifactId).all()).results;
/** The answer's code, after checking that it is a refusal and holds nothing of the page. */
async function code(answer: ReturnType<typeof write>) {
  const said = await answer;
  expect(said.isError).toBe(true);
  expect(JSON.stringify(said)).not.toMatch(/secret words|doctype|"html"/);
  return said.structuredContent.error.code;
}

describe("preview_page with write (T-0280)", () => {
  it("saves as set_state by that caller would, answers {key, seq} and never the html; null removes", async () => {
    const owner = await makeAccount();
    const id = await publish(owner.key);
    const made = await write(id, change("tick", { done: true }), owner.key);
    expect(made.isError).toBe(false);
    expect(made.structuredContent).toEqual({ key: "tick", seq: 1 });
    expect(made.content[0]!.text).toBe("Saved, for the interface.");
    expect(JSON.stringify(made)).not.toMatch(/secret words|doctype|"html"/);
    // The same change with set_state is recorded under the same label.
    expect((await tool("set_state", { artifactId: id, key: "by-tool", baseSeq: 0, value: 1 }, owner.key)).isError).toBe(false);
    expect((await rows(id)).map((r) => r.by)).toEqual([`user:${owner.accountId}`, `user:${owner.accountId}`]);
    const read = await tool("read_state", { artifactId: id }, owner.key);
    expect(read.structuredContent.slots.find((s: { key: string }) => s.key === "tick")).toMatchObject({ value: { done: true }, seq: 1 });
    expect((await write(id, change("tick", null, 1), owner.key)).structuredContent).toEqual({ key: "tick", seq: 3 });
    expect((await tool("read_state", { artifactId: id }, owner.key)).structuredContent.slots.map((s: { key: string }) => s.key)).toEqual(["by-tool"]);
  });

  it("writes for an edit role and not for a view role, and says which with visitorsCanChange", async () => {
    const [owner, other] = [await makeAccount(), await makeAccount()];
    const id = await publish(owner.key);
    expect(await canChange(id, owner.key)).toBe(true);
    await grant(id, other.accountId, "view", owner.accountId);
    expect(await canChange(id, other.key)).toBe(false);
    expect(await code(write(id, change("tick", 1), other.key))).toBe("refused");
    // A view role is told the same whatever it sends, and nothing is written.
    expect(await code(write(id, "nonsense", other.key))).toBe("refused");
    expect(await rows(id)).toEqual([]);
    await grant(id, other.accountId, "edit", owner.accountId);
    expect(await canChange(id, other.key)).toBe(true);
    expect((await write(id, change("tick", 1), other.key)).structuredContent).toEqual({ key: "tick", seq: 1 });
    expect((await rows(id)).map((r) => r.by)).toEqual([`user:${other.accountId}`]);
  });

  it("writes for an OAuth connection of the owner, recorded as the account", async () => {
    const owner = await makeAccount();
    const id = await publish(owner.key);
    const answered = await appTool(await connection(owner.accountId), { artifactId: id, write: change("tick", 1) });
    expect(answered.structuredContent).toEqual({ key: "tick", seq: 1 });
    expect((await rows(id)).map((r) => r.by)).toEqual([`user:${owner.accountId}`]);
  });

  it("gives everyone else the refusals of the read: a stranger, a taken-down page, an unknown or bad id, no key", async () => {
    const [owner, stranger] = [await makeAccount(), await makeAccount()];
    const id = await publish(owner.key);
    for (const answered of [write(id, change("a", 1), stranger.key), write(id, change("a", 1), E2E_KEY), write(NEVER, change("a", 1)), write("not-an-id", change("a", 1))]) {
      expect((await answered).structuredContent).toEqual(GONE);
    }
    expect(await code(write(id, change("a", 1), null))).toBe("unauthorized");
    expect((await post(`/v1/artifacts/${id}/take-down`, {}, owner.key)).status).toBe(201);
    expect((await write(id, change("a", 1), owner.key)).structuredContent).toEqual(GONE);
    expect(await rows(id)).toEqual([]);
  });

  it("answers conflict, too_large and invalid_request as set_state does, and holds the slot rules", async () => {
    const id = await publish(KEY);
    expect((await write(id, change("a", "one"))).isError).toBe(false);
    expect(await code(write(id, change("a", "two")))).toBe("conflict");
    expect(await code(write(id, change("b", "two", 7)))).toBe("conflict");
    expect(await code(write(id, change("big", "x".repeat(2047))))).toBe("too_large");
    for (const bad of [
      null, false, "text", [], {},
      change("Not A Key", 1),
      change("a", 1, -1),
      { key: "a", baseSeq: 1 },
      { key: "a", baseSeq: 1, valueJson: "{" },
      { key: "a", baseSeq: 1, valueJson: 5 },
    ]) {
      expect({ bad, code: await code(write(id, bad)) }).toEqual({ bad, code: "invalid_request" });
    }
    expect((await rows(id)).length).toBe(1);
    // 100 slots and no more.
    await env.DB.batch(
      Array.from({ length: 99 }, (_, n) =>
        env.DB.prepare("INSERT INTO state_slots (artifact_id, key, value, seq, updated_at, updated_by) VALUES (?, ?, '1', 1, ?, 'x')").bind(id, `s${n}`, new Date().toISOString()),
      ),
    );
    expect(await code(write(id, change("one-more", 1)))).toBe("too_large");
  });

  it("adds nothing to HTTP /v1: the preview route has no write", async () => {
    const id = await publish(KEY);
    const asked = JSON.stringify(change("a", 1));
    expect((await post(`/v1/artifacts/${id}/preview`, { write: change("a", 1) }, KEY)).ok).toBe(false);
    const read = await call(`/v1/artifacts/${id}/preview?write=${encodeURIComponent(asked)}`, { headers: headers(KEY) });
    expect((await read.json<{ html: string }>()).html).toContain("secret words");
    expect(await rows(id)).toEqual([]);
  });
});

const b64url = (bytes: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
/** The access token of an OAuth connection of the account, made as the Allow page makes it. */
async function connection(accountId: string): Promise<string> {
  const REDIRECT = "http://127.0.0.1:8123/callback";
  const api = authorizationServer(env).getOAuthApi(env);
  const { clientId } = await api.createClient({ redirectUris: [REDIRECT], clientName: "Test client", tokenEndpointAuthMethod: "none" });
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(32)).buffer);
  const challenge = b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
  const authorize = new URL(`${APP}/authorize`);
  for (const [k, v] of Object.entries({ response_type: "code", client_id: clientId, redirect_uri: REDIRECT, state: "s1", code_challenge: challenge, code_challenge_method: "S256", resource: `${APP}/mcp` })) authorize.searchParams.set(k, v);
  const request = await api.parseAuthRequest(new Request(authorize));
  const { redirectTo } = await api.completeAuthorization({ request, userId: accountId, metadata: {}, scope: [], props: { clientName: "Claude" } });
  const token = await worker.fetch(
    new Request(`${APP}/oauth/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "authorization_code", code: new URL(redirectTo).searchParams.get("code")!, redirect_uri: REDIRECT, client_id: clientId, code_verifier: verifier, resource: `${APP}/mcp` }).toString(),
    }) as never,
    env,
  );
  expect(token.status).toBe(200);
  return ((await token.json()) as { access_token: string }).access_token;
}
/** preview_page as a connected app calls it: /mcp on the app's host, with its token. */
async function appTool(token: string, args: unknown) {
  const response = await worker.fetch(
    new Request(`${APP}/mcp`, {
      method: "POST",
      headers: headers(token, { "Content-Type": "application/json", Accept: "application/json, text/event-stream" }),
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "preview_page", arguments: args } }),
    }) as never,
    env,
  );
  const text = await response.text();
  return JSON.parse(text.startsWith("{") ? text : /^data: ([^\r\n]*)/m.exec(text)![1]!).result;
}
