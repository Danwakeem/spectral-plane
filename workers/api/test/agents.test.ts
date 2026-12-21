// "Agents you allowed" on Access (T-0113: read and revoked over `/_api/agents`, the React screen's routes; `revokeForm` answers in the old
// form's words, `/keys?done=…` now `/access?done=…`), and the rule the Allow page will ask (T-0071, R-0011 task 3). Grants are made with the
// library's own helpers, as the Allow page will; a person is made with the core's own sign-in. One group of tests per
// line of the task's threat model.
import { listMyAgents, mayAllowAgent, readSession, revokeMyAgent, signIn, type AgentGrants } from "@spectral/core";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import worker from "../src/index";
import { agentGrants, authorizationServer } from "../src/oauth";
import { artifactStore } from "../src/store";
import { env as baseEnv, headers, migrate } from "./helpers";

const APP = "https://app.speck.page";
const RESOURCE = `${APP}/mcp`;
const REDIRECT = "http://127.0.0.1:8123/callback";
const FOUNDER = "founder-test-key";

beforeAll(migrate);
afterEach(() => vi.restoreAllMocks());

/** The real bindings, or the same with a KV namespace that counts what is done to it (and may fail). */
function withKv(fail = false) {
  const operations: string[] = [];
  const watched = new Proxy(baseEnv.OAUTH_KV!, {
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

interface Person { accountId: string; token: string; csrf: string }
let nextGithub = 12000;
async function person(): Promise<Person> {
  const ctx = { principal: null, store: artifactStore(baseEnv), now: new Date() };
  const signed = await signIn({ provider: "github", subject: String(nextGithub++), name: "someone" }, ctx);
  if (!signed.ok) throw new Error("sign-in");
  const read = await readSession({ token: signed.value.token }, ctx);
  if (!read.ok) throw new Error("session");
  return { accountId: signed.value.accountId, token: signed.value.token, csrf: read.value.csrf };
}

const b64url = (bytes: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
/** A client the application registers (the library makes up its id), as the tests of T-0070 do. */
async function client(name = "Test client") {
  const api = authorizationServer(baseEnv).getOAuthApi(baseEnv);
  return (await api.createClient({ redirectUris: [REDIRECT], clientName: name, tokenEndpointAuthMethod: "none" })).clientId;
}
/** What the Allow page will do: complete an authorization for an account, with the metadata the page lists. */
async function allow(accountId: string, clientId: string, clientName: string | null = "Test client", revokeExistingGrants = false) {
  const api = authorizationServer(baseEnv).getOAuthApi(baseEnv);
  const challenge = b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("v".repeat(43))));
  const authorize = new URL(`${APP}/authorize`);
  for (const [k, v] of Object.entries({ response_type: "code", client_id: clientId, redirect_uri: REDIRECT, state: "s", code_challenge: challenge, code_challenge_method: "S256", resource: RESOURCE })) {
    authorize.searchParams.set(k, v);
  }
  const request = await api.parseAuthRequest(new Request(authorize));
  await api.completeAuthorization({ request, userId: accountId, metadata: clientName === null ? {} : { clientName }, scope: [], props: {}, revokeExistingGrants });
}
const grantsOf = (accountId: string) => agentGrants(baseEnv).listGrants(accountId);

const JSON_POLICY = "default-src 'none'; frame-ancestors 'none'";
async function app(path: string, init: RequestInit & { token?: string | null } = {}, e = baseEnv) {
  const { token, ...rest } = init;
  const request = new Request(APP + path, { redirect: "manual", ...rest });
  if (token) request.headers.set("Cookie", `__Host-session=${token}`);
  const response = await worker.fetch(request as never, e);
  expect(response.headers.get("content-security-policy"), path).toBe(JSON_POLICY);
  return response;
}
/** A revoke over the JSON route. `location` is what the form's redirect said, by the outcome the route answered. */
const revokeForm = async (p: Person, agentId: string, over: { csrf?: string | null; origin?: string | null; token?: string | null; method?: string } = {}, e = baseEnv) => {
  const response = await app("/_api/agents/revoke", {
    method: over.method ?? "POST",
    token: over.token === undefined ? p.token : over.token,
    headers: { "Content-Type": "application/json", ...(over.origin === null ? {} : { Origin: over.origin ?? APP }) },
    body: JSON.stringify({ ...(over.csrf === null ? {} : { csrf: over.csrf ?? p.csrf }), agentId }),
  }, e);
  const code = ((await response.json()) as { error?: { code: string } }).error?.code;
  const location = response.status === 200 ? "/access?done=agent-revoked" : code === "unavailable" ? "/access?done=agent-failed" : response.status === 404 ? "/access?done=agent-refused" : null;
  return { status: response.status, location };
};
interface AgentRow { id: string; name: string; allowedAt: string }
/** What the screen is given: the agents, newest first, by handle, name and time. */
const agentsList = async (p: Person, e = baseEnv) => {
  const response = await app("/_api/agents", { token: p.token }, e);
  return { status: response.status, text: await response.clone().text(), agents: ((await response.json()) as { agents?: AgentRow[] }).agents ?? [] };
};

const coreContext = (grants: AgentGrants = agentGrants(baseEnv)) => ({ store: artifactStore(baseEnv), now: new Date(), viewBase: new URL("https://speck.page"), houseGithubId: undefined, grants });
const setSuspended = (id: string, suspend: boolean) =>
  worker.fetch(new Request(`https://spectral-api.example.workers.dev/v1/accounts/${id}/${suspend ? "suspend" : "restore"}`, { method: "POST", headers: headers(FOUNDER, { "Content-Type": "application/json" }), body: "{}" }) as never, baseEnv);

describe("a person sees and revokes only their own agents", () => {
  it("lists newest first, with the name and when; another account's grant is not in the list", async () => {
    const a = await person();
    const b = await person();
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(new Date("2026-12-01T10:00:00Z"));
      await allow(a.accountId, await client(), "First agent");
      vi.setSystemTime(new Date("2026-12-03T10:00:00Z"));
      await allow(a.accountId, await client(), "Third agent");
      vi.setSystemTime(new Date("2026-12-02T10:00:00Z"));
      await allow(a.accountId, await client(), "Second agent");
      await allow(b.accountId, await client(), "Someone else's agent");
    } finally {
      vi.useRealTimers();
    }
    const listed = await listMyAgents({ token: a.token }, coreContext());
    expect(listed.ok && listed.value.agents.map((x) => [x.name, x.allowedAt])).toEqual([
      ["Third agent", "2026-12-03T10:00:00.000Z"],
      ["Second agent", "2026-12-02T10:00:00.000Z"],
      ["First agent", "2026-12-01T10:00:00.000Z"],
    ]);
    const shown = await agentsList(a);
    expect(shown.agents.map((x) => [x.name, x.allowedAt])).toEqual([
      ["Third agent", "2026-12-03T10:00:00.000Z"],
      ["Second agent", "2026-12-02T10:00:00.000Z"],
      ["First agent", "2026-12-01T10:00:00.000Z"],
    ]);
    expect(shown.text).not.toContain("Someone else's agent");
  });

  it("revokes one's own grant: its token records are gone and the page says so; the list no longer shows it", async () => {
    const a = await person();
    await allow(a.accountId, await client(), "Mine");
    const [grant] = await grantsOf(a.accountId);
    const response = await revokeForm(a, grant!.grantId);
    expect(response.status).toBe(200);
    expect(response.location).toBe("/access?done=agent-revoked");
    expect(await grantsOf(a.accountId)).toEqual([]);
    expect((await agentsList(a)).agents).toEqual([]);
  });

  it("answers an id of another account, a made-up one and a malformed one the same way, and changes nothing", async () => {
    const a = await person();
    const b = await person();
    await allow(b.accountId, await client(), "B's agent");
    const [theirs] = await grantsOf(b.accountId);
    const seen = [];
    for (const id of [theirs!.grantId, "A".repeat(16), "not an id", "../../x", ""]) {
      const response = await revokeForm(a, id);
      seen.push([response.status, response.location]);
    }
    expect(new Set(seen.map((s) => JSON.stringify(s))).size).toBe(1);
    expect(seen[0]).toEqual([404, "/access?done=agent-refused"]);
    expect(await grantsOf(b.accountId)).toHaveLength(1);
    // The same in the core: not found, in both cases.
    const ctx = coreContext();
    const other = await revokeMyAgent({ token: a.token, csrf: a.csrf, agentId: theirs!.grantId }, ctx);
    const unknown = await revokeMyAgent({ token: a.token, csrf: a.csrf, agentId: "B".repeat(16) }, ctx);
    expect(other).toEqual(unknown);
    expect(!other.ok && other.error.code).toBe("not_found");
  });

  it("refuses a revoke without a session, a csrf token, a POST or this app's Origin, and changes nothing", async () => {
    const a = await person();
    await allow(a.accountId, await client(), "Mine");
    const [grant] = await grantsOf(a.accountId);
    const id = grant!.grantId;
    expect((await revokeForm(a, id, { token: null })).status).toBe(401);
    expect((await revokeForm(a, id, { csrf: "wrong" })).status).toBe(403);
    expect((await revokeForm(a, id, { csrf: null })).status).toBe(403);
    expect((await revokeForm(a, id, { origin: "https://speck.page" })).status).toBe(403);
    expect((await revokeForm(a, id, { origin: null })).status).toBe(403);
    // A GET of the change's address, like the old form's address, is an unknown route.
    expect((await worker.fetch(new Request(`${APP}/_api/agents/revoke`, { headers: { Cookie: `__Host-session=${a.token}` } }) as never, baseEnv)).status).toBe(404);
    expect((await worker.fetch(new Request(`${APP}/keys/agents/revoke`, { method: "POST", headers: { Origin: APP, "Content-Type": "application/x-www-form-urlencoded", Cookie: `__Host-session=${a.token}` }, body: `csrf=${a.csrf}&agentId=${id}` }) as never, baseEnv)).status).toBe(404);
    expect(await grantsOf(a.accountId)).toHaveLength(1);
  });
});

describe("a client's name is text from a stranger", () => {
  it("is cut to 100 characters, a missing name is 'An agent', and the answer is JSON text, never markup (the screen draws it as text)", async () => {
    const a = await person();
    await allow(a.accountId, await client(), `<script>alert(1)</script>"><img src=x>`);
    await allow(a.accountId, await client(), "x".repeat(300));
    await allow(a.accountId, await client(), null);
    const names = (await agentsList(a)).agents.map((x) => x.name);
    expect(names).toContain(`<script>alert(1)</script>"><img src=x>`);
    expect(names).toContain("x".repeat(100));
    expect(names).toContain("An agent");
    expect(names.every((n) => n.length <= 100)).toBe(true);
    expect((await app("/_api/agents", { token: a.token })).headers.get("content-type")).toBe("application/json; charset=utf-8");
  });

  it("puts no secret in the answer: a grant id is only the Revoke handle, and no token, code or client secret appears", async () => {
    const a = await person();
    await allow(a.accountId, await client(), "Mine");
    const [grant] = await grantsOf(a.accountId);
    const shown = await agentsList(a);
    expect(shown.agents).toEqual([{ id: grant!.grantId, name: "Mine", allowedAt: expect.any(String), defaultSpace: null }]);
    expect(shown.text).not.toMatch(/[0-9a-f-]{36}:[A-Za-z0-9_-]{16}:/);
    expect(JSON.stringify(await listMyAgents({ token: a.token }, coreContext()))).not.toMatch(/clientId|userId|encrypted/i);
  });
});

describe("a KV that does not answer", () => {
  it("leaves the keys working and says the agents could not be loaded, never a 500", async () => {
    const a = await person();
    const { env, operations } = withKv(true);
    // The agents' route says unavailable, in fixed words; the keys' route is not affected (the screen shows one message and the keys, browser test).
    const agents = await app("/_api/agents", { token: a.token }, env);
    expect(agents.status).toBe(503);
    expect(await agents.json()).toEqual({ error: { code: "unavailable" } });
    expect(operations.length).toBeGreaterThan(0);
    const keys = await app("/_api/keys", { token: a.token }, env);
    expect(keys.status).toBe(200);
    expect(await keys.text()).not.toContain("KV is not answering");
  });

  it("answers a revoke with a fixed message, and the core answers with a Result, not a throw", async () => {
    const a = await person();
    const { env } = withKv(true);
    const response = await revokeForm(a, "A".repeat(16), {}, env);
    expect(response.location).toBe("/access?done=agent-failed");
    const broken: AgentGrants = { listGrants: () => Promise.reject(new Error("down")), revokeGrant: () => Promise.reject(new Error("down")) };
    const ctx = coreContext(broken);
    expect(await listMyAgents({ token: a.token }, ctx)).toMatchObject({ ok: false, error: { code: "unavailable" } });
    expect(await revokeMyAgent({ token: a.token, csrf: a.csrf, agentId: "A".repeat(16) }, ctx)).toMatchObject({ ok: false, error: { code: "unavailable" } });
    expect(await mayAllowAgent({ accountId: a.accountId, clientId: "c" }, ctx)).toMatchObject({ ok: false, error: { code: "unavailable" } });
  });
});

describe("the Allow rule", () => {
  const ask = async (accountId: string, clientId: string) => {
    const answer = await mayAllowAgent({ accountId, clientId }, coreContext());
    if (!answer.ok) throw new Error(answer.error.message);
    return answer.value;
  };

  it("allows a first client, and names no grant to replace", async () => {
    const a = await person();
    expect(await ask(a.accountId, await client())).toEqual({ allowed: true, replace: [] });
  });

  it("replaces every earlier grant of the same client, so a reconnect never counts twice, and only that client's", async () => {
    const a = await person();
    const same = await client();
    const other = await client();
    await allow(a.accountId, same, "Claude");
    await allow(a.accountId, same, "Claude");
    await allow(a.accountId, other, "Another");
    const before = await grantsOf(a.accountId);
    const mine = before.filter((g) => g.clientId === same).map((g) => g.grantId).sort();
    const decision = await ask(a.accountId, same);
    expect(decision.allowed && [...decision.replace].sort()).toEqual(mine);
    expect(mine).toHaveLength(2);
    // Replacing is done by the library when the Allow page completes: the account then holds one grant of each client.
    await allow(a.accountId, same, "Claude", true);
    const after = await grantsOf(a.accountId);
    expect(after.filter((g) => g.clientId === same)).toHaveLength(1);
    expect(after.filter((g) => g.clientId === other)).toHaveLength(1);
  });

  it("refuses the 11th different client, still allows the 10th and a reconnect of one of the ten", async () => {
    const a = await person();
    const clients: string[] = [];
    for (let i = 0; i < 9; i++) {
      clients.push(await client());
      await allow(a.accountId, clients[i]!, `Agent ${i}`);
    }
    // Nine are held: a tenth is allowed.
    expect(await ask(a.accountId, await client())).toMatchObject({ allowed: true });
    clients.push(await client());
    await allow(a.accountId, clients[9]!, "Agent 9");
    expect(await ask(a.accountId, await client())).toEqual({ allowed: false, reason: "limit" });
    // A reconnect of one of the ten replaces its grant: it is not an 11th.
    expect(await ask(a.accountId, clients[3]!)).toMatchObject({ allowed: true, replace: [expect.any(String)] });
    // The limit is the account's: another account is not affected, and revoking one frees a place.
    const b = await person();
    expect(await ask(b.accountId, await client())).toMatchObject({ allowed: true });
    const [grant] = await grantsOf(a.accountId);
    await agentGrants(baseEnv).revokeGrant(a.accountId, grant!.grantId);
    expect(await ask(a.accountId, await client())).toMatchObject({ allowed: true });
  });

  it("refuses a suspended account, and allows it again once restored", async () => {
    const a = await person();
    const c = await client();
    expect((await setSuspended(a.accountId, true)).status).toBe(200);
    expect(await ask(a.accountId, c)).toEqual({ allowed: false, reason: "suspended" });
    expect((await setSuspended(a.accountId, false)).status).toBe(200);
    expect(await ask(a.accountId, c)).toMatchObject({ allowed: true });
  });

  it("refuses an account that does not exist, and input that is not an account and a client", async () => {
    expect(await ask("00000000-0000-4000-8000-000000000000", "c")).toEqual({ allowed: false, reason: "suspended" });
    for (const input of [{}, { accountId: "x", clientId: "c" }, { accountId: "00000000-0000-4000-8000-000000000000" }, { accountId: "00000000-0000-4000-8000-000000000000", clientId: "" }]) {
      expect(await mayAllowAgent(input, coreContext())).toMatchObject({ ok: false, error: { code: "invalid_request" } });
    }
  });

  it("only ever names the asking account's grants", async () => {
    const a = await person();
    const b = await person();
    const shared = await client();
    await allow(b.accountId, shared, "B's");
    const [theirs] = await grantsOf(b.accountId);
    const decision = await ask(a.accountId, shared);
    expect(decision).toEqual({ allowed: true, replace: [] });
    expect(JSON.stringify(decision)).not.toContain(theirs!.grantId);
  });
});
