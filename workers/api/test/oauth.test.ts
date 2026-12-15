// OAuth for connectors, the resource side, behind the flag spectral-oauth-connectors (T-0070, R-0011). A grant and its
// token are made with the library's own helpers, as the Allow page will, and then used at the real routes. One group
// of tests per line of the task's threat model.
import { authenticate } from "@spectral/core";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../src/index";
import { resetFlags } from "../src/flags";
import { authorizationServer } from "../src/oauth";
import { ORIGIN, env as baseEnv, headers, META, migrate } from "./helpers";

const APP = "https://app.speck.page";
const RESOURCE = `${APP}/mcp`;
const METADATA = `${APP}/.well-known/oauth-protected-resource/mcp`;
const FOUNDER = "founder-test-key";
const REDIRECT = "http://127.0.0.1:8123/callback";
const FLAG = "spectral-oauth-connectors";
const page = (title: string) => ({ title, html: `<!doctype html>${META}<p>${title}</p>` });

let oauthOn: boolean;
beforeAll(migrate);
beforeEach(() => {
  resetFlags();
  oauthOn = true;
  // Every flag is on, OAuth for connectors as the test says.
  vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
    const body = JSON.parse(init!.body as string);
    return Response.json({
      flags: Object.fromEntries(body.flag_keys_to_evaluate.map((k: string) => [k, { enabled: k === FLAG ? oauthOn : k !== "spectral-profiles" }])),
      errorsWhileComputingFlags: false,
    });
  });
});
afterEach(() => vi.restoreAllMocks());

/** The real bindings, or the same with a KV namespace that counts what is done to it (and may fail). */
function withKv(fail = false) {
  const operations: string[] = [];
  const kv = baseEnv.OAUTH_KV!;
  const watched = new Proxy(kv, {
    get(target, name) {
      const value = Reflect.get(target, name) as unknown;
      if (typeof value !== "function") return value;
      return (...args: unknown[]) => {
        operations.push(String(name));
        if (fail) throw new Error("KV is not answering");
        return (value as (...a: unknown[]) => unknown).apply(target, args);
      };
    },
  });
  return { env: { ...baseEnv, OAUTH_KV: watched } as typeof baseEnv, operations };
}

const send = (url: string, init: RequestInit = {}, e: typeof baseEnv = baseEnv) =>
  worker.fetch(new Request(url, { redirect: "manual", ...init }) as never, e);

function mcpRequest(base: string, bearer: string | null, method: string, params: unknown, extra: Record<string, string> = {}) {
  return {
    method: "POST",
    headers: headers(bearer, { "Content-Type": "application/json", Accept: "application/json, text/event-stream", ...extra }),
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  } satisfies RequestInit;
}
/** One MCP request: the HTTP answer, and what the JSON-RPC message in it says. */
async function mcp(base: string, bearer: string | null, method: string, params: unknown, extra: Record<string, string> = {}, e = baseEnv) {
  const response = await send(`${base}/mcp`, mcpRequest(base, bearer, method, params, extra), e);
  const text = await response.text();
  let message: any;
  try {
    message = JSON.parse(text.startsWith("{") ? text : /^data: ([^\r\n]*)/m.exec(text)?.[1] ?? "null");
  } catch {
    message = null;
  }
  return { response, text, message };
}
const tool = (base: string, bearer: string | null, name: string, args: unknown, extra: Record<string, string> = {}, e = baseEnv) =>
  mcp(base, bearer, "tools/call", { name, arguments: args }, extra, e);
/** What a tool says: its structured content, and whether it is an error. */
const said = (r: Awaited<ReturnType<typeof mcp>>) => ({ status: r.response.status, error: r.message?.result?.isError, body: r.message?.result?.structuredContent });
const isUnauthorizedResult = (r: Awaited<ReturnType<typeof mcp>>) =>
  r.response.status === 200 && r.message?.result?.isError === true && r.message.result.structuredContent?.error?.code === "unauthorized";

