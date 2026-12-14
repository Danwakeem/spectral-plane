// ChatGPT proves itself at the token endpoint with a signed assertion (private_key_jwt, RS256) (T-0074). The client is
// a real client metadata document and key set (the library fetches both; the fetch is answered here), the grant is made
// through the real Allow page, and the exchange, a publish and a refresh are the real routes. One group of tests per
// line of the task's threat model.
import { readSession, signIn } from "@spectral/core";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../src/index";
import { resetFlags } from "../src/flags";
import { agentGrants } from "../src/oauth";
import { artifactStore } from "../src/store";
import { env as baseEnv, headers, META, migrate } from "./helpers";

const APP = "https://app.speck.page";
const RESOURCE = `${APP}/mcp`;
const FLAG = "spectral-oauth-connectors";
const CHATGPT = "https://chatgpt.com/oauth/client.json";
const JWKS = "https://chatgpt.com/oauth/jwks.json";
const REDIRECT = "https://chatgpt.com/connector_platform_oauth_redirect";
const ASSERTION_TYPE = "urn:ietf:params:oauth:client-assertion-type:jwt-bearer";
const page = (title: string) => ({ title, html: `<!doctype html>${META}<p>${title}</p>` });

const b64url = (bytes: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
const text64 = (value: unknown) => b64url(new TextEncoder().encode(JSON.stringify(value)));

interface Pair { kid: string; key: CryptoKey; jwk: JsonWebKey }
async function makePair(kid: string): Promise<Pair> {
  const pair = (await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"])) as CryptoKeyPair;
  const jwk = { ...((await crypto.subtle.exportKey("jwk", pair.publicKey)) as JsonWebKey), kid, alg: "RS256", use: "sig" };
  return { kid, key: pair.privateKey, jwk };
}
async function sign(pair: Pair, claims: Record<string, unknown>) {
  const input = `${text64({ alg: "RS256", typ: "JWT", kid: pair.kid })}.${text64(claims)}`;
  const signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", pair.key, new TextEncoder().encode(input));
  return `${input}.${b64url(signature)}`;
}

let chatgptKeys: Pair;
let strangerKeys: Pair;
let oauthOn: boolean;
let documents: Map<string, unknown>;
beforeAll(async () => {
  await migrate();
  chatgptKeys = await makePair("chatgpt-1");
  strangerKeys = await makePair("stranger-1");
});
beforeEach(() => {
  resetFlags();
  oauthOn = true;
  documents = new Map();
  documents.set(CHATGPT, clientDocument(CHATGPT, JWKS));
  documents.set(JWKS, { keys: [chatgptKeys.jwk] });
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    if (url.startsWith("https://us.i.posthog.com/flags")) {
      const body = JSON.parse(init!.body as string);
      return Response.json({
        flags: Object.fromEntries(body.flag_keys_to_evaluate.map((k: string) => [k, { enabled: k === FLAG ? oauthOn : true }])),
        errorsWhileComputingFlags: false,
      });
    }
    if (documents.has(url)) return Response.json(documents.get(url));
    return new Response("no network in tests", { status: 599 });
  });
});
afterEach(() => vi.restoreAllMocks());

/** What ChatGPT's own document says, at the address it says it at. */
function clientDocument(id: string, jwksUri: string) {
  return {
    client_id: id,
    client_uri: "https://chatgpt.com/",
    redirect_uris: [REDIRECT],
    client_name: "ChatGPT",
    logo_uri: "https://persistent.oaistatic.com/sonic/misc/openai-logo.png",
    token_endpoint_auth_method: "private_key_jwt",
    token_endpoint_auth_methods_supported: ["none", "private_key_jwt"],
    grant_types: ["authorization_code", "refresh_token", "urn:ietf:params:oauth:grant-type:jwt-bearer"],
    response_types: ["code"],
    token_endpoint_auth_signing_alg: "RS256",
    jwks_uri: jwksUri,
  };
}

function withKv() {
  const operations: string[] = [];
  const watched = new Proxy(baseEnv.OAUTH_KV!, {
    get(target, name) {
      const value = Reflect.get(target, name) as unknown;
      if (typeof value !== "function") return value;
      return (...args: unknown[]) => {
        operations.push(String(name));
        return (value as (...a: unknown[]) => unknown).apply(target, args);
      };
    },
  });
  return { env: { ...baseEnv, OAUTH_KV: watched } as typeof baseEnv, operations };
}

