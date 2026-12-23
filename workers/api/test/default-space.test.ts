// A stored default space for each key and each allowed agent (T-0229, FDN-097). A publish that names no space goes to the calling credential's default, enforced by the server;
// `space: "personal"` overrides it; a default that cannot be used any more refuses the publish (nothing is published, nothing is redirected). One credential's default never
// touches another's. The person sets any of their own in the app (never from a held session); a key or agent sets only its own. Every call is made over HTTP and over MCP.
import { readSession, setDisplayName, signIn } from "@spectral/core";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import worker from "../src/index";
import { authorizationServer } from "../src/oauth";
import { artifactStore } from "../src/store";
import { call, env, headers, KEY, META, migrate } from "./helpers";

const APP = "https://app.speck.page";
const FOUNDER = "founder-test-key";
const store = () => artifactStore(env);

beforeAll(migrate);
beforeEach(async () => {
  await env.DB.batch(
    ["agent_default_space", "space_members", "spaces", "page_grants", "comment_changes", "comments", "comment_threads", "state_changes", "state_slots", "page_pins", "images", "takedowns", "links", "versions", "artifacts", "sessions", "account_keys", "identities", "accounts"].map((t) =>
      env.DB.prepare(`DELETE FROM ${t}`),
    ),
  );
});

interface Person { accountId: string; key: string; token: string; csrf: string; name: string }
let next = 9100;
async function person(name: string): Promise<Person> {
  const subject = String(next++);
  const made = await (await call("/v1/accounts", { method: "POST", headers: headers(FOUNDER, { "Content-Type": "application/json" }), body: "{}" })).json<{ accountId: string; key: string }>();
  await env.DB.prepare("UPDATE accounts SET github_id = ?, github_login = ? WHERE id = ?").bind(Number(subject), name, made.accountId).run();
  const ctx = { principal: null, store: store(), now: new Date() };
  const signed = await signIn({ provider: "github", subject, name }, ctx);
  if (!signed.ok) throw new Error("sign-in");
  const read = await readSession({ token: signed.value.token }, ctx);
  if (!read.ok) throw new Error("session");
  const named = await setDisplayName({ token: signed.value.token, csrf: read.value.csrf, name }, { store: store(), now: new Date(), viewBase: new URL(env.VIEW_BASE), houseGithubId: undefined });
  if (!named.ok) throw new Error("name");
  return { accountId: made.accountId, key: made.key, token: signed.value.token, csrf: read.value.csrf, name };
}
async function makeSpace(createdBy: Person, name: string) {
  const id = crypto.randomUUID();
  await env.DB.prepare("INSERT INTO spaces (id, name, created_by, created_at) VALUES (?, ?, ?, ?)").bind(id, name, createdBy.accountId, new Date().toISOString()).run();
  return id;
}
const member = (spaceId: string, who: Person, role: string) =>
  env.DB.prepare("INSERT OR REPLACE INTO space_members (space_id, account_id, role, added_at) VALUES (?, ?, ?, ?)").bind(spaceId, who.accountId, role, new Date().toISOString()).run();
const unmember = (spaceId: string, who: Person) => env.DB.prepare("DELETE FROM space_members WHERE space_id = ? AND account_id = ?").bind(spaceId, who.accountId).run();
const suspend = (who: Person, on: boolean) => env.DB.prepare("UPDATE accounts SET suspended_at = ? WHERE id = ?").bind(on ? new Date().toISOString() : null, who.accountId).run();
const artifactCount = async () => (await env.DB.prepare("SELECT COUNT(*) AS n FROM artifacts").first<{ n: number }>())!.n;
const ownerOf = async (id: string) => (await env.DB.prepare("SELECT owner FROM artifacts WHERE id = ?").bind(id).first<{ owner: string }>())!.owner;
const rows = async () => (await env.DB.prepare("SELECT account_id, kind, credential_id, space_id FROM agent_default_space").all<{ account_id: string; kind: string; credential_id: string; space_id: string }>()).results;