interface Issued { accountId: string; keyId: string; key: string }
async function makeAccount(): Promise<Issued> {
  const response = await send(`${ORIGIN}/v1/accounts`, { method: "POST", headers: headers(FOUNDER, { "Content-Type": "application/json" }), body: "{}" });
  expect(response.status).toBe(201);
  return (await response.json()) as Issued;
}

const b64url = (bytes: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
/**
 * What the Allow page will do, with the library's own helpers: parse the request, complete the authorization for the
 * account, and have the client exchange its code at /oauth/token. Returns the tokens and the grant's id.
 */
async function allow(accountId: string, e = baseEnv) {
  const api = authorizationServer(e).getOAuthApi(e);
  // A client the application registers itself (the library makes up its id); a public one, as Claude's are.
  const { clientId } = await api.createClient({ redirectUris: [REDIRECT], clientName: "Test client", tokenEndpointAuthMethod: "none" });
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(32)).buffer);
  const challenge = b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
  const authorize = new URL(`${APP}/authorize`);
  for (const [k, v] of Object.entries({ response_type: "code", client_id: clientId, redirect_uri: REDIRECT, state: "s1", code_challenge: challenge, code_challenge_method: "S256", resource: RESOURCE })) {
    authorize.searchParams.set(k, v);
  }
  const request = await api.parseAuthRequest(new Request(authorize));
  const { redirectTo } = await api.completeAuthorization({ request, userId: accountId, metadata: {}, scope: [], props: {} });
  const code = new URL(redirectTo).searchParams.get("code")!;
  const token = await send(`${APP}/oauth/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: REDIRECT, client_id: clientId, code_verifier: verifier, resource: RESOURCE }).toString(),
  }, e);
  expect(token.status, await token.clone().text()).toBe(200);
  const body = (await token.json()) as { access_token: string; refresh_token: string; token_type: string; expires_in: number };
  const grants = await api.listUserGrants(accountId);
  return { ...body, clientId, grantId: grants.items.at(-1)!.id, api };
}

const publishVia = (bearer: string, title: string, base = APP) => tool(base, bearer, "publish_artifact", page(title));
const listTitles = async (key: string) =>
  ((await (await send(`${ORIGIN}/v1/artifacts`, { headers: headers(key) })).json()) as any).artifacts.map((a: any) => a.title) as string[];
const setSuspended = (id: string, suspend: boolean) =>
  send(`${ORIGIN}/v1/accounts/${id}/${suspend ? "suspend" : "restore"}`, { method: "POST", headers: headers(FOUNDER, { "Content-Type": "application/json" }), body: "{}" });

describe("a token is the caller its account's key is, at /mcp on the app's host", () => {
  it("publishes a page that then appears in that account's list, and whoami says oauth", async () => {
    const account = await makeAccount();
    const grant = await allow(account.accountId);
    expect(grant.token_type.toLowerCase()).toBe("bearer");
    expect(grant.expires_in).toBe(3600);
    expect(grant.refresh_token).toBeTruthy();

    const published = await publishVia(grant.access_token, "by token");
    expect(said(published).error, published.text).toBe(false);
    expect(said(published).body.viewUrl).toMatch(/^https:\/\/speck\.page\/a\//);
    // The account's own key sees the page, and the token sees it too.
    expect(await listTitles(account.key)).toEqual(["by token"]);
    const listed = await tool(APP, grant.access_token, "list_artifacts", {});
    expect(said(listed).body.artifacts.map((a: any) => a.title)).toEqual(["by token"]);

    const who = await tool(APP, grant.access_token, "whoami", {});
    expect(said(who).body).toEqual({ label: `user:${account.accountId}`, via: "oauth" });
    // O3: the Allow lasts 30 days from now and moves on with each refresh.
    const [stored] = (await grant.api.listUserGrants(account.accountId)).items;
    // The library stamps the two times a moment apart, so a second may tick over between them.
    const lasts = stored!.expiresAt! - stored!.createdAt;
    expect([30 * 24 * 3600, 30 * 24 * 3600 + 1]).toContain(lasts);
    expect(stored!.scope).toEqual([]);
    // The key says what it said before.
    expect(said(await tool(APP, account.key, "whoami", {})).body).toEqual({ label: `user:${account.accountId}`, via: "account-key" });
  });

  it("refreshes with a rotating refresh token, and the new access token works at /mcp", async () => {
    const account = await makeAccount();
    const grant = await allow(account.accountId);
    const refresh = (token: string) =>
      send(`${APP}/oauth/token`, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: token, client_id: grant.clientId }).toString(),
      });
    const renewed = await refresh(grant.refresh_token);
    expect(renewed.status).toBe(200);
    const next = (await renewed.json()) as { access_token: string; refresh_token: string };
    expect(next.refresh_token).not.toBe(grant.refresh_token);
    expect(said(await tool(APP, next.access_token, "whoami", {})).body.via).toBe("oauth");
    expect((await refresh(next.refresh_token)).status).toBe(200);
  });

  it("is never more than the account's key: no founder tools, nothing of another account's, no house pages", async () => {
    const mine = await makeAccount();
    const other = await makeAccount();
    const grant = await allow(mine.accountId);
    const theirs = await tool(ORIGIN, other.key, "publish_artifact", page("theirs"));
    const artifactId = said(theirs).body.artifactId as string;

    // The founder's tools answer as for any non-founder key: no such route.
    for (const [name, args] of [["create_account", {}], ["suspend_account", { accountId: other.accountId }], ["list_artifacts", { all: true }]] as const) {
      const r = await tool(APP, grant.access_token, name, args);
      const viaKey = await tool(APP, mine.key, name, args);
      expect(said(r), name).toEqual(said(viaKey));
      expect(said(r).error, name).toBe(true);
    }
    // Another account's page: the same refusal a key gets.
    const read = said(await tool(APP, grant.access_token, "get_artifact", { artifactId }));
    expect(read).toEqual(said(await tool(APP, mine.key, "get_artifact", { artifactId })));
    expect(read.error).toBe(true);
    const down = said(await tool(APP, grant.access_token, "take_down_artifact", { artifactId }));
    expect(down.error).toBe(true);
    expect(down).toEqual(said(await tool(APP, mine.key, "take_down_artifact", { artifactId })));
  });

  it("counts the account's limits like the key's", async () => {
    const account = await makeAccount();
    await baseEnv.DB.prepare("UPDATE accounts SET limit_pages = 1 WHERE id = ?").bind(account.accountId).run();
    const grant = await allow(account.accountId);
    expect(said(await publishVia(grant.access_token, "one")).error).toBe(false);
    const second = said(await publishVia(grant.access_token, "two"));
    expect(second.error).toBe(true);
    expect(second.body.error.code).toBe("limit_reached");
    // The key is held to the same count.
    expect(said(await tool(APP, account.key, "publish_artifact", page("three"))).body.error.code).toBe("limit_reached");
  });

  it("gives other flags the same distinct id as the key does", async () => {
    const account = await makeAccount();
    const grant = await allow(account.accountId);
    const asked: string[] = [];
    vi.mocked(globalThis.fetch).mockImplementation(async (_url, init) => {
      const body = JSON.parse(init!.body as string);
      if (!body.flag_keys_to_evaluate.includes(FLAG)) asked.push(body.distinct_id);
      return Response.json({
        flags: Object.fromEntries(body.flag_keys_to_evaluate.map((k: string) => [k, { enabled: true }])),
        errorsWhileComputingFlags: false,
      });
    });
    const published = await publishVia(grant.access_token, "flagged");
    const artifactId = said(published).body.artifactId as string;
    await tool(APP, grant.access_token, "revise_artifact", { artifactId, baseVersion: 1, html: page("v2").html });
    expect(asked.length).toBeGreaterThan(0);
    expect(new Set(asked)).toEqual(new Set([`user:${account.accountId}`]));
  });
});

describe("where a token works, and where it is refused as an unknown key", () => {
  it("is refused at /v1 on both hosts, and at /mcp on the workers.dev host, exactly as an unknown key is", async () => {
    const account = await makeAccount();
    const grant = await allow(account.accountId);
    const unknown = "a:b:c";
    for (const base of [APP, ORIGIN]) {
      for (const path of ["/v1/whoami", "/v1/artifacts"]) {
        const real = await send(`${base}${path}`, { headers: headers(grant.access_token) });
        const nonsense = await send(`${base}${path}`, { headers: headers(unknown) });
        expect([real.status, await real.text(), real.headers.get("www-authenticate")], `${base}${path}`).toEqual([
          nonsense.status, await nonsense.text(), nonsense.headers.get("www-authenticate"),
        ]);
        expect(real.status).toBe(401);
      }
      const publish = await send(`${base}/v1/artifacts`, { method: "POST", headers: headers(grant.access_token, { "Content-Type": "application/json" }), body: JSON.stringify(page("no")) });
      expect(publish.status).toBe(401);
    }
    // At /mcp on the workers.dev host: the unauthorized result a missing key gets, never a 500, with no challenge.
    const dev = await tool(ORIGIN, grant.access_token, "publish_artifact", page("no"));
    expect(isUnauthorizedResult(dev)).toBe(true);
    expect(dev.response.headers.get("www-authenticate")).toBeNull();
    expect(await listTitles(account.key)).toEqual([]);
  });

  it("is refused from a request with Origin or Sec-Fetch-Site, as a key is", async () => {
    const account = await makeAccount();
    const grant = await allow(account.accountId);
    for (const extra of <Array<Record<string, string>>>[{ Origin: "https://evil.example" }, { Origin: APP }, { "Sec-Fetch-Site": "cross-site" }, { "Sec-Fetch-Site": "same-origin" }]) {
      const r = await tool(APP, grant.access_token, "publish_artifact", page("no"), extra);
      expect(r.response.status, JSON.stringify(extra)).toBe(401);
      const key = await tool(APP, account.key, "publish_artifact", page("no"), extra);
      expect(key.response.status).toBe(401);
    }
    expect(await listTitles(account.key)).toEqual([]);
  });

  it("is refused at once once the account is suspended, and accepted again after a restore", async () => {
    const account = await makeAccount();
    const grant = await allow(account.accountId);
    expect(said(await publishVia(grant.access_token, "before")).error).toBe(false);
    expect((await setSuspended(account.accountId, true)).status).toBe(200);
    const refused = await publishVia(grant.access_token, "during");
    expect(refused.response.status).toBe(401);
    expect(refused.response.headers.get("www-authenticate")).toBe(`Bearer resource_metadata="${METADATA}"`);
    expect((await setSuspended(account.accountId, false)).status).toBe(200);
    expect(said(await publishVia(grant.access_token, "after")).error).toBe(false);
    expect(await listTitles(account.key)).toEqual(["after", "before"]);
  });

  it("is refused after the grant is revoked", async () => {
    const account = await makeAccount();
    const grant = await allow(account.accountId);
    expect(said(await publishVia(grant.access_token, "before")).error).toBe(false);
    await grant.api.revokeGrant(grant.grantId, account.accountId);
    expect((await publishVia(grant.access_token, "after")).response.status).toBe(401);
    // The refresh token is dead too.
    const refresh = await send(`${APP}/oauth/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: grant.refresh_token, client_id: grant.clientId }).toString(),
    });
    expect(refresh.status).toBe(400);
    expect(((await refresh.json()) as any).error).toBe("invalid_grant");
    expect(await listTitles(account.key)).toEqual(["before"]);
  });

  it("is refused with the flag off, and the page it published stays", async () => {
    const account = await makeAccount();
    const grant = await allow(account.accountId);
    expect(said(await publishVia(grant.access_token, "on")).error).toBe(false);
    oauthOn = false;
    resetFlags();
    const off = await publishVia(grant.access_token, "off");
    expect(isUnauthorizedResult(off)).toBe(true);
    expect(await listTitles(account.key)).toEqual(["on"]);
  });

  it("refuses what only looks like a token, without an error and without a reason", async () => {
    const account = await makeAccount();
    const grant = await allow(account.accountId);
    const [user, grantId, secret] = grant.access_token.split(":");
    const looks = [
      "x:y:z", ":::", "a:b", `${user}:${grantId}`, `${user}:${grantId}:`, `${user}:${grantId}:${secret}x`, `${user}:${grantId}:${"A".repeat(secret!.length)}`,
      `${(await makeAccount()).accountId}:${grantId}:${secret}`, "founder:founder:founder", `${grant.access_token}:extra`, `user:${account.accountId}`, "sha256:" + "0".repeat(64),
    ];
    const answers = new Set<string>();
    for (const value of looks) {
      const r = await publishVia(value, "no");
      expect(r.response.status, value).toBe(401);
      answers.add(r.text);
      expect(r.text).not.toContain(secret!);
    }
    expect(answers.size).toBe(1);
    // A token for another resource, from the same server: the library cannot make one (its resource list is ours), so
    // a token of another deployment is just another unknown value, as above.
    expect(await listTitles(account.key)).toEqual([]);
  });

  it("is refused, never a 500, when KV does not answer, and keys do not notice", async () => {
    const account = await makeAccount();
    const grant = await allow(account.accountId);
    const down = withKv(true);
    const r = await tool(APP, grant.access_token, "publish_artifact", page("no"), {}, down.env);
    expect(r.response.status).toBe(401);
    expect(down.operations.length).toBeGreaterThan(0);
    // A key never touches KV: the same namespace failing changes nothing for it, on either host.
    const key = withKv(true);
    for (const base of [APP, ORIGIN]) expect(said(await tool(base, account.key, "whoami", {}, {}, key.env)).body.via).toBe("account-key");
    expect((await send(`${APP}/v1/whoami`, { headers: headers(account.key) }, key.env)).status).toBe(200);
    expect(key.operations).toEqual([]);
  });
});

