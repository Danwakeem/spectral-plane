// The request rate limits (T-0238): who is counted, at what number, what a limited caller is told, and that a limited request does
// no work. The binding is the stand-in of limiter-standin.ts; the numbers are the core's own (RATE_LIMITS).
import { readSession, RATE_LIMITED_MESSAGE, RATE_LIMITS, signIn } from "@spectral/core";
import { beforeAll, describe, expect, it, vi } from "vitest";
import apiConfig from "../wrangler.jsonc?raw";
import viewConfig from "../../view/wrangler.jsonc?raw";
import worker from "../src/index";
import { authorizationServer } from "../src/oauth";
import { artifactStore } from "../src/store";
import { env, headers, KEY, META, migrate, ORIGIN, OTHER_KEY } from "./helpers";
import { limiters } from "./limiter-standin";

const APP = "https://app.speck.page";
const BODY = { error: { code: "limit_reached", message: RATE_LIMITED_MESSAGE } };

beforeAll(migrate);

type Limited = typeof env & ReturnType<typeof limiters>;
const limitedEnv = (): Limited => ({ ...env, ...limiters() });

const send = (e: Limited, url: string, init: RequestInit = {}, address: string | null = "192.0.2.1") => {
  const request = new Request(url, { redirect: "manual", ...init });
  if (address !== null) request.headers.set("cf-connecting-ip", address);
  return worker.fetch(request as never, e);
};
const whoami = (e: Limited, key: string | null, address?: string) => send(e, `${ORIGIN}/v1/whoami`, { headers: headers(key) }, address);
const mcp = (e: Limited, key: string, body: unknown, base = ORIGIN) =>
  send(e, `${base}/mcp`, { method: "POST", headers: headers(key, { "Content-Type": "application/json", Accept: "application/json, text/event-stream" }), body: JSON.stringify(body) });
const listTools = { jsonrpc: "2.0", id: 1, method: "tools/list", params: {} };

/** Sends `n` requests, all of which must be let through. */
async function allowed(n: number, request: () => Response | Promise<Response>) {
  for (let i = 0; i < n; i++) {
    const response = await request();
    if (response.status !== 200) expect(response.status, `request ${i + 1}`).toBe(200);
    await response.body?.cancel();
  }
}
async function expectLimited(response: Response, retryAfter: number) {
  expect(response.status).toBe(429);
  expect(response.headers.get("retry-after")).toBe(String(retryAfter));
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(await response.json()).toEqual(BODY);
}

const account = async () => {
  const response = await send(limitedEnv(), `${ORIGIN}/v1/accounts`, { method: "POST", headers: headers("founder-test-key", { "Content-Type": "application/json" }), body: "{}" });
  return (await response.json()) as { accountId: string; keyId: string; key: string };
};

async function session() {
  const { accountId } = await account();
  const githubId = 990_000 + Math.floor(Math.random() * 9000);
  await env.DB.prepare("UPDATE accounts SET github_id = ?, github_login = 'someone' WHERE id = ?").bind(githubId, accountId).run();
  const ctx = { principal: null, store: artifactStore(env), now: new Date() };
  const signed = await signIn({ provider: "github", subject: String(githubId), name: "someone" }, ctx);
  if (!signed.ok) throw new Error("sign-in");
  expect((await readSession({ token: signed.value.token }, ctx)).ok).toBe(true);
  return signed.value.token;
}