interface Said { ok: boolean; status: number; body: any }
async function viaHttp(key: string, method: string, path: string, body?: unknown): Promise<Said> {
  const r = await call(path, { method, headers: headers(key, body === undefined ? {} : { "Content-Type": "application/json" }), ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  return { ok: r.status < 400, status: r.status, body: await r.json() };
}
/** MCP at the app's host with any bearer: a key or an OAuth access token. */
async function viaMcp(key: string, name: string, args: unknown): Promise<Said> {
  const request = new Request(`${APP}/mcp`, {
    method: "POST",
    headers: headers(key, { "Content-Type": "application/json", Accept: "application/json, text/event-stream" }),
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
  });
  const r = await worker.fetch(request as never, env);
  const text = await r.text();
  const result = JSON.parse(text.startsWith("{") ? text : /^data: ([^\r\n]*)/m.exec(text)![1]!).result;
  return { ok: result.isError === false, status: r.status, body: result.structuredContent };
}
const HTML = (text: string) => `<!doctype html>${META}<h1 id="head">A page</h1><p id="body">${text}</p>`;
const publishHttp = (key: string, extra: Record<string, unknown> = {}) => viaHttp(key, "POST", "/v1/artifacts", { title: "Plan", html: HTML("x"), ...extra });
const publishMcp = (key: string, extra: Record<string, unknown> = {}) => viaMcp(key, "publish_artifact", { title: "Plan", html: HTML("x"), ...extra });
const setHttp = (key: string, space: unknown) => viaHttp(key, "PUT", "/v1/default-space", { space });
const setMcp = (key: string, space: unknown) => viaMcp(key, "set_default_space", { space });
const whoHttp = (key: string) => viaHttp(key, "GET", "/v1/whoami");
const whoMcp = (key: string) => viaMcp(key, "whoami", {});
const TRANSPORTS = [["HTTP", publishHttp, setHttp, whoHttp], ["MCP", publishMcp, setMcp, whoMcp]] as const;

// The access token of an OAuth connection of the account, made as the Allow page makes it (each call is a new client, so a new grant).
const b64url = (bytes: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
async function connection(accountId: string): Promise<string> {
  const REDIRECT = "http://127.0.0.1:8123/callback";
  const api = authorizationServer(env).getOAuthApi(env);
  const { clientId } = await api.createClient({ redirectUris: [REDIRECT], clientName: "Test client", tokenEndpointAuthMethod: "none" });
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(32)).buffer);
  const challenge = b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
  const authorize = new URL(`${APP}/authorize`);
  for (const [k, v] of Object.entries({ response_type: "code", client_id: clientId, redirect_uri: REDIRECT, state: "s1", code_challenge: challenge, code_challenge_method: "S256", resource: `${APP}/mcp` })) authorize.searchParams.set(k, v);
  const request = await api.parseAuthRequest(new Request(authorize));
  const { redirectTo } = await api.completeAuthorization({ request, userId: accountId, metadata: { clientName: "Claude" }, scope: [], props: { clientName: "Claude" } });
  const code = new URL(redirectTo).searchParams.get("code")!;
  const token = await worker.fetch(
    new Request(`${APP}/oauth/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: REDIRECT, client_id: clientId, code_verifier: verifier, resource: `${APP}/mcp` }).toString(),
    }) as never,
    env,
  );
  expect(token.status).toBe(200);
  return ((await token.json()) as { access_token: string }).access_token;
}
const inApp = (who: Person, path: string, body?: Record<string, unknown>) =>
  worker.fetch(
    new Request(`${APP}${path}`, body === undefined ? { headers: { Cookie: `__Host-session=${who.token}` } } : { method: "POST", headers: { Cookie: `__Host-session=${who.token}`, Origin: APP, "Content-Type": "application/json" }, body: JSON.stringify({ csrf: who.csrf, ...body }) }) as never,
    env,
  ).then(async (r) => ({ status: r.status, body: (await r.json()) as any }));
const keyIdOf = async (who: Person) => (await inApp(who, "/_api/keys")).body.keys[0].id as string;
const agentIdsOf = async (who: Person) => ((await inApp(who, "/_api/agents")).body.agents as { id: string }[]).map((a) => a.id);

/** The unknown-space answer of a publish and of setting a default (T-0233). */
const UNKNOWN_SPACE = { error: { code: "not_found", message: 'no such space. For the person\'s own pages pass space "personal"; whoami lists the spaces.' } };

/** Ada (Admin, creator), Cy (Contributor), Vic (Viewer), Nia (member of another space only), Sam (nothing). */
async function world() {
  const [ada, cy, vic, nia, sam] = [await person("Ada"), await person("Cy"), await person("Vic"), await person("Nia"), await person("Sam")];
  const spaceId = await makeSpace(ada, "Team <b>one</b>");
  await member(spaceId, ada, "admin");
  await member(spaceId, cy, "contributor");
  await member(spaceId, vic, "viewer");
  const otherSpace = await makeSpace(nia, "Other");
  await member(otherSpace, nia, "admin");
  return { ada, cy, vic, nia, sam, spaceId, otherSpace };
}

describe("who may set a default, and the one unknown-space answer", () => {
  for (const [via, , set, who] of TRANSPORTS) {
    it(`${via}: a Contributor and an Admin set it and the answer names the space; whoami says it; "personal" clears it`, async () => {
      const w = await world();
      for (const p of [w.cy, w.ada]) {
        const done = await set(p.key, w.spaceId);
        expect(done.body, via).toEqual({ space: { id: w.spaceId, name: "Team <b>one</b>" } });
        expect((await who(p.key)).body.defaultSpace).toEqual({ id: w.spaceId, name: "Team <b>one</b>" });
      }
      expect(await set(w.cy.key, "personal")).toMatchObject({ ok: true, body: { space: null } });
      expect((await who(w.cy.key)).body.defaultSpace).toBeNull();
      expect(await rows()).toHaveLength(1);
    });

    it(`${via}: a Viewer, a non-member, an unknown id, an account's id, a house key and a wrong shape get the answer an unknown space gets, byte for byte, and nothing is stored`, async () => {
      const w = await world();
      const unknown = await set(w.cy.key, crypto.randomUUID());
      expect(unknown.body).toEqual(UNKNOWN_SPACE);
      for (const [label, key, space] of [
        ["viewer", w.vic.key, w.spaceId],
        ["not a member", w.sam.key, w.spaceId],
        ["member of another", w.nia.key, w.spaceId],
        ["an account id", w.cy.key, w.ada.accountId],
        ["not an id", w.cy.key, "team"],
        ["not a string (T-0230)", w.cy.key, 5 as unknown as string],
        ["null (T-0230)", w.cy.key, null as unknown as string],
        ["a house key", KEY, w.spaceId],
      ] as const) {
        const got = await set(key, space);
        expect([got.status, got.body], label).toEqual([unknown.status, unknown.body]);
      }
      expect(await rows()).toEqual([]);
    });
  }

  it("every unusable value gets the same bytes on publish and on set, over HTTP and over MCP (T-0233)", async () => {
    const w = await world();
    const http = async (method: string, path: string, body: unknown) => {
      const r = await call(path, { method, headers: headers(w.vic.key, { "Content-Type": "application/json" }), body: JSON.stringify(body) });
      return `${r.status} ${await r.text()}`;
    };
    const mcp = async (name: string, args: unknown) => JSON.stringify((await viaMcp(w.vic.key, name, args)).body);
    const said = new Map<string, Set<string>>();
    const keep = (route: string, answer: string) => said.set(route, (said.get(route) ?? new Set()).add(answer));
    // A Viewer's own space, another's space, an id that is nothing, an account's id, junk, empty and a value that is not a string.
    for (const space of [w.spaceId, w.otherSpace, crypto.randomUUID(), w.ada.accountId, "junk", "", 5]) {
      keep("publish HTTP", await http("POST", "/v1/artifacts", { title: "Plan", html: HTML("x"), space }));
      keep("set HTTP", await http("PUT", "/v1/default-space", { space }));
      // A `space` that is not a string never reaches the tool: MCP's own schema refuses it.
      if (typeof space !== "string") continue;
      keep("publish MCP", await mcp("publish_artifact", { title: "Plan", html: HTML("x"), space }));
      keep("set MCP", await mcp("set_default_space", { space }));
    }
    for (const route of ["publish HTTP", "set HTTP"]) expect([...said.get(route)!], route).toEqual([`404 ${JSON.stringify(UNKNOWN_SPACE)}`]);
    for (const route of ["publish MCP", "set MCP"]) expect([...said.get(route)!], route).toEqual([JSON.stringify(UNKNOWN_SPACE)]);
    expect(await artifactCount()).toBe(0);
    expect(await rows()).toEqual([]);
  });

  it("a space is the answer's name, not another: the key and the viewer see each their own", async () => {
    const w = await world();
    expect((await setHttp(w.cy.key, w.spaceId)).body.space.id).toBe(w.spaceId);
    expect((await setHttp(w.cy.key, "")).status).toBe(404);
  });
});

