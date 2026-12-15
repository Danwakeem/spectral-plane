// Accounts that own pages, and personal keys (T-0061, R-0010 §6.1). One test per line of the task's
// threat model. Every key here is made up for the test, except the ones the founder key makes.
import { sha256Hex } from "@spectral/core";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { flagDistinctId, resetFlags } from "../src/flags";
import { call, E2E_KEY, env, headers, httpPublish, KEY, linkIdOf, META, migrate, OTHER_KEY, tool } from "./helpers";

const FOUNDER = "founder-test-key";
const PNG = btoa(String.fromCharCode(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...new Array(40).fill(7)));
const page = (title: string) => ({ title, html: `<!doctype html>${META}<p>${title}</p>` });

let asked: Array<{ distinct_id?: string; flag_keys_to_evaluate: string[] }>;
beforeAll(migrate);
beforeEach(() => {
  resetFlags();
  asked = [];
  // Every flag is on, so that the core's rules are what refuses.
  vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
    const body = JSON.parse(init!.body as string);
    asked.push(body);
    return Response.json({
      flags: Object.fromEntries(body.flag_keys_to_evaluate.map((k: string) => [k, { enabled: k !== "spectral-profiles" }])),
      errorsWhileComputingFlags: false,
    });
  });
});
afterEach(() => vi.restoreAllMocks());

const post = (path: string, body: unknown, key: string | null, extra: Record<string, string> = {}) =>
  call(path, {
    method: "POST",
    headers: headers(key, { "Content-Type": "application/json", ...extra }),
    body: JSON.stringify(body),
  });

interface Issued { accountId: string; keyId: string; key: string }
async function makeAccount(name?: string): Promise<Issued> {
  const response = await post("/v1/accounts", name ? { name } : {}, FOUNDER);
  expect(response.status).toBe(201);
  return response.json<Issued>();
}
const makeKey = (accountId: string) => post(`/v1/accounts/${accountId}/keys`, {}, FOUNDER);
const revoke = (accountId: string, keyId: string) => post(`/v1/accounts/${accountId}/keys/${keyId}/revoke`, {}, FOUNDER);

async function publish(title: string, key: string): Promise<{ artifactId: string; link: string }> {
  const response = await httpPublish(page(title), key);
  expect(response.status).toBe(201);
  const body = await response.json<{ artifactId: string; viewUrl: string }>();
  return { artifactId: body.artifactId, link: linkIdOf(body.viewUrl) };
}
const listIds = async (key: string, query = "") =>
  ((await (await call(`/v1/artifacts${query}`, { headers: headers(key) })).json<any>()).artifacts as any[]).map((a) => a.artifactId);

/** Every way a caller may touch one page, over HTTP and MCP. Each answers [status or isError, body]. */
async function touch(key: string, id: string, link: string, takedownId = 1) {
  const j = (path: string, body: unknown = {}) => post(path, body, key);
  const out: Record<string, unknown> = {};
  const http = async (name: string, r: Response) => (out[`http ${name}`] = [r.status, await r.json()]);
  const mcp = async (name: string, tool_: string, args: unknown) => {
    const r = await tool(tool_, args, key);
    out[`mcp ${name}`] = [r.isError, r.structuredContent];
  };
  await http("get", await call(`/v1/artifacts/${id}`, { headers: headers(key) }));
  await http("lookup", await j("/v1/artifacts/lookup", { link }));
  await http("read", await call(`/v1/artifacts/${id}/versions/1`, { headers: headers(key) }));
  await http("revise", await j(`/v1/artifacts/${id}/versions`, { baseVersion: 1, ...page("hijack") }));
  await http("take-down", await j(`/v1/artifacts/${id}/take-down`));
  await http("put-back", await j(`/v1/artifacts/${id}/put-back`, { takedownId }));
  await http("image", await j(`/v1/artifacts/${id}/images`, { imageBase64: PNG }));
  await http("set state", await j(`/v1/artifacts/${id}/state`, { key: "k", value: 1, baseSeq: 0 }));
  await http("read state", await j(`/v1/artifacts/${id}/state/read`));
  await mcp("get", "get_artifact", { artifactId: id });
  await mcp("lookup", "get_artifact", { link });
  await mcp("read", "read_artifact", { artifactId: id, version: 1 });
  await mcp("revise", "revise_artifact", { artifactId: id, baseVersion: 1, ...page("hijack") });
  await mcp("take-down", "take_down_artifact", { artifactId: id });
  await mcp("put-back", "put_back_artifact", { artifactId: id, takedownId });
  await mcp("image", "add_preview_image", { artifactId: id, imageBase64: PNG });
  await mcp("set state", "set_state", { artifactId: id, key: "k", value: 1, baseSeq: 0 });
  await mcp("read state", "read_state", { artifactId: id });
  await mcp("wait", "wait_for_state", { artifactId: id, afterSeq: 0 });
  return out;
}

