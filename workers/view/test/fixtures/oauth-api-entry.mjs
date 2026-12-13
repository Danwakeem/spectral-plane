// spectral-api's real entry for a browser test of the allowed agents (T-0071), with two things the real stack cannot
// give a local run: the flag `spectral-oauth-connectors` answered on, and one test-only route, `POST /__allow`, that
// makes a grant the way the Allow page will (the library's own helpers, then the client's code exchange) and answers
// with the access token. The route exists in this file only; the product has none.
// T-0072 adds a third: the client metadata document of `https://client.example/agent.json`, answered from the same fetch
// stand-in (the library fetches a client's document over https, which a local run cannot serve), so the browser test of
// the Allow page runs the real document path. Its redirect addresses are a loopback one (any port, as Claude Code
// uses) and an https one.
import worker, { ViewResolver } from "../../../api/src/index.ts";
import { authorizationServer } from "../../../api/src/oauth.ts";

export { ViewResolver };

const CLIENT_ID = "https://client.example/agent.json";
const CLIENT_DOCUMENT = {
  client_id: CLIENT_ID,
  client_name: "Browser Test Agent",
  redirect_uris: ["http://127.0.0.1:8123/callback", "https://client.example/callback"],
  token_endpoint_auth_method: "none",
  grant_types: ["authorization_code", "refresh_token"],
  response_types: ["code"],
};

const realFetch = globalThis.fetch;
globalThis.fetch = (input, init) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  if (url === CLIENT_ID) return Promise.resolve(Response.json(CLIENT_DOCUMENT));
  if (!url.startsWith("https://us.i.posthog.com/flags")) return realFetch(input, init);
  const asked = JSON.parse(init.body).flag_keys_to_evaluate;
  return Promise.resolve(
    Response.json({
      flags: Object.fromEntries(asked.map((key) => [key, { enabled: key === "spectral-oauth-connectors" }])),
      errorsWhileComputingFlags: false,
    }),
  );
};

const REDIRECT = "http://127.0.0.1:8123/callback";
const b64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");

async function allow(request, env, ctx) {
  const { accountId, clientName } = await request.json();
  const issuer = new URL(env.APP_ORIGIN).origin;
  const api = authorizationServer(env).getOAuthApi(env);
  const { clientId } = await api.createClient({ redirectUris: [REDIRECT], clientName, tokenEndpointAuthMethod: "none" });
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(32)).buffer);
  const challenge = b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
  const authorize = new URL(`${issuer}/authorize`);
  for (const [k, v] of Object.entries({ response_type: "code", client_id: clientId, redirect_uri: REDIRECT, state: "s", code_challenge: challenge, code_challenge_method: "S256", resource: `${issuer}/mcp` })) {
    authorize.searchParams.set(k, v);
  }
  const parsed = await api.parseAuthRequest(new Request(authorize));
  const { redirectTo } = await api.completeAuthorization({ request: parsed, userId: accountId, metadata: { clientName }, scope: [], props: {} });
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code: new URL(redirectTo).searchParams.get("code"),
    redirect_uri: REDIRECT,
    client_id: clientId,
    code_verifier: verifier,
    resource: `${issuer}/mcp`,
  });
  const token = await worker.fetch(new Request(`${issuer}/oauth/token`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body }), env, ctx);
  return Response.json({ accessToken: (await token.json()).access_token });
}

export default {
  ...worker,
  async fetch(request, env, ctx) {
    if (request.method === "POST" && new URL(request.url).pathname === "/__allow") return allow(request, env, ctx);
    return worker.fetch(request, env, ctx);
  },
};