describe("publishing with no space named", () => {
  for (const [via, publish, set, who] of TRANSPORTS) {
    it(`${via}: goes to the credential's default, the answer says where; "personal" overrides it; clearing returns to the person's own pages`, async () => {
      const w = await world();
      expect((await publish(w.cy.key)).body.space).toBeNull();
      await set(w.cy.key, w.spaceId);
      const into = await publish(w.cy.key);
      expect(into.ok, JSON.stringify(into.body)).toBe(true);
      expect(into.body).toMatchObject({ visibility: "restricted", space: { id: w.spaceId, name: "Team <b>one</b>" } });
      expect(await ownerOf(into.body.artifactId)).toBe(w.spaceId);
      const own = await publish(w.cy.key, { space: "personal" });
      expect(own.body.space).toBeNull();
      expect(await ownerOf(own.body.artifactId)).toBe(w.cy.accountId);
      // An explicit space still wins, and an explicit one the person cannot use is the unknown answer, not the default.
      expect((await publish(w.cy.key, { space: w.otherSpace })).body).toEqual(UNKNOWN_SPACE);
      await set(w.cy.key, "personal");
      const back = await publish(w.cy.key);
      expect(back.body.space).toBeNull();
      expect(await ownerOf(back.body.artifactId)).toBe(w.cy.accountId);
      expect((await who(w.cy.key)).body.defaultSpace).toBeNull();
    });

    it(`${via}: "personal" is accepted in any letter case, to publish and to clear a default (T-0230, S-9)`, async () => {
      const w = await world();
      await set(w.cy.key, w.spaceId);
      const own = await publish(w.cy.key, { space: "Personal" });
      expect(own.ok, JSON.stringify(own.body)).toBe(true);
      expect(own.body.space).toBeNull();
      expect(await ownerOf(own.body.artifactId)).toBe(w.cy.accountId);
      expect((await publish(w.cy.key, { space: "PERSONAL" })).body.space).toBeNull();
      expect(await set(w.cy.key, "Personal")).toMatchObject({ ok: true, body: { space: null } });
      expect((await who(w.cy.key)).body.defaultSpace).toBeNull();
      expect(await rows()).toEqual([]);
    });

    it(`${via}: a default that can no longer be used refuses with words that name no space, publishes nothing and is not changed`, async () => {
      const w = await world();
      for (const [label, undo, redo] of [
        ["removed from the space", () => unmember(w.spaceId, w.cy), () => member(w.spaceId, w.cy, "contributor")],
        ["lowered to Viewer", () => member(w.spaceId, w.cy, "viewer"), () => member(w.spaceId, w.cy, "contributor")],
        ["the creator suspended", () => suspend(w.ada, true), () => suspend(w.ada, false)],
      ] as const) {
        await set(w.cy.key, w.spaceId);
        const before = await artifactCount();
        await undo();
        const refused = await publish(w.cy.key);
        expect([refused.ok, refused.body.error.code], label).toEqual([false, "refused"]);
        if (via === "HTTP") expect(refused.status, label).toBe(403);
        expect(JSON.stringify(refused.body), label).not.toContain(w.spaceId);
        expect(JSON.stringify(refused.body), label).not.toContain("Team");
        expect(refused.body.error.message).toContain('"personal"');
        expect(await artifactCount(), label).toBe(before);
        expect(await rows(), label).toHaveLength(1);
        // whoami does not describe a space the person cannot use, and "personal" still publishes to their own pages.
        expect((await who(w.cy.key)).body.defaultSpace, label).toBeNull();
        expect((await publish(w.cy.key, { space: "personal" })).ok, label).toBe(true);
        await redo();
        expect((await publish(w.cy.key)).body.space, label).toMatchObject({ id: w.spaceId });
      }
      // The space deleted.
      await env.DB.batch([env.DB.prepare("DELETE FROM space_members WHERE space_id = ?").bind(w.spaceId), env.DB.prepare("DELETE FROM spaces WHERE id = ?").bind(w.spaceId)]);
      const before = await artifactCount();
      expect((await publish(w.cy.key)).body.error.code).toBe("refused");
      expect(await artifactCount()).toBe(before);
    });
  }

  it("a default is for one credential: another key of the same account, and an allowed agent, are not affected, and each can have its own", async () => {
    const w = await world();
    const second = await (await call(`/v1/accounts/${w.cy.accountId}/keys`, { method: "POST", headers: headers(FOUNDER, { "Content-Type": "application/json" }), body: JSON.stringify({ name: "second" }) })).json<{ key: string }>();
    const token = await connection(w.cy.accountId);
    await setHttp(w.cy.key, w.spaceId);
    for (const [label, publish] of [["second key over HTTP", () => publishHttp(second.key)], ["second key over MCP", () => publishMcp(second.key)], ["agent", () => publishMcp(token)]] as const) {
      const got = await publish();
      expect(got.ok, label).toBe(true);
      expect(got.body.space, label).toBeNull();
    }
    // The agent sets its own, over MCP: the key and the second key are not changed.
    expect((await setMcp(token, w.spaceId)).body).toEqual({ space: { id: w.spaceId, name: "Team <b>one</b>" } });
    expect((await publishMcp(token)).body.space).toMatchObject({ id: w.spaceId });
    expect((await whoMcp(token)).body.defaultSpace).toMatchObject({ id: w.spaceId });
    expect((await publishHttp(second.key)).body.space).toBeNull();
    const all = await rows();
    expect(all.map((r) => r.kind).sort()).toEqual(["agent", "key"]);
    // Another connection of the same account has none.
    const other = await connection(w.cy.accountId);
    expect((await publishMcp(other)).body.space).toBeNull();
    expect((await whoMcp(other)).body.defaultSpace).toBeNull();
    // The agent clears its own and goes back to the person's own pages; the key keeps its.
    await setMcp(token, "personal");
    expect((await publishMcp(token)).body.space).toBeNull();
    expect((await publishHttp(w.cy.key)).body.space).toMatchObject({ id: w.spaceId });
  });
});