describe("a person's key", () => {
  it("publishes, lists only its own pages, updates, takes down and puts back, over HTTP and MCP; whoami says user:<id>", async () => {
    const { accountId, key } = await makeAccount("laptop");
    await publish("house page", KEY);
    const mine = await publish("mine", key);

    expect(await (await call("/v1/whoami", { headers: headers(key) })).json()).toEqual({ label: `user:${accountId}`, via: "account-key" });
    expect((await tool("whoami", {}, key)).structuredContent).toEqual({ label: `user:${accountId}`, via: "account-key" });

    expect(await listIds(key)).toEqual([mine.artifactId]);
    expect((await tool("list_artifacts", {}, key)).structuredContent.artifacts.map((a: any) => a.artifactId)).toEqual([mine.artifactId]);
    const got = await (await call(`/v1/artifacts/${mine.artifactId}`, { headers: headers(key) })).json<any>();
    expect(got).toMatchObject({ artifactId: mine.artifactId, createdBy: `user:${accountId}` });
    expect(got).not.toHaveProperty("owner");
    expect((await post("/v1/artifacts/lookup", { link: mine.link }, key)).status).toBe(200);

    // Update, over HTTP and over MCP.
    expect((await post(`/v1/artifacts/${mine.artifactId}/versions`, { baseVersion: 1, ...page("v2") }, key)).status).toBe(201);
    const revised = await tool("revise_artifact", { artifactId: mine.artifactId, baseVersion: 2, ...page("v3") }, key);
    expect(revised.isError).toBe(false);
    expect(revised.structuredContent).toMatchObject({ version: 3 });

    // State and a preview image.
    expect((await post(`/v1/artifacts/${mine.artifactId}/state`, { key: "k", value: 1, baseSeq: 0 }, key)).status).toBe(200);
    expect((await tool("read_state", { artifactId: mine.artifactId }, key)).structuredContent.slots).toHaveLength(1);
    expect((await post(`/v1/artifacts/${mine.artifactId}/images`, { imageBase64: PNG }, key)).status).toBe(201);

    // Take down and put back, over HTTP then MCP.
    const down = await (await post(`/v1/artifacts/${mine.artifactId}/take-down`, {}, key)).json<{ takedownId: number }>();
    expect((await listed(key))[0]).toMatchObject({ live: false });
    expect((await post(`/v1/artifacts/${mine.artifactId}/put-back`, { takedownId: down.takedownId }, key)).status).toBe(200);
    const down2 = await tool("take_down_artifact", { artifactId: mine.artifactId }, key);
    expect(down2.isError).toBe(false);
    const back = await tool("put_back_artifact", { artifactId: mine.artifactId, takedownId: down2.structuredContent.takedownId }, key);
    expect(back.isError).toBe(false);
    expect((await listed(key))[0]).toMatchObject({ live: true });

    // The page got its owner, and a feature flag sees `user:<id>`, never `guest`.
    expect(await env.DB.prepare("SELECT owner FROM artifacts WHERE id = ?").bind(mine.artifactId).first("owner")).toBe(accountId);
    expect(asked.length).toBeGreaterThan(0);
    for (const request of asked) expect(request.distinct_id).toBe(`user:${accountId}`);
  });

  const listed = async (key: string) => (await (await call("/v1/artifacts", { headers: headers(key) })).json<any>()).artifacts as any[];

  it("is given the flag id user:<id>, not guest", () => {
    expect(flagDistinctId({ label: "user:0194f1a2-0000-7000-8000-000000000000", via: "account-key" })).toBe("user:0194f1a2-0000-7000-8000-000000000000");
    expect(flagDistinctId({ label: "user:Alice" })).toBe("guest");
    expect(flagDistinctId({ label: "founder" })).toBe("guest");
  });

  it("gets not_found, the same as for an unknown page, for a house page, an e2e page and another account's page", async () => {
    const a = await makeAccount();
    const b = await makeAccount();
    const pages = [await publish("house", KEY), await publish("e2e", E2E_KEY), await publish("theirs", b.key)];
    const unknown = await touch(a.key, "0194f1a2-0000-7000-8000-000000000000", "abcdefghjkmnpqrstvwxyz0123", 1);
    for (const p of pages) {
      const got = await touch(a.key, p.artifactId, p.link);
      expect(got).toEqual(unknown);
      for (const [name, [failed, body]] of Object.entries(got) as [string, [unknown, any]][]) {
        expect(failed, name).not.toBe(false);
        expect(failed === true || failed === 404, name).toBe(true);
        expect(body.error.code, name).toBe("not_found");
      }
    }
    expect(await listIds(a.key)).toEqual([]);
  });

  it("never sees a page it does not own through a list, however it pages", async () => {
    const a = await makeAccount();
    const b = await makeAccount();
    const mineFirst = await publish("a1", a.key);
    await publish("house", KEY);
    await publish("e2e", E2E_KEY);
    await publish("theirs 1", b.key);
    await publish("theirs 2", b.key);
    const mineLast = await publish("a2", a.key);
    expect(await listIds(a.key)).toEqual([mineLast.artifactId, mineFirst.artifactId]);
    const first = await (await call("/v1/artifacts?limit=1", { headers: headers(a.key) })).json<any>();
    expect(first.artifacts.map((x: any) => x.artifactId)).toEqual([mineLast.artifactId]);
    // A cursor taken from another caller's list shows nothing of anyone else's.
    expect(await listIds(a.key, `?before=${first.next}`)).toEqual([mineFirst.artifactId]);
    const theirs = await (await call("/v1/artifacts?limit=1", { headers: headers(b.key) })).json<any>();
    expect(theirs.next).not.toBeNull();
    expect(await listIds(a.key, `?before=${theirs.next}`)).toEqual([mineFirst.artifactId]);
  });
});