describe("the 401 that starts a connector's sign-in", () => {
  it("answers /mcp on the app's host with no credential or a refused one, and nothing else changes", async () => {
    const account = await makeAccount();
    const challenge = `Bearer resource_metadata="${METADATA}"`;
    for (const bearer of [null, "x:y:z", "nonsense", "a".repeat(40)]) {
      const r = await tool(APP, bearer, "publish_artifact", page("no"));
      expect(r.response.status, String(bearer)).toBe(401);
      expect(r.response.headers.get("www-authenticate")).toBe(challenge);
      expect(r.response.headers.get("cache-control")).toBe("no-store");
      expect(r.response.headers.get("set-cookie")).toBeNull();
      expect(((JSON.parse(r.text)) as any).error.code).toBe("unauthorized");
    }
    // Discovery without a credential is the first thing a connector does.
    expect((await mcp(APP, null, "initialize", { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "c", version: "1" } })).response.status).toBe(401);
    // A key: no challenge, and a page.
    const ok = await tool(APP, account.key, "publish_artifact", page("by key"));
    expect(ok.response.status).toBe(200);
    expect(ok.response.headers.get("www-authenticate")).toBeNull();
    expect(said(ok).error).toBe(false);
    // The workers.dev host keeps answering as it did: 200, an unauthorized result, no header.
    for (const bearer of [null, "x:y:z", "nonsense"]) {
      const r = await tool(ORIGIN, bearer, "publish_artifact", page("no"));
      expect(isUnauthorizedResult(r), String(bearer)).toBe(true);
      expect(r.response.headers.get("www-authenticate")).toBeNull();
    }
  });

  it("is not asked at all when the caller is known: a key costs no PostHog call for it", async () => {
    const account = await makeAccount();
    const asked: string[][] = [];
    vi.mocked(globalThis.fetch).mockImplementation(async (_url, init) => {
      const body = JSON.parse(init!.body as string);
      asked.push(body.flag_keys_to_evaluate);
      return Response.json({ flags: Object.fromEntries(body.flag_keys_to_evaluate.map((k: string) => [k, { enabled: true }])), errorsWhileComputingFlags: false });
    });
    await tool(APP, account.key, "whoami", {});
    await tool(ORIGIN, "x:y:z", "whoami", {});
    await send(`${APP}/v1/whoami`, { headers: headers("x:y:z") });
    expect(asked.flat()).not.toContain(FLAG);
    // And a request with no credential asks once, then not again while the answer is fresh.
    await tool(APP, null, "whoami", {});
    await tool(APP, null, "whoami", {});
    await send(`${APP}/.well-known/oauth-authorization-server`);
    expect(asked.flat().filter((k) => k === FLAG)).toEqual([FLAG]);
  });
});