async function app(path: string, init: RequestInit & { cookies?: string[] } = {}, e = baseEnv) {
  const { cookies, ...rest } = init;
  const request = new Request(APP + path, { redirect: "manual", ...rest });
  if (cookies?.length) request.headers.set("Cookie", cookies.join("; "));
  return worker.fetch(request as never, e);
}

let nextGithub = 52000;
async function person() {
  const ctx = { principal: null, store: artifactStore(baseEnv), now: new Date() };
  const signed = await signIn({ provider: "github", subject: String(nextGithub++), name: "chatgpt-user" }, ctx);
  if (!signed.ok) throw new Error("sign-in");
  const read = await readSession({ token: signed.value.token }, ctx);
  if (!read.ok) throw new Error("session");
  return { accountId: signed.value.accountId, token: signed.value.token, csrf: read.value.csrf };
}

/** The person presses Allow on the real page for this client; the client's code comes back on its redirect. */
async function allow(clientId = CHATGPT) {
  const p = await person();
  const verifier = "v".repeat(43);
  const challenge = b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
  const query = new URLSearchParams({ response_type: "code", client_id: clientId, redirect_uri: REDIRECT, state: "s", code_challenge: challenge, code_challenge_method: "S256", resource: RESOURCE }).toString();
  const same = { "Sec-Fetch-Site": "same-origin" };
  const shown = await app(`/authorize?${query}`, { headers: same, cookies: [`__Host-session=${p.token}`] });
  const html = await shown.text();
  expect(shown.status, html).toBe(200);
  const handle = /name="handle" value="([^"]+)"/.exec(html)![1]!;
  const cookies = [`__Host-session=${p.token}`, ...shown.headers.getSetCookie().map((l) => l.split(";")[0]!).filter((c) => !/=$/.test(c))];
  const form = new URLSearchParams({ csrf: p.csrf, handle, decision: "approve" });
  const done = await app("/authorize", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", Origin: APP }, body: form.toString(), cookies });
  const target = /<meta http-equiv="refresh" content="0;url=([^"]*)">/.exec(await done.text())![1]!.replaceAll("&amp;", "&");
  const code = new URL(target).searchParams.get("code")!;
  expect(code).toBeTruthy();
  return { accountId: p.accountId, code, verifier };
}