describe("a house key and e2e", () => {
  it("get not_found for a person's page, and do not see it in a list", async () => {
    const a = await makeAccount();
    const mine = await publish("mine", a.key);
    // The founder key is not here since T-0062: it reaches a person's page (limits.test.ts).
    for (const key of [KEY, OTHER_KEY, E2E_KEY]) {
      expect(await touch(key, mine.artifactId, mine.link), key).toEqual(
        await touch(key, "0194f1a2-0000-7000-8000-000000000000", "abcdefghjkmnpqrstvwxyz0123", 1),
      );
      expect(await listIds(key), key).not.toContain(mine.artifactId);
    }
    // The person's page is untouched by all of that.
    expect(await listIds(a.key)).toEqual([mine.artifactId]);
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM takedowns WHERE artifact_id = ?").bind(mine.artifactId).first("n")).toBe(0);
    expect(await env.DB.prepare("SELECT current_version FROM artifacts WHERE id = ?").bind(mine.artifactId).first("current_version")).toBe(1);
  });

  it("still act on house pages as before, and a page without an owner stays a house page", async () => {
    const house = await publish("house", KEY);
    expect(await env.DB.prepare("SELECT owner FROM artifacts WHERE id = ?").bind(house.artifactId).first("owner")).toBeNull();
    expect((await call(`/v1/artifacts/${house.artifactId}`, { headers: headers(OTHER_KEY) })).status).toBe(200);
    expect((await call(`/v1/artifacts/${house.artifactId}`, { headers: headers(E2E_KEY) })).status).toBe(404);
  });
});