describe("what the metadata says", () => {
  it("serves the authorization server's metadata: S256, client metadata documents, no registration endpoint", async () => {
    const response = await send(`${APP}/.well-known/oauth-authorization-server`);
    expect(response.status).toBe(200);
    const doc = (await response.json()) as Record<string, any>;
    expect(doc.issuer).toBe(APP);
    expect(doc.authorization_endpoint).toBe(`${APP}/authorize`);
    expect(doc.token_endpoint).toBe(`${APP}/oauth/token`);
    expect(doc.code_challenge_methods_supported).toEqual(["S256"]);
    expect(doc.client_id_metadata_document_supported).toBe(true);
    expect(doc.token_endpoint_auth_methods_supported).toContain("none");
    expect(doc.protected_resources).toEqual([RESOURCE]);
    expect(doc.response_types_supported).toEqual(["code"]);
    expect(doc.grant_types_supported).toEqual(expect.arrayContaining(["authorization_code", "refresh_token"]));
    expect(doc.grant_types_supported).toHaveLength(2);
    expect(Object.keys(doc)).not.toContain("registration_endpoint");
  });

  it("serves the protected resource's metadata itself: this resource, our issuer first", async () => {
    const response = await send(METADATA);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("application/json");
    expect(await response.json()).toEqual({ resource: RESOURCE, authorization_servers: [APP], bearer_methods_supported: ["header"] });
    expect((await send(METADATA, { method: "HEAD" })).status).toBe(200);
    expect((await send(METADATA, { method: "POST" })).status).toBe(405);
    // Nowhere else: not another path, not another host.
    expect((await send(`${APP}/.well-known/oauth-protected-resource`)).status).toBe(404);
    expect((await send(`${ORIGIN}/.well-known/oauth-protected-resource/mcp`)).status).toBe(404);
    expect((await send(`${ORIGIN}/.well-known/oauth-authorization-server`)).status).toBe(404);
    expect((await send(`${ORIGIN}/oauth/token`, { method: "POST" })).status).toBe(404);
  });

  // T-0072 built the Allow page: /authorize is no longer a placeholder. What stays true of this older test: a request
  // for a client nobody knows redirects nowhere and sets nothing (the Allow page itself is tested in allow.test.ts).
  it("answers /authorize for an unknown client with our error page, redirects nowhere and sets nothing; the workers.dev host has none", async () => {
    const response = await send(`${APP}/authorize?response_type=code&client_id=anything&redirect_uri=${encodeURIComponent(REDIRECT)}&state=x`, { headers: { "Sec-Fetch-Site": "same-origin" } });
    expect(response.status).toBe(400);
    expect(await response.text()).toContain("This cannot be allowed");
    expect(response.headers.get("location")).toBeNull();
    expect(response.headers.get("set-cookie")).toBeNull();
    expect((await send(`${APP}/authorize`, { method: "POST", body: "x=y", headers: { "Content-Type": "application/x-www-form-urlencoded" } })).status).toBe(403);
    expect((await send(`${ORIGIN}/authorize`)).status).toBe(404);
  });
});