describe("the person, in the app", () => {
  it("sets and clears the default of their own key and agent; the Access lists carry it; the name is only for a space they still belong to", async () => {
    const w = await world();
    const token = await connection(w.cy.accountId);
    const keyId = await keyIdOf(w.cy);
    const [agentId] = await agentIdsOf(w.cy);
    expect((await inApp(w.cy, "/_api/keys")).body.keys[0].defaultSpace).toBeNull();
    expect(await inApp(w.cy, "/_api/default-space", { kind: "key", id: keyId, space: w.spaceId })).toEqual({ status: 200, body: { space: { id: w.spaceId, name: "Team <b>one</b>" } } });
    expect((await inApp(w.cy, "/_api/default-space", { kind: "agent", id: agentId, space: w.spaceId })).status).toBe(200);
    expect((await inApp(w.cy, "/_api/keys")).body.keys[0].defaultSpace).toEqual({ id: w.spaceId, name: "Team <b>one</b>", usable: true });
    expect((await inApp(w.cy, "/_api/agents")).body.agents[0].defaultSpace).toEqual({ id: w.spaceId, name: "Team <b>one</b>", usable: true });
    // What it does: a publish with that key, and with that agent, lands in the space.
    expect((await publishHttp(w.cy.key)).body.space).toMatchObject({ id: w.spaceId });
    expect((await publishMcp(token)).body.space).toMatchObject({ id: w.spaceId });
    // Lowered to Viewer: still named (they belong), no longer usable. Removed: not named.
    await member(w.spaceId, w.cy, "viewer");
    expect((await inApp(w.cy, "/_api/keys")).body.keys[0].defaultSpace).toEqual({ id: w.spaceId, name: "Team <b>one</b>", usable: false });
    await unmember(w.spaceId, w.cy);
    expect((await inApp(w.cy, "/_api/keys")).body.keys[0].defaultSpace).toEqual({ id: w.spaceId, name: null, usable: false });
    await member(w.spaceId, w.cy, "contributor");
    expect(await inApp(w.cy, "/_api/default-space", { kind: "key", id: keyId, space: null })).toEqual({ status: 200, body: { space: null } });
    expect((await inApp(w.cy, "/_api/keys")).body.keys[0].defaultSpace).toBeNull();
    expect((await publishHttp(w.cy.key)).body.space).toBeNull();
  });

  it("answers unknown for a space the person may not publish in, and for another account's key or agent, and a held session is refused", async () => {
    const w = await world();
    await connection(w.nia.accountId);
    const mine = await keyIdOf(w.cy);
    const theirKey = await keyIdOf(w.nia);
    const [theirAgent] = await agentIdsOf(w.nia);
    const unknownSpace = await inApp(w.cy, "/_api/default-space", { kind: "key", id: mine, space: crypto.randomUUID() });
    expect(unknownSpace.status).toBe(404);
    for (const space of [w.otherSpace, w.ada.accountId]) expect(await inApp(w.cy, "/_api/default-space", { kind: "key", id: mine, space })).toEqual(unknownSpace);
    expect(await inApp(w.vic, "/_api/default-space", { kind: "key", id: await keyIdOf(w.vic), space: w.spaceId })).toEqual(unknownSpace);
    expect(await inApp(w.cy, "/_api/default-space", { kind: "key", id: theirKey, space: w.spaceId })).toEqual({ status: 404, body: { error: { code: "not_found", message: "no such key" } } });
    expect((await inApp(w.cy, "/_api/default-space", { kind: "agent", id: theirAgent!, space: w.spaceId })).status).toBe(404);
    expect((await inApp(w.cy, "/_api/default-space", { kind: "other", id: mine, space: w.spaceId })).status).toBe(400);
    expect(await rows()).toEqual([]);
    // A held session (FDN-096) points no credential at a space, nor clears one.
    await env.DB.prepare("UPDATE accounts SET email_joined_at = ? WHERE id = ?").bind(new Date(Date.now() - 60_000).toISOString(), w.cy.accountId).run();
    await env.DB.prepare("UPDATE identities SET created_at = ? WHERE account_id = ?").bind(new Date().toISOString(), w.cy.accountId).run();
    expect(await inApp(w.cy, "/_api/default-space", { kind: "key", id: mine, space: w.spaceId })).toEqual({ status: 403, body: { error: { code: "held" } } });
    expect(await rows()).toEqual([]);
    // Clearing is refused the same way, and the row stays (T-0230, S-11).
    await setHttp(w.cy.key, w.spaceId);
    expect(await rows()).toHaveLength(1);
    expect(await inApp(w.cy, "/_api/default-space", { kind: "key", id: mine, space: null })).toEqual({ status: 403, body: { error: { code: "held" } } });
    expect(await rows()).toHaveLength(1);
    // Without a session or a form token, nothing is changed.
    const noToken = await worker.fetch(new Request(`${APP}/_api/default-space`, { method: "POST", headers: { Origin: APP, "Content-Type": "application/json" }, body: JSON.stringify({ kind: "key", id: mine, space: w.spaceId }) }) as never, env);
    expect(noToken.status).toBe(401);
  });

  it("revoking a key or an agent forgets its default, and a leftover row of a revoked one is never listed or read", async () => {
    const w = await world();
    const second = await (await call(`/v1/accounts/${w.cy.accountId}/keys`, { method: "POST", headers: headers(FOUNDER, { "Content-Type": "application/json" }), body: JSON.stringify({ name: "second" }) })).json<{ key: string }>();
    const token = await connection(w.cy.accountId);
    const [agentId] = await agentIdsOf(w.cy);
    const keys = (await inApp(w.cy, "/_api/keys")).body.keys as { id: string; name: string }[];
    const secondId = keys.find((k) => k.name === "second")!.id;
    await setHttp(second.key, w.spaceId);
    await setMcp(token, w.spaceId);
    expect(await rows()).toHaveLength(2);
    expect((await inApp(w.cy, "/_api/keys/revoke", { keyId: secondId })).status).toBe(200);
    expect((await inApp(w.cy, "/_api/agents/revoke", { agentId })).status).toBe(200);
    expect(await rows()).toEqual([]);
    expect((await publishHttp(second.key)).status).toBe(401);
    expect((await worker.fetch(new Request(`${APP}/mcp`, { method: "POST", headers: headers(token, { "Content-Type": "application/json", Accept: "application/json, text/event-stream" }), body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }) }) as never, env)).status).toBe(401);
    // A row put back by hand for the revoked key is not shown, and a new key never has it.
    await env.DB.prepare("INSERT INTO agent_default_space (account_id, kind, credential_id, space_id, set_at) VALUES (?, 'key', ?, ?, ?)").bind(w.cy.accountId, secondId, w.spaceId, new Date().toISOString()).run();
    const listed = (await inApp(w.cy, "/_api/keys")).body.keys as { id: string; inUse: boolean; defaultSpace: unknown }[];
    expect(listed.find((k) => k.id === secondId)).toMatchObject({ inUse: false, defaultSpace: null });
    const fresh = await (await call(`/v1/accounts/${w.cy.accountId}/keys`, { method: "POST", headers: headers(FOUNDER, { "Content-Type": "application/json" }), body: JSON.stringify({ name: "fresh" }) })).json<{ key: string }>();
    expect((await publishHttp(fresh.key)).body.space).toBeNull();
  });
});