describe("revoking and limits", () => {
  it("refuses a revoked key with 401 on the next request, and leaves the account's other key working", async () => {
    const a = await makeAccount();
    const second = await (await makeKey(a.accountId)).json<Issued>();
    expect(second.accountId).toBe(a.accountId);
    expect((await call("/v1/whoami", { headers: headers(a.key) })).status).toBe(200);
    const revoked = await revoke(a.accountId, a.keyId);
    expect(revoked.status).toBe(200);
    expect(await revoked.json()).toEqual({ accountId: a.accountId, keyId: a.keyId, revoked: true });
    const after = await call("/v1/artifacts", { headers: headers(a.key) });
    expect(after.status).toBe(401);
    expect(after.headers.get("WWW-Authenticate")).toBe("Bearer");
    expect((await httpPublish(page("x"), a.key)).status).toBe(401);
    expect((await tool("whoami", {}, a.key)).structuredContent.error.code).toBe("unauthorized");
    expect((await call("/v1/whoami", { headers: headers(second.key) })).status).toBe(200);
    // Revoking again is fine; a key of another account, or a made-up one, is not found and nothing changes.
    expect((await revoke(a.accountId, a.keyId)).status).toBe(200);
    const b = await makeAccount();
    expect((await revoke(b.accountId, second.keyId)).status).toBe(404);
    expect((await call("/v1/whoami", { headers: headers(second.key) })).status).toBe(200);
    expect((await revoke(a.accountId, "not-a-key-id")).status).toBe(400);
    expect((await revoke("0194f1a2-0000-7000-8000-000000000000", second.keyId)).status).toBe(404);
  });

  it("refuses a sixth live key for one account, and takes one again after a revoke; another account is not counted", async () => {
    const a = await makeAccount();
    const keys = [a];
    for (let i = 0; i < 4; i++) keys.push(await (await makeKey(a.accountId)).json<Issued>());
    const sixth = await makeKey(a.accountId);
    expect(sixth.status).toBe(409);
    expect(JSON.stringify(await sixth.json())).not.toMatch(/"key"/);
    expect((await tool("create_account_key", { accountId: a.accountId }, FOUNDER)).isError).toBe(true);
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM account_keys WHERE account_id = ?").bind(a.accountId).first("n")).toBe(5);
    expect((await revoke(a.accountId, keys[2]!.keyId)).status).toBe(200);
    const again = await tool("create_account_key", { accountId: a.accountId, name: "mcp" }, FOUNDER);
    expect(again.isError).toBe(false);
    expect((await call("/v1/whoami", { headers: headers(again.structuredContent.key) })).status).toBe(200);
    expect((await makeKey(a.accountId)).status).toBe(409);
    await makeAccount(); // an account of its own has its own five
    expect((await makeKey("0194f1a2-0000-7000-8000-000000000000")).status).toBe(404);
  });

  it("makes a key that acts as its own account and never as another", async () => {
    const a = await makeAccount();
    const b = await makeAccount();
    const second = await (await makeKey(b.accountId)).json<Issued>();
    const mineA = await publish("a", a.key);
    const mineB = await publish("b", second.key);
    expect(await listIds(b.key)).toEqual([mineB.artifactId]);
    expect(await listIds(second.key)).toEqual([mineB.artifactId]);
    expect(await listIds(a.key)).toEqual([mineA.artifactId]);
    // The body cannot name an account for a key to act as.
    const whoami = await (await call("/v1/whoami", { headers: headers(second.key) })).json<any>();
    expect(whoami.label).toBe(`user:${b.accountId}`);
  });
});