describe("what a stranger can and cannot make the Worker do", () => {
  it("refuses a signed assertion before the library, writes nothing, and answers nonsense with an OAuth error only", async () => {
    const watched = withKv();
    const post = (body: string, type = "application/x-www-form-urlencoded") =>
      send(`${APP}/oauth/token`, { method: "POST", headers: { "Content-Type": type }, body }, watched.env);
    for (const body of [
      "grant_type=authorization_code&client_id=https%3A%2F%2Fevil.example%2Fclient&client_assertion_type=urn%3Aietf%3Aparams%3Aoauth%3Aclient-assertion-type%3Ajwt-bearer&client_assertion=a.b.c",
      "client_assertion=a.b.c",
      "client_assertion_type=x",
      "client%5Fassertion=a.b.c&grant_type=refresh_token",
    ]) {
      const r = await post(body);
      expect(r.status, body).toBe(400);
      expect(await r.json()).toEqual({ error: "invalid_request", error_description: "Client authentication by assertion is not supported" });
      expect(r.headers.get("cache-control")).toBe("no-store");
    }
    expect((await post("x".repeat(20_000))).status).toBe(400);
    // Nonsense that gets to the library: an OAuth error, nothing else.
    for (const [body, type] of [["", "application/x-www-form-urlencoded"], ["grant_type=password", "application/x-www-form-urlencoded"], ["{}", "application/json"], ["grant_type=authorization_code&code=x&client_id=nobody", "application/x-www-form-urlencoded"]] as const) {
      const r = await post(body, type);
      expect(r.status, body).toBeGreaterThanOrEqual(400);
      expect(r.status).toBeLessThan(500);
      expect(Object.keys((await r.json()) as object).sort()).toEqual(["error", "error_description"]);
      expect(r.headers.get("set-cookie")).toBeNull();
    }
    expect((await send(`${APP}/oauth/token`, { method: "GET" }, watched.env)).status).toBe(405);
    // The metadata, the challenge and /authorize write nothing.
    await send(`${APP}/.well-known/oauth-authorization-server`, {}, watched.env);
    await send(METADATA, {}, watched.env);
    await send(`${APP}/authorize?client_id=https://evil.example/c`, {}, watched.env);
    await tool(APP, "x:y:z", "whoami", {}, {}, watched.env);
    expect(watched.operations.filter((o) => o !== "get" && o !== "list")).toEqual([]);
  });

  it("does not register clients: there is no registration endpoint, on any address it might be at", async () => {
    for (const path of ["/oauth/register", "/register", "/oauth/token/register"]) {
      const r = await send(`${APP}${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ redirect_uris: ["https://evil.example/cb"] }) });
      expect(r.status, path).toBe(404);
    }
  });

  it("never repeats what a client sent: a bad code, token or grant id is not in the answer", async () => {
    const secret = "S3cretCodeValue1234567890";
    const r = await send(`${APP}/oauth/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "authorization_code", code: secret, client_id: "nobody", redirect_uri: REDIRECT, code_verifier: secret }).toString(),
    });
    expect(r.status).toBeGreaterThanOrEqual(400);
    expect(await r.text()).not.toContain(secret);
    const bad = await publishVia(`${secret}:${secret}:${secret}`, "x");
    expect(bad.text).not.toContain(secret);
    expect(JSON.stringify([...bad.response.headers])).not.toContain(secret);
  });
});

