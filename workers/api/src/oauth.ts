// OAuth for connectors, the resource side (R-0011, T-0070): the authorization server's own endpoints, the protected
// resource metadata, and the challenge on /mcp. Everything here answers on the app's host only. An adapter, like http.ts and mcp.ts (AP-009): who a token stands for is decided by
// `authenticate` in packages/core; this file finds the grant and reads the account, nothing more.
//
// The library is used through its documented API only: `OAuthAuthorizationServer`, its `fetch`, `validateToken` and `getOAuthApi().unwrapToken` (the grant a token belongs to).
// One exception: `grantIdOfCode` reads the grant's id out of an authorization code.
// Nothing here is logged: not a token, a code, a grant id, a client or what the library reports (`onError` is silent).
import { OAuthAuthorizationServer } from "@cloudflare/workers-oauth-provider";
import { type AgentGrants, type TokenLookup } from "@spectral/core";
import type { Env } from "./env";
import { isAppHost } from "./host";
import { artifactStore } from "./store";

export const AUTHORIZATION_SERVER_METADATA = "/.well-known/oauth-authorization-server";
export const PROTECTED_RESOURCE_METADATA = "/.well-known/oauth-protected-resource/mcp";
export const TOKEN_ENDPOINT = "/oauth/token";

/** An access token lasts an hour. */
const ACCESS_TOKEN_SECONDS = 3600;
/** O3: an Allow lasts while it is used and ends after 30 days unused (the refresh token's idle life, and a new grant's). */
const ALLOW_SECONDS = 30 * 24 * 3600;
/** A token request is a few hundred bytes. */
const MAX_TOKEN_BODY = 16_384;

/**
 * The clients that may prove themselves at the token endpoint with a signed assertion (`private_key_jwt`, RFC 7523),
 * matched exactly: ChatGPT's client metadata document (T-0074, founder decision 2026-12-13). Every other assertion is
 * refused before the library, so a stranger with a document and keys of their own causes no KV write. Adding a client
 * here is a decision, not a configuration.
 */
export const ASSERTION_CLIENTS: readonly string[] = ["https://chatgpt.com/oauth/client.json"];

/**
 * The client an assertion claims to be: its unverified `iss`, or nothing for anything that is not a compact JWT with
 * a JSON object payload. Used only to choose whether the library may see the request; it verifies the signature with
 * the client's own keys.
 */
function assertionIssuer(assertion: string): string | undefined {
  const parts = assertion.split(".");
  if (parts.length !== 3) return undefined;
  try {
    const base64 = parts[1]!.replaceAll("-", "+").replaceAll("_", "/");
    const bytes = Uint8Array.from(atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, "=")), (c) => c.charCodeAt(0));
    const claims: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(bytes));
    const iss = (claims as { iss?: unknown } | null)?.iss;
    return typeof iss === "string" ? iss : undefined;
  } catch {
    return undefined;
  }
}

/** Whether a token request with an assertion names a client on the list, by every place it names one. */
function assertionIsForListedClient(fields: URLSearchParams | FormData): boolean {
  const assertions = fields.getAll("client_assertion");
  if (assertions.length !== 1 || typeof assertions[0] !== "string") return false;
  const iss = assertionIssuer(assertions[0]);
  if (iss === undefined || !ASSERTION_CLIENTS.includes(iss)) return false;
  // A `client_id` sent beside it must be the same client; the library compares it again.
  return fields.getAll("client_id").every((id) => id === iss);
}

/** The addresses this deployment's OAuth is built on: from the configured origin, never from the request. */
function addresses(env: Env): { issuer: string; resource: string; metadata: string } {
  const issuer = new URL(env.APP_ORIGIN!).origin;
  return { issuer, resource: `${issuer}/mcp`, metadata: `${issuer}${PROTECTED_RESOURCE_METADATA}` };
}

const servers = new Map<string, OAuthAuthorizationServer<Env>>();
/**
 * The one authorization server of this origin: client metadata documents only, no registration endpoint. Its
 * `getOAuthApi(env)` is what the Allow page and the list of allowed agents use (later tasks), and the tests.
 */