describe("only the founder key makes accounts and keys", () => {
  const routes = (accountId: string, keyId: string): Array<[string, unknown]> => [
    ["/v1/accounts", {}],
    [`/v1/accounts/${accountId}/keys`, {}],
    [`/v1/accounts/${accountId}/keys/${keyId}/revoke`, {}],
  ];
  const mcpCalls = (accountId: string, keyId: string): Array<[string, unknown]> => [
    ["create_account", {}],
    ["create_account_key", { accountId }],
    ["revoke_account_key", { accountId, keyId }],
  ];

  it("answers a house key, e2e, a person's key and no key as an unknown route, and changes nothing", async () => {
    const a = await makeAccount();
    const counts = async () => [
      await env.DB.prepare("SELECT COUNT(*) AS n FROM accounts").first("n"),
      await env.DB.prepare("SELECT COUNT(*) AS n FROM account_keys WHERE revoked_at IS NULL").first("n"),
    ];
    const before = await counts();
    const unknownRoute = await call("/v1/nothing", { method: "POST", headers: headers(KEY), body: "{}" });
    const expected = await unknownRoute.json<any>();
    for (const key of [KEY, OTHER_KEY, E2E_KEY, a.key, null]) {
      for (const [path, body] of routes(a.accountId, a.keyId)) {
        const response = await post(path, body, key);
        expect(response.status, `${key} ${path}`).toBe(404);
        expect(await response.json(), `${key} ${path}`).toEqual(expected);
      }
      for (const [name, args] of mcpCalls(a.accountId, a.keyId)) {
        const result = await tool(name, args, key);
        expect(result.isError, `${key} ${name}`).toBe(true);
        expect(result.structuredContent, `${key} ${name}`).toEqual(expected);
      }
    }
    expect(await counts()).toEqual(before);
    expect((await call("/v1/whoami", { headers: headers(a.key) })).status).toBe(200);
  });

  it("does not let a web page use the founder key", async () => {
    const count = () => env.DB.prepare("SELECT COUNT(*) AS n FROM accounts").first("n");
    const before = await count();
    for (const extra of [{ Origin: "https://evil.example" }, { "Sec-Fetch-Site": "cross-site" }] as Record<string, string>[]) {
      const response = await post("/v1/accounts", {}, FOUNDER, extra);
      expect(response.status).toBe(404);
    }
    expect(await count()).toBe(before);
  });

  it("works for the founder key over MCP, and the account's key then works", async () => {
    const made = await tool("create_account", { name: "phone" }, FOUNDER);
    expect(made.isError).toBe(false);
    const { accountId, keyId, key } = made.structuredContent as Issued;
    expect((await tool("whoami", {}, key)).structuredContent.label).toBe(`user:${accountId}`);
    expect((await tool("revoke_account_key", { accountId, keyId }, FOUNDER)).isError).toBe(false);
    expect((await tool("whoami", {}, key)).structuredContent.error.code).toBe("unauthorized");
    expect((await post("/v1/accounts", { name: "x".repeat(65) }, FOUNDER)).status).toBe(400);
  });
});

describe("a new key is shown once", () => {
  it("is stored only as its SHA-256 fingerprint, and appears in no other answer or row", async () => {
    const a = await makeAccount("first");
    const second = await (await makeKey(a.accountId)).json<Issued>();
    const rows = (await env.DB.prepare("SELECT * FROM account_keys").all<any>()).results;
    const dump = JSON.stringify(rows) + JSON.stringify((await env.DB.prepare("SELECT * FROM accounts").all()).results);
    for (const issued of [a, second]) {
      expect(dump).not.toContain(issued.key);
      expect(rows.find((r) => r.id === issued.keyId)).toMatchObject({
        fingerprint: await sha256Hex(issued.key),
        account_id: a.accountId,
      });
    }
    // Using the key, listing, looking it up and publishing never answer with it.
    const mine = await publish("mine", a.key);
    const answers = [
      await (await call("/v1/whoami", { headers: headers(a.key) })).text(),
      await (await call("/v1/artifacts", { headers: headers(a.key) })).text(),
      await (await call(`/v1/artifacts/${mine.artifactId}`, { headers: headers(a.key) })).text(),
      await (await revoke(a.accountId, second.keyId)).text(),
      JSON.stringify((await tool("list_artifacts", {}, a.key)).structuredContent),
    ];
    for (const text of answers) {
      expect(text).not.toContain(a.key);
      expect(text).not.toContain(second.key);
      expect(text).not.toContain(await sha256Hex(a.key));
    }
    // No request a flag makes names a key or its fingerprint.
    expect(JSON.stringify(asked)).not.toContain(a.key);
    expect(JSON.stringify(asked)).not.toContain(await sha256Hex(a.key));
  });

  it("is not accepted as a bare fingerprint, and a different key of the same shape opens nothing", async () => {
    const a = await makeAccount();
    expect((await call("/v1/whoami", { headers: headers(await sha256Hex(a.key)) })).status).toBe(401);
    expect((await call("/v1/whoami", { headers: headers(`${a.key}x`) })).status).toBe(401);
    expect((await call("/v1/whoami", { headers: headers(a.key.toUpperCase()) })).status).toBe(401);
  });
});