const claims = (over: Record<string, unknown> = {}) => {
  const now = Math.floor(Date.now() / 1000);
  return { iss: CHATGPT, sub: CHATGPT, aud: `${APP}/oauth/token`, iat: now, exp: now + 300, jti: crypto.randomUUID(), ...over };
};
const tokenRequest = (fields: Record<string, string>, e = baseEnv) =>
  app("/oauth/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(fields).toString() }, e);
const withAssertion = (assertion: string, fields: Record<string, string>) => ({ ...fields, client_assertion_type: ASSERTION_TYPE, client_assertion: assertion });

async function mcpTool(bearer: string, name: string, args: unknown) {
  const response = await app("/mcp", {
    method: "POST",
    headers: headers(bearer, { "Content-Type": "application/json", Accept: "application/json, text/event-stream" }),
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
  });
  const raw = await response.text();
  const data = raw.startsWith("{") ? raw : /^data: ([^\r\n]*)/m.exec(raw)?.[1] ?? "null";
  return { status: response.status, result: JSON.parse(data)?.result };
}

describe("the listed client finishes connecting", () => {
  it("exchanges its code with a signed assertion, publishes at /mcp, and refreshes with a new assertion", async () => {
    const { accountId, code, verifier } = await allow();
    const exchange = await tokenRequest(
      withAssertion(await sign(chatgptKeys, claims({ aud: APP })), { grant_type: "authorization_code", code, redirect_uri: REDIRECT, code_verifier: verifier, resource: RESOURCE }),
    );
    const body = (await exchange.json()) as { access_token: string; refresh_token: string; token_type: string };
    expect(exchange.status, JSON.stringify(body)).toBe(200);
    expect(body.token_type.toLowerCase()).toBe("bearer");

    const published = await mcpTool(body.access_token, "publish_artifact", page("from chatgpt"));
    expect(published.result.isError).toBe(false);
    expect(published.result.structuredContent.viewUrl).toMatch(/^https:\/\/speck\.page\/a\//);
    expect((await agentGrants(baseEnv).listGrants(accountId)).map((g) => g.clientId)).toEqual([CHATGPT]);

    // The refresh names the client by the assertion alone (no client_id): the token endpoint as audience this time.
    const refresh = await tokenRequest(withAssertion(await sign(chatgptKeys, claims()), { grant_type: "refresh_token", refresh_token: body.refresh_token, resource: RESOURCE }));
    const next = (await refresh.json()) as { access_token: string; refresh_token: string };
    expect(refresh.status, JSON.stringify(next)).toBe(200);
    expect(next.access_token).not.toBe(body.access_token);
    const again = await mcpTool(next.access_token, "publish_artifact", page("after refresh"));
    expect(again.result.isError).toBe(false);
  });

  it("serves metadata that says private_key_jwt with RS256 is possible, and the token is no use anywhere but /mcp on the app's host", async () => {
    const meta = (await (await app("/.well-known/oauth-authorization-server")).json()) as Record<string, any>;
    expect(meta.token_endpoint_auth_methods_supported).toEqual(expect.arrayContaining(["none", "private_key_jwt"]));
    expect(meta.token_endpoint_auth_signing_alg_values_supported).toContain("RS256");

    const { code, verifier } = await allow();
    const exchange = await tokenRequest(withAssertion(await sign(chatgptKeys, claims()), { grant_type: "authorization_code", code, redirect_uri: REDIRECT, code_verifier: verifier, client_id: CHATGPT }));
    const { access_token } = (await exchange.json()) as { access_token: string };
    const elsewhere = await worker.fetch(new Request("https://spectral-api.example.workers.dev/v1/artifacts", { headers: headers(access_token) }) as never, baseEnv);
    expect(elsewhere.status).toBe(401);
  });
});

describe("what is refused", () => {
  it("refuses a replayed assertion, and the exchange it was for is not done twice", async () => {
    const { code, verifier } = await allow();
    const assertion = await sign(chatgptKeys, claims());
    const fields = withAssertion(assertion, { grant_type: "authorization_code", code, redirect_uri: REDIRECT, code_verifier: verifier });
    expect((await tokenRequest(fields)).status).toBe(200);
    const replay = await tokenRequest(fields);
    expect(replay.status).toBe(401);
    expect(((await replay.json()) as { error: string }).error).toBe("invalid_client");
    // The same assertion is refused for a new code too: it was spent.
    const second = await allow();
    const reuse = await tokenRequest(withAssertion(assertion, { grant_type: "authorization_code", code: second.code, redirect_uri: REDIRECT, code_verifier: second.verifier }));
    expect(reuse.status).toBe(401);
  });

  it("refuses an assertion signed by another key, one for the wrong audience and an expired one, and gives no token", async () => {
    const { code, verifier } = await allow();
    const base = { grant_type: "authorization_code", code, redirect_uri: REDIRECT, code_verifier: verifier };
    for (const assertion of [
      await sign({ ...strangerKeys, kid: chatgptKeys.kid }, claims()),
      await sign(chatgptKeys, claims({ aud: "https://evil.example" })),
      await sign(chatgptKeys, claims({ exp: Math.floor(Date.now() / 1000) - 600 })),
    ]) {
      const r = await tokenRequest(withAssertion(assertion, base));
      expect(r.status).toBe(401);
      expect(await r.text()).not.toContain("access_token");
    }
    // The code is still good for the right assertion: nothing above spent it.
    expect((await tokenRequest(withAssertion(await sign(chatgptKeys, claims()), base))).status).toBe(200);
  });

  it("refuses an assertion for a client that is not on the list before any KV operation, and never answers 500", async () => {
    const other = "https://other.example/client.json";
    documents.set(other, clientDocument(other, "https://other.example/jwks.json"));
    documents.set("https://other.example/jwks.json", { keys: [strangerKeys.jwk] });
    const watched = withKv();
    const base = { grant_type: "authorization_code", code: "x", redirect_uri: REDIRECT, code_verifier: "y" };
    const expected = { error: "invalid_request", error_description: "Client authentication by assertion is not supported" };
    const lookalikes = [
      other,
      "https://chatgpt.com/oauth/client.json/",
      "https://chatgpt.com/oauth/client.json ",
      "https://CHATGPT.com/oauth/client.json",
      "https://chatgpt.com/oauth/other.json",
      "https://chatgpt.com.evil.example/oauth/client.json",
    ];
    const attempts: Record<string, string>[] = [];
    for (const id of lookalikes) {
      attempts.push(withAssertion(await sign(strangerKeys, claims({ iss: id, sub: id })), base));
      attempts.push(withAssertion(await sign(strangerKeys, claims({ iss: id, sub: id })), { ...base, client_id: id }));
    }
    // Named by client_id as the listed client, but the assertion is another's; and the reverse.
    attempts.push(withAssertion(await sign(strangerKeys, claims({ iss: other, sub: other })), { ...base, client_id: CHATGPT }));
    attempts.push(withAssertion(await sign(chatgptKeys, claims()), { ...base, client_id: other }));
    // Malformed or without an assertion at all.
    for (const garbage of ["", "a.b.c", "not-a-jwt", "a.b", "a.%%%.c", `x.${text64([1])}.z`, `x.${text64({ iss: 5 })}.z`, `x.${text64({})}.z`, `x.${b64url(new Uint8Array([0xff, 0xfe]))}.z`]) {
      attempts.push(withAssertion(garbage, base));
    }
    attempts.push({ ...base, client_assertion_type: ASSERTION_TYPE });
    for (const fields of attempts) {
      const r = await tokenRequest(fields, watched.env);
      expect(r.status, JSON.stringify(fields)).toBe(400);
      expect(await r.json()).toEqual(expected);
    }
    // Two assertions in one request are one too many, even if both are the listed client's.
    const doubled = new URLSearchParams(withAssertion(await sign(chatgptKeys, claims()), base));
    doubled.append("client_assertion", await sign(chatgptKeys, claims()));
    const twice = await app("/oauth/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: doubled.toString() }, watched.env);
    expect(twice.status).toBe(400);
    expect(watched.operations).toEqual([]);
  });

  it("reads the body as the library does: names it would normalise, and a BOM, are refused before any KV operation", async () => {
    const other = "https://other.example/client.json";
    documents.set(other, clientDocument(other, "https://other.example/jwks.json"));
    documents.set("https://other.example/jwks.json", { keys: [strangerKeys.jwk] });
    const assertion = await sign(strangerKeys, claims({ iss: other, sub: other }));
    const rest = "grant_type=authorization_code&code=x&redirect_uri=" + encodeURIComponent(REDIRECT);
    const bodies = [
      `client_assertion%=${assertion}&client_assertion_type%=${encodeURIComponent(ASSERTION_TYPE)}&${rest}`,
      `client_assertion%%=${assertion}&client_assertion_type%%=${encodeURIComponent(ASSERTION_TYPE)}&${rest}`,
      `client_assertion_type%=${encodeURIComponent(ASSERTION_TYPE)}&client_assertion=${assertion}&${rest}`,
      `\uFEFFclient_assertion=${assertion}&client_assertion_type=${encodeURIComponent(ASSERTION_TYPE)}&${rest}`,
      `\uFEFFclient_assertion_type=${encodeURIComponent(ASSERTION_TYPE)}&client_assertion=${assertion}&${rest}`,
    ];
    for (const body of bodies) {
      const watched = withKv();
      const r = await app("/oauth/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body }, watched.env);
      expect(r.status, body.slice(0, 40)).toBe(400);
      expect(watched.operations, body.slice(0, 40)).toEqual([]);
    }
  });

  it("with the flag off is an unknown route, as before", async () => {
    oauthOn = false;
    const r = await tokenRequest(withAssertion(await sign(chatgptKeys, claims()), { grant_type: "authorization_code", code: "x" }));
    expect(r.status).toBe(404);
  });
});

describe("the public client flow is unchanged", () => {
  it("still exchanges a code with no assertion for a client that names itself with a document and says none", async () => {
    const id = "https://claude.example/client.json";
    documents.set(id, { client_id: id, client_name: "Claude", redirect_uris: [REDIRECT], token_endpoint_auth_method: "none", grant_types: ["authorization_code", "refresh_token"], response_types: ["code"] });
    const { code, verifier } = await allow(id);
    const watched = withKv();
    const r = await tokenRequest({ grant_type: "authorization_code", code, redirect_uri: REDIRECT, code_verifier: verifier, client_id: id }, watched.env);
    expect(r.status, await r.clone().text()).toBe(200);
    // A public client that sends a signed assertion anyway is turned away, as it was.
    const refused = await tokenRequest(withAssertion(await sign(chatgptKeys, claims({ iss: id, sub: id })), { grant_type: "refresh_token", refresh_token: "x", client_id: id }), watched.env);
    expect(refused.status).toBe(400);
  });
});