export function authorizationServer(env: Env): OAuthAuthorizationServer<Env> {
  const { issuer, resource } = addresses(env);
  let server = servers.get(issuer);
  if (!server) {
    server = new OAuthAuthorizationServer<Env>({
      issuer,
      resources: [resource],
      // O2: A. A client names itself with a document at its own address (the compatibility flag
      // global_fetch_strictly_public is set in wrangler.jsonc); nobody can register one, and no copy of a stranger's
      // document is kept in KV.
      clientIdMetadataDocumentEnabled: true,
      clientIdMetadataDocumentFallback: false,
      // The library's own cookies (one per Allow page in progress) are apart from this app's `__Host-oauth-state`.
      cookiePrefix: "__Host-grant-",
      accessTokenTTL: ACCESS_TOKEN_SECONDS,
      refreshTokenTTL: ALLOW_SECONDS,
      refreshTokenIdleTTL: ALLOW_SECONDS,
      // Nothing the library finds wrong goes to a log, and the library's own response is used.
      onError: () => undefined,
    });
    servers.set(issuer, server);
  }
  return server;
}

/** Most pages of grants read for one account: an account holds a handful, so this is a bound, not a limit. */
const MAX_GRANT_PAGES = 10;

/**
 * What the core's list of allowed agents and the Allow rule read and write (T-0071): the library's `listUserGrants`
 * and `revokeGrant`, nothing else. The library is reached inside each call, so a
 * missing or failing KV is an error the core turns into a `Result`, never a throw at the caller.
 */
export function agentGrants(env: Env): AgentGrants {
  return {
    async listGrants(accountId) {
      const api = authorizationServer(env).getOAuthApi(env);
      const found: Awaited<ReturnType<AgentGrants["listGrants"]>> = [];
      let cursor: string | undefined;
      for (let page = 0; page < MAX_GRANT_PAGES; page++) {
        const result = await api.listUserGrants(accountId, { limit: 100, ...(cursor !== undefined && { cursor }) });
        for (const g of result.items) {
          found.push({ grantId: g.id, clientId: g.clientId, metadata: g.metadata, createdAt: g.createdAt, ...(g.expiresAt !== undefined && { expiresAt: g.expiresAt }) });
        }
        cursor = result.cursor;
        if (cursor === undefined) break;
      }
      return found;
    },
    async revokeGrant(accountId, grantId) {
      await authorizationServer(env).getOAuthApi(env).revokeGrant(grantId, accountId);
    },
  };
}

/**
 * The id of the grant that `completeAuthorization` just made (T-0231). It answers only the address the client is sent to, and the library's code there is
 * `userId:grantId:secret` (1.4.2; its token endpoint finds the grant the same way). This format is not documented: test/allow.test.ts fails if an upgrade changes it.
 * Read from the code and not from `listUserGrants`, whose KV list may not show a grant written a moment ago. Another shape or account: undefined, so nothing is carried.
 */
export function grantIdOfCode(redirectTo: string, accountId: string): string | undefined {
  const parts = new URL(redirectTo).searchParams.get("code")?.split(":");
  return parts?.length === 3 && parts[0] === accountId ? parts[1] : undefined;
}

/** The same request, on the configured origin: the library compares origins, and a loopback test is `http`. */
function onOwnOrigin(request: Request, env: Env, body?: string): Request {
  const url = new URL(request.url);
  return new Request(new URL(url.pathname + url.search, addresses(env).issuer), {
    method: request.method,
    headers: request.headers,
    ...(body !== undefined && { body }),
    ...(body === undefined && request.method !== "GET" && request.method !== "HEAD" && { body: request.body }),
  });
}

/**
 * How a token is found for `authenticate`, or nothing where a token is not accepted: only at /mcp on the app's host,
 * (R-0011 §3, review correction 2). At /v1 and on the workers.dev host a value with a colon is an unknown key, and
 * nothing is read from KV. Asked only for a value that has a colon.
 */
export async function tokenLookup(request: Request, env: Env): Promise<TokenLookup | undefined> {
  if (!isAppHost(request, env) || new URL(request.url).pathname !== "/mcp") return undefined;
  return {
    async findGrant(token) {
      try {
        // The library's own check, for this resource only: expiry, audience, and the grant's props.
        const grant = await authorizationServer(env).validateToken(addresses(env).resource, token, env);
        // The name the grant's props carried when it was made (T-0095), the client's own claim: `authenticate` cleans it. A
        // grant without one is called by the host of its client. The grants are never listed here.
        const props: unknown = grant?.props;
        const name = typeof props === "object" && props !== null ? (props as { clientName?: unknown }).clientName : undefined;
        if (!grant) return null;
        // Which grant the token belongs to (T-0229): the library's own `unwrapToken`, a documented call that reads the token's record; the token was just validated, so
        // this only adds the grant's id. If it cannot be read the token is refused, like an unknown one: a call with no known grant could not find its default
        // space, and a page must never land in Personal by surprise.
        const grantId = (await authorizationServer(env).getOAuthApi(env).unwrapToken(token))?.grantId;
        if (grantId === undefined) return null;
        return { accountId: grant.userId, clientId: grant.clientId, ...(name !== undefined && { name }), grantId };
      } catch {
        // KV not answering, or a value the library cannot read: refused, like an unknown key.
        return null;
      }
    },
    accountIsActive: (accountId) => artifactStore(env).accountIsActive(accountId),
  };
}