describe("with the flag off, the product is what it was, and KV is never read", () => {
  it("answers the new paths as unknown routes, /mcp as before, a colon as an unknown key, and touches no KV", async () => {
    oauthOn = false;
    const account = await makeAccount();
    const watched = withKv();
    const unknownPage = await send(`${APP}/nothing-here`, {}, watched.env);
    const unknownText = await unknownPage.text();
    for (const [path, init] of [
      ["/.well-known/oauth-authorization-server", {}],
      ["/.well-known/oauth-protected-resource/mcp", {}],
      ["/oauth/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: "grant_type=authorization_code" }],
      ["/oauth/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: "client_assertion=a.b.c" }],
      ["/authorize?client_id=x", {}],
    ] as const) {
      const r = await send(`${APP}${path}`, init, watched.env);
      expect([r.status, await r.text()], path).toEqual([unknownPage.status, unknownText]);
    }
    // /mcp: no credential or a refused one is 200 with an unauthorized result, as today; a colon is an unknown key.
    for (const bearer of [null, "x:y:z", "nonsense", "u:g:s"]) {
      const r = await tool(APP, bearer, "publish_artifact", page("no"), {}, watched.env);
      expect(isUnauthorizedResult(r), String(bearer)).toBe(true);
      expect(r.response.headers.get("www-authenticate")).toBeNull();
    }
    expect((await mcp(APP, null, "tools/list", {}, {}, watched.env)).response.status).toBe(200);
    // Keys, at both hosts, /mcp and /v1.
    for (const base of [APP, ORIGIN]) {
      expect(said(await tool(base, account.key, "publish_artifact", page(`k ${base}`), {}, watched.env)).error).toBe(false);
      const who = await send(`${base}/v1/whoami`, { headers: headers(account.key) }, watched.env);
      expect(who.status).toBe(200);
      expect((await send(`${base}/v1/whoami`, { headers: headers("x:y:z") }, watched.env)).status).toBe(401);
    }
    expect((await send(`${APP}/`, {}, watched.env)).status).toBe(200);
    expect(watched.operations).toEqual([]);
  });

  it("is off whenever PostHog does not know the flag or does not answer, and does not ask again for every request", async () => {
    let asked = 0;
    vi.mocked(globalThis.fetch).mockImplementation(async (_url, init) => {
      asked++;
      const body = JSON.parse(init!.body as string);
      return Response.json({ flags: Object.fromEntries(body.flag_keys_to_evaluate.filter((k: string) => k !== FLAG).map((k: string) => [k, { enabled: true }])), errorsWhileComputingFlags: false });
    });
    const watched = withKv();
    for (let i = 0; i < 5; i++) {
      expect((await send(`${APP}/.well-known/oauth-authorization-server`, {}, watched.env)).status).toBe(404);
      expect(isUnauthorizedResult(await tool(APP, null, "whoami", {}, {}, watched.env))).toBe(true);
    }
    expect(asked).toBe(1);
    resetFlags();
    vi.mocked(globalThis.fetch).mockRejectedValue(new TypeError("network error"));
    expect((await send(`${APP}/.well-known/oauth-authorization-server`, {}, watched.env)).status).toBe(404);
    expect(watched.operations).toEqual([]);
  });
});

describe("authenticate in the core", () => {
  const account = "0b9c1c3e-1111-4222-8333-444455556666";
  const lookup = (found: { accountId: string; clientId: string } | null, active = true) => ({
    findGrant: async () => found,
    accountIsActive: async () => active,
  });
  it("makes a token the caller user:<account>, and refuses what is not an active account's", async () => {
    expect(await authenticate("a:b:c", {}, undefined, lookup({ accountId: account, clientId: "c" }))).toEqual({ label: `user:${account}`, via: "oauth", account });
    expect(await authenticate("a:b:c", {}, undefined, lookup({ accountId: account, clientId: "c" }, false))).toBeNull();
    expect(await authenticate("a:b:c", {}, undefined, lookup(null))).toBeNull();
    // A grant that names no account of ours (not a UUID) is never a caller, and never "founder" or "e2e".
    for (const accountId of ["founder", "e2e", "", "agent:x", "0b9c1c3e-1111-4222-8333-44445555666"]) {
      expect(await authenticate("a:b:c", {}, undefined, lookup({ accountId, clientId: "c" })), accountId).toBeNull();
    }
    // No lookup given (anywhere a token is not accepted): a colon is an unknown key, even if the value is a held key.
    expect(await authenticate("a:b:c", { KEY_E2E: "a:b:c" })).toBeNull();
    // A key is never sent to the lookup.
    const asked: string[] = [];
    const spy = { findGrant: async (t: string) => (asked.push(t), null), accountIsActive: async () => true };
    expect(await authenticate("k".repeat(40), { KEY_AGENT_A: "k".repeat(40) }, undefined, spy)).toEqual({ label: "agent:a", via: "key-secret" });
    expect(asked).toEqual([]);
  });
});