/** An access token of an allowed agent, made with the library's helpers as oauth.test.ts does. */
async function agentToken(accountId: string) {
  const api = authorizationServer(env).getOAuthApi(env);
  const redirect = "http://127.0.0.1:8123/callback";
  const { clientId } = await api.createClient({ redirectUris: [redirect], clientName: "c", tokenEndpointAuthMethod: "none" });
  const b64url = (bytes: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(32)).buffer);
  const challenge = b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
  const authorize = new URL(`${APP}/authorize`);
  for (const [k, v] of Object.entries({ response_type: "code", client_id: clientId, redirect_uri: redirect, state: "s", code_challenge: challenge, code_challenge_method: "S256", resource: `${APP}/mcp` })) authorize.searchParams.set(k, v);
  const { redirectTo } = await api.completeAuthorization({ request: await api.parseAuthRequest(new Request(authorize)), userId: accountId, metadata: {}, scope: [], props: {} });
  const response = await send(limitedEnv(), `${APP}/oauth/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "authorization_code", code: new URL(redirectTo).searchParams.get("code")!, redirect_uri: redirect, client_id: clientId, code_verifier: verifier, resource: `${APP}/mcp` }).toString(),
  });
  return ((await response.json()) as { access_token: string }).access_token;
}

describe("each credential by its own identity, at its number", () => {
  const burst = RATE_LIMITS.LIMIT_KEY_BURST.limit;

  it("a house key, and another key is not limited by it", async () => {
    const e = limitedEnv();
    await allowed(burst, () => whoami(e, KEY));
    await expectLimited(await whoami(e, KEY), 10);
    await allowed(1, () => whoami(e, OTHER_KEY));
    expect([...e.LIMIT_KEY_BURST.counts.keys()]).toEqual(["label:agent:test", "label:agent:other"]);
  });

  it("an account key by its key id, the same count over HTTP, MCP and both hosts, and never by the key itself", async () => {
    const e = limitedEnv();
    const issued = await account();
    await allowed(burst - 2, () => whoami(e, issued.key));
    await allowed(1, () => mcp(e, issued.key, listTools));
    await allowed(1, () => mcp(e, issued.key, listTools, APP));
    await expectLimited(await mcp(e, issued.key, listTools), 10);
    await expectLimited(await send(e, `${APP}/v1/whoami`, { headers: headers(issued.key) }), 10);
    expect([...e.LIMIT_KEY_BURST.counts.keys()]).toEqual([`key:${issued.keyId}`]);
  });

  it("an allowed agent by its grant id", async () => {
    const issued = await account();
    const token = await agentToken(issued.accountId);
    const e = limitedEnv();
    await allowed(burst, () => mcp(e, token, listTools, APP));
    await expectLimited(await mcp(e, token, listTools, APP), 10);
    expect([...e.LIMIT_KEY_BURST.counts.keys()]).toEqual([expect.stringMatching(/^agent:[A-Za-z0-9_-]{16}$/)]);
    await allowed(1, () => whoami(e, issued.key));
  });

  it("a session by a hash of its cookie: the app's routes answer in their own shape, a screen in a plain sentence", async () => {
    const [mine, other] = [await session(), await session()];
    const e = limitedEnv();
    const app = (token: string, path = "/_api/session") => send(e, APP + path, { headers: { Cookie: `__Host-session=${token}` } });
    await allowed(RATE_LIMITS.LIMIT_SESSION_BURST.limit, () => app(mine));
    await expectLimited(await app(mine), 10);
    const screen = await app(mine, "/pages");
    expect(screen.status).toBe(429);
    expect(screen.headers.get("retry-after")).toBe("10");
    expect(await screen.text()).toContain("<h1>Too many requests</h1>");
    await allowed(1, () => app(other));
    expect([...e.LIMIT_SESSION_BURST.counts.keys()].join()).not.toContain(mine);
  });

  it("the long window stops what never bursts past the short one", async () => {
    const e = limitedEnv();
    for (let left = RATE_LIMITS.LIMIT_KEY_SUSTAINED.limit; left > 0; left -= burst) {
      e.LIMIT_KEY_BURST.reset();
      await allowed(Math.min(left, burst), () => whoami(e, KEY));
    }
    e.LIMIT_KEY_BURST.reset();
    await expectLimited(await whoami(e, KEY), 60);
  });
});

describe("a limited request does no work", () => {
  const publish = (e: Limited) =>
    send(e, `${ORIGIN}/v1/artifacts`, { method: "POST", headers: headers(KEY, { "Content-Type": "application/json" }), body: JSON.stringify({ title: "t", html: `<!doctype html>${META}<p>x</p>` }) });
  const pages = async () => (await env.DB.prepare("SELECT COUNT(*) AS n FROM artifacts").first<{ n: number }>())!.n;

  it("publishes nothing over HTTP or MCP, and both say the same", async () => {
    const e = limitedEnv();
    await allowed(RATE_LIMITS.LIMIT_KEY_BURST.limit, () => whoami(e, KEY));
    const before = await pages();
    await expectLimited(await publish(e), 10);
    await expectLimited(await mcp(e, KEY, { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "publish_artifact", arguments: { title: "t", html: `<!doctype html>${META}<p>x</p>` } } }), 10);
    expect(await pages()).toBe(before);
  });

  it("counts each message of a JSON-RPC batch, and refuses a batch over the most", async () => {
    const e = limitedEnv();
    const batch = (n: number) => Array.from({ length: n }, (_, i) => ({ ...listTools, id: i + 1 }));
    await (await mcp(e, KEY, batch(4))).body?.cancel();
    expect(e.LIMIT_KEY_BURST.counts.get("label:agent:test")).toBe(4);
    const tooMany = await mcp(e, KEY, batch(11));
    expect(tooMany.status).toBe(400);
    expect((await tooMany.json<any>()).error.code).toBe("invalid_request");
  });
});

describe("callers with no valid credential, by client address", () => {
  const WRONG = "w".repeat(64);
  const guesses = RATE_LIMITS.LIMIT_GUESS.limit;

  it("past the limit a wrong key and a right one get the same answer, with no lookup, and another address is not touched", async () => {
    const e = limitedEnv();
    for (let i = 0; i < guesses; i++) expect((await whoami(e, WRONG)).status).toBe(401);
    await expectLimited(await whoami(e, WRONG), 60);
    const lookups = vi.spyOn(env.DB, "prepare");
    const [wrong, right] = [await whoami(e, "x".repeat(64)), await whoami(e, KEY)];
    expect(lookups).not.toHaveBeenCalled();
    lookups.mockRestore();
    expect([wrong.status, right.status]).toEqual([429, 429]);
    expect(await right.json()).toEqual(await wrong.json());
    await allowed(1, () => whoami(e, KEY, "198.51.100.7"));
  });

  it("a cookie that is no session is a guess too", async () => {
    const e = limitedEnv();
    const app = () => send(e, `${APP}/_api/session`, { headers: { Cookie: `__Host-session=${"a".repeat(64)}` } });
    for (let i = 0; i < guesses; i++) expect((await app()).status).toBe(401);
    await expectLimited(await app(), 60);
  });

  it("sign-in, invite and token requests are counted however they end", async () => {
    for (const [method, path] of [["GET", "/auth/github"], ["GET", `/invite/${"a".repeat(43)}`], ["POST", "/oauth/token"]] as const) {
      const e = limitedEnv();
      const ask = () => send(e, APP + path, { method });
      for (let i = 0; i < RATE_LIMITS.LIMIT_SIGN_IN.limit; i++) expect((await ask()).status).not.toBe(429);
      const limited = await ask();
      expect(limited.status, path).toBe(429);
      expect(limited.headers.get("retry-after")).toBe("60");
    }
  });
});

describe("when counting fails, or its window is over (T-0244)", () => {
  const WRONG = "w".repeat(64);
  it.each([
    ["throws", (): Promise<never> => { throw new Error("no counter"); }],
    ["rejects", () => Promise.reject(new Error("no counter"))],
  ])("a binding that %s refuses nobody", async (_how, fail) => {
    const token = await session();
    const e = limitedEnv();
    let asked = 0;
    for (const name of Object.keys(RATE_LIMITS) as (keyof typeof RATE_LIMITS)[]) e[name].limit = () => (asked++, fail());
    expect((await whoami(e, KEY)).status).toBe(200);
    expect((await whoami(e, WRONG)).status).toBe(401);
    expect((await send(e, `${APP}/_api/session`, { headers: { Cookie: `__Host-session=${token}` } })).status).toBe(200);
    expect((await send(e, `${APP}/auth/github`)).status).not.toBe(429);
    expect(asked).toBeGreaterThanOrEqual(6);
  });

  it("a blocked address is let in again after the window, and not before", async () => {
    const e = limitedEnv();
    const start = Date.now();
    const clock = vi.spyOn(Date, "now").mockReturnValue(start);
    try {
      for (let i = 0; i < RATE_LIMITS.LIMIT_GUESS.limit; i++) await (await whoami(e, WRONG)).body?.cancel();
      await expectLimited(await whoami(e, WRONG), 60);
      e.LIMIT_GUESS.reset();
      clock.mockReturnValue(start + 59_000);
      await expectLimited(await whoami(e, KEY), 1);
      clock.mockReturnValue(start + 60_000);
      expect((await whoami(e, KEY)).status).toBe(200);
    } finally {
      clock.mockRestore();
    }
  });
});

describe("the configs", () => {
  it("declare each limit at the core's number, each in a namespace of its own", () => {
    const api = JSON.parse(apiConfig).ratelimits as { name: string; namespace_id: string; simple: unknown }[];
    const view = JSON.parse(viewConfig).ratelimits as typeof api;
    expect(Object.fromEntries(api.map((r) => [r.name, r.simple]))).toEqual(RATE_LIMITS);
    expect(view.map((r) => [r.name, r.simple])).toEqual([["LIMIT_GUESS", RATE_LIMITS.LIMIT_GUESS]]);
    expect(new Set([...api, ...view].map((r) => r.namespace_id)).size).toBe(api.length + view.length);
  });
});