/**
 * The `401` that tells a connector where to start signing in: for /mcp on the app's host, when
 * `principalOf` found no caller (no credential, or one that is refused). Null: carry on as before.
 */
export async function challengeIfNeeded(env: Env, found: boolean): Promise<Response | null> {
  if (found) return null;
  return Response.json(
    { error: { code: "unauthorized", message: "a publish key, or an allowed agent, is needed" } },
    {
      status: 401,
      headers: { ...noStore, "WWW-Authenticate": `Bearer resource_metadata="${addresses(env).metadata}"` },
    },
  );
}

// Not imported from http.ts: that file reaches this one through context.ts.
const noStore = { "Cache-Control": "no-store" };
const oauthError = (description: string, status = 400) =>
  Response.json(
    { error: "invalid_request", error_description: description },
    { status, headers: noStore },
  );

/** The paths answered here, on the app's host. */
export const isOauthPath = (pathname: string) =>
  pathname === AUTHORIZATION_SERVER_METADATA || pathname === PROTECTED_RESOURCE_METADATA || pathname === TOKEN_ENDPOINT;

/** Reads the body up to `limit` bytes, or null if there is more. */
async function boundedText(request: Request, limit: number): Promise<string | null> {
  const decoder = new TextDecoder();
  let text = "";
  let size = 0;
  for await (const chunk of request.body ?? []) {
    size += chunk.byteLength;
    if (size > limit) return null;
    text += decoder.decode(chunk, { stream: true });
  }
  return text + decoder.decode();
}

/**
 * The authorization-server metadata and `/oauth/token` are the library's; the protected-resource metadata is ours,
 * because the authorization-server class does not serve it (review correction 1). Called on the app's host, for a
 * path in `isOauthPath`.
 */
export async function handleOAuth(request: Request, env: Env, context: ExecutionContext | undefined): Promise<Response> {
  // The library's authorization server does not use the context (read in 1.4.2); a test may call fetch without one.
  const ctx = context as ExecutionContext;
  const { pathname } = new URL(request.url);
  const { issuer, resource } = addresses(env);
  if (pathname === PROTECTED_RESOURCE_METADATA) {
    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response(null, { status: 405, headers: { Allow: "GET, HEAD" } });
    }
    const response = Response.json(
      { resource, authorization_servers: [issuer], bearer_methods_supported: ["header"] },
      { headers: noStore },
    );
    return request.method === "HEAD" ? new Response(null, response) : response;
  }
  if (pathname === TOKEN_ENDPOINT && request.method === "POST") {
    const type = (request.headers.get("content-type") ?? "").split(";")[0]!.trim().toLowerCase();
    if (type === "application/x-www-form-urlencoded") {
      const text = await boundedText(request, MAX_TOKEN_BODY);
      if (text === null) return oauthError("The request is too large");
      // A client that proves itself with a signed assertion makes the library store a single-use marker in KV, and a
      // stranger with a document of their own could cause those writes. Claude's clients need none (R-0011 §8); only
      // the clients on ASSERTION_CLIENTS pass, and the library verifies them against their own keys.
      //
      // The decision is made on what the library will read: the same request, read with `formData()` as the library
      // does (workerd's parser differs from URLSearchParams: it drops a leading BOM and a trailing `%` in a name).
      // Both parses must show the same assertion rules; a body one of them cannot read, or that they read differently,
      // is refused.
      const forLibrary = onOwnOrigin(request, env, text);
      const refuse = () => oauthError("Client authentication by assertion is not supported");
      let seen: FormData;
      try {
        seen = await forLibrary.clone().formData();
      } catch {
        return refuse();
      }
      const plain = new URLSearchParams(text);
      const names = ["client_assertion", "client_assertion_type"];
      if (names.some((n) => seen.has(n) || plain.has(n)) && !(assertionIsForListedClient(seen) && assertionIsForListedClient(plain))) {
        return refuse();
      }
      return authorizationServer(env).fetch(forLibrary, env, ctx);
    }
  }
  return authorizationServer(env).fetch(onOwnOrigin(request, env), env, ctx);
}
