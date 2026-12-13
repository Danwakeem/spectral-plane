// Publish keys in KEY_… secrets beside the old list, and whoami (T-0055, R-0009 §3.1).
// Every key here is made up for the test.
import { authenticate, sha256Hex } from "@spectral/core";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { call, env, headers, KEY, migrate, rpc, tool } from "./helpers";

// A key that no secret holds is looked up among the accounts' keys last, so the tables must exist.
beforeAll(migrate);

const K1 = "Kq3vN8xLw2RtYb6HdZ9sPc4MfJg7UaE1"; // 32 letters and digits
const K2 = "Zp5uT0mXe8CnQh2VbLr7WyKd4GsJa9Ro";
const NOT_A_KEY = "short";
// 64 hex characters: the shape of today's keys, which only the old list accepts.
const HEX64 = "9f2c4a7e1b3d5f60879a0b1c2d3e4f5061728394a5b6c7d8e9f0a1b2c3d4e5f6";
const fingerprint = async (key: string) => `sha256:${await sha256Hex(key)}`;
const legacy = async (table: Record<string, string>) =>
  JSON.stringify(Object.fromEntries(await Promise.all(Object.entries(table).map(async ([l, k]) => [l, await sha256Hex(k)]))));

describe("authenticate with KEY_… secrets", () => {
  it("accepts a key held as itself or as its fingerprint, with the label the name gives", async () => {
    const bindings = {
      KEY_E2E: await fingerprint(K1),
      KEY_FOUNDER: K2,
      KEY_AGENT_CLAUDE_CODE_LAPTOP: await fingerprint("a".repeat(40)),
      KEY_AGENT_X1: "b".repeat(32),
    };
    expect(await authenticate(K1, bindings)).toEqual({ label: "e2e", via: "key-secret" });
    expect(await authenticate(K2, bindings)).toEqual({ label: "founder", via: "key-secret" });
    expect(await authenticate("a".repeat(40), bindings)).toEqual({ label: "agent:claude-code-laptop", via: "key-secret" });
    expect(await authenticate("b".repeat(32), bindings)).toEqual({ label: "agent:x1", via: "key-secret" });
    expect(await authenticate("c".repeat(32), bindings)).toBeNull();
  });

  it("still accepts a key in the old list", async () => {
    const bindings = { PUBLISH_KEY_HASHES: await legacy({ "agent:claude-code": HEX64 }) };
    expect(await authenticate(HEX64, bindings)).toEqual({ label: "agent:claude-code", via: "legacy-list" });
    expect(await authenticate(K1, bindings)).toBeNull();
  });

  it("opens nothing for a short, malformed, over-long or bare-64-hex value", async () => {
    const values = [
      NOT_A_KEY,
      "",
      "x".repeat(31),
      "x".repeat(129),
      `${K1}\n`,
      ` ${K1}`,
      `${K1}-`,
      HEX64,
      `sha256:${HEX64.slice(1)}`,
      `sha256:${HEX64.toUpperCase()}`,
      `SHA256:${HEX64}`,
      `sha256:${HEX64}\n`,
    ];
    for (const value of values) {
      // The value itself, and (where it is a candidate key) its own hash, must not open anything.
      for (const presented of [value, HEX64, K1, await sha256Hex(value)]) {
        expect(await authenticate(presented || null, { KEY_AGENT_A: value }), JSON.stringify(value)).toBeNull();
      }
    }
    // The bare fingerprint of a key is not that key, and the key it stands for stays shut.
    expect(await authenticate(K1, { KEY_FOUNDER: await sha256Hex(K1) })).toBeNull();
    expect(await authenticate(await sha256Hex(K1), { KEY_FOUNDER: await sha256Hex(K1) })).toBeNull();
  });

  it("opens nothing for a key-form value of exactly 64 hex characters in any letter case", async () => {
    const mixed = HEX64.split("").map((c, i) => (i % 2 ? c.toUpperCase() : c)).join("");
    for (const value of [HEX64, HEX64.toUpperCase(), mixed]) {
      expect(mixed).toMatch(/^[0-9a-fA-F]{64}$/);
      for (const presented of [HEX64, HEX64.toUpperCase(), mixed, await sha256Hex(value)]) {
        expect(await authenticate(presented, { KEY_AGENT_A: value }), value).toBeNull();
      }
    }
    // A 64-character key that is not all hex, and a 63- or 65-character hex one, are keys.
    for (const key of [`g${HEX64.slice(1)}`, HEX64.slice(1), `${HEX64}A`]) {
      expect(await authenticate(key, { KEY_AGENT_A: key }), key).toEqual({ label: "agent:a", via: "key-secret" });
    }
  });

  it("refuses a key that two secrets hold, in either form, and the others keep working", async () => {
    const bindings = { KEY_AGENT_ONE: K1, KEY_AGENT_TWO: await fingerprint(K1), KEY_AGENT_THREE: K2 };
    expect(await authenticate(K1, bindings)).toBeNull();
    expect(await authenticate(K2, bindings)).toEqual({ label: "agent:three", via: "key-secret" });
    // Also when the old list holds it: the clash is among secrets, so nobody gets in.
    expect(await authenticate(K1, { ...bindings, PUBLISH_KEY_HASHES: await legacy({ "agent:old": K1 }) })).toBeNull();
  });

  it.each([
    "KEY_GUEST",
    "KEY_AGENT",
    "KEY_AGENT_",
    "KEY_AGENT__",
    "KEY_AGENT__X",
    "KEY_AGENT_X_",
    "KEY_AGENT_X__Y",
    "KEY_agent_x",
    "KEY_AGENT_x",
    "KEY_AGENT_A-B",
    "KEY_AGENT_A B",
    "KEY_AGENT_É",
    "KEY_E2E_",
    "KEY_E2E2",
    "KEY_founder",
    "KEY_",
    "KEY",
    "XKEY_E2E",
    "KEY_E2E ",
    "KEY_E2E\n",
    "PUBLISH_KEY_HASHES",
    "POSTHOG_PROJECT_TOKEN",
    "__proto__",
    "constructor",
  ])("ignores a secret named %j", async (name) => {
    const bindings = Object.defineProperty({}, name, { value: K1, enumerable: true });
    expect(await authenticate(K1, bindings)).toBeNull();
  });

  it("never lets a binding that is not a KEY_… secret act as a key, even one whose value looks like a key", async () => {
    const bindings = {
      POSTHOG_PROJECT_TOKEN: K1,
      PUBLISH_KEY_HASHES: K1,
      VIEW_BASE: await fingerprint(K1),
      OTHER: K1,
    };
    expect(await authenticate(K1, bindings)).toBeNull();
  });

  it("gives a key held by a secret and by the list the secret's label and via", async () => {
    const bindings = { KEY_AGENT_NEW: K1, PUBLISH_KEY_HASHES: await legacy({ "agent:old": K1, "agent:keep": K2 }) };
    expect(await authenticate(K1, bindings)).toEqual({ label: "agent:new", via: "key-secret" });
    expect(await authenticate(K2, bindings)).toEqual({ label: "agent:keep", via: "legacy-list" });
  });

  it.each([
    ["missing", undefined],
    ["empty", ""],
    ["not JSON", "{oops"],
    ["an array", "[]"],
    ["null", "null"],
    ["a string", '"x"'],
    ["a number", "7"],
  ])("disables only the old list when PUBLISH_KEY_HASHES is %s", async (_name, list) => {
    const bindings = { KEY_AGENT_NEW: K1, ...(list === undefined ? {} : { PUBLISH_KEY_HASHES: list }) };
    expect(await authenticate(K1, bindings)).toEqual({ label: "agent:new", via: "key-secret" });
    expect(await authenticate(K2, bindings)).toBeNull();
  });

  it("ignores list entries that are not hashes of a key", async () => {
    const bindings = { PUBLISH_KEY_HASHES: JSON.stringify({ "agent:a": 1, "agent:b": null, "agent:c": {}, "agent:d": "x" }) };
    expect(await authenticate(K1, bindings)).toBeNull();
    expect(await authenticate("x", bindings)).toBeNull();
  });

  it("refuses a key once its secret is gone from env, on the very next call", async () => {
    const bindings: Record<string, unknown> = { KEY_AGENT_TEMP: K1 };
    expect(await authenticate(K1, bindings)).toEqual({ label: "agent:temp", via: "key-secret" });
    delete bindings["KEY_AGENT_TEMP"];
    expect(await authenticate(K1, bindings)).toBeNull();
    bindings["KEY_AGENT_TEMP"] = K1;
    expect(await authenticate(K1, bindings)).not.toBeNull();
  });

  it("copes with hostile env objects: non-strings, prototype names, inherited names and many secrets", async () => {
    const inherited = Object.create({ KEY_FOUNDER: K1 });
    expect(await authenticate(K1, inherited)).toBeNull();
    const odd = {
      DB: env.DB,
      ARTIFACTS: env.ARTIFACTS,
      KEY_E2E: { toString: () => K1 },
      KEY_FOUNDER: 42,
      KEY_AGENT_NULL: null,
      KEY_AGENT_UNDEF: undefined,
      KEY_AGENT_ARR: [K1],
      KEY_AGENT_FN: () => K1,
    };
    expect(await authenticate(K1, odd)).toBeNull();
    const parsed = JSON.parse(`{"__proto__": "${K1}", "constructor": "${K1}", "KEY_AGENT_OK": "${K2}"}`);
    expect(await authenticate(K1, parsed)).toBeNull();
    expect(await authenticate(K2, parsed)).toEqual({ label: "agent:ok", via: "key-secret" });
    const many: Record<string, string> = {};
    for (let i = 0; i < 500; i++) many[`KEY_AGENT_N${i}`] = `${i}`.padStart(40, "k");
    expect(await authenticate("1".padStart(40, "k"), many)).toEqual({ label: "agent:n1", via: "key-secret" });
    expect(await authenticate(K1, many)).toBeNull();
  });

  it("refuses hostile presented keys without throwing", async () => {
    const bindings = { KEY_AGENT_A: K1 };
    for (const presented of [null, "", " ", `${K1}\n`, `${K1} `, K1.toLowerCase(), "x".repeat(100_000), "\u0000", "é"]) {
      expect(await authenticate(presented, bindings), JSON.stringify(presented).slice(0, 40)).toBeNull();
    }
  });
});

describe("whoami", () => {
  const added: string[] = [];
  const set = (name: string, value: string) => {
    (env as unknown as Record<string, unknown>)[name] = value;
    added.push(name);
  };
  afterEach(() => {
    for (const name of added.splice(0)) delete (env as unknown as Record<string, unknown>)[name];
  });

  const http = async (key: string | null, extra: Record<string, string> = {}) => {
    const response = await call("/v1/whoami", { headers: headers(key, extra) });
    return { status: response.status, body: await response.json<any>(), response };
  };
  const mcp = async (key: string | null, extra: Record<string, string> = {}) => {
    const response = await call("/mcp", {
      method: "POST",
      headers: headers(key, { "Content-Type": "application/json", Accept: "application/json, text/event-stream", ...extra }),
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "whoami", arguments: {} } }),
    });
    const text = await response.text();
    const data = text.startsWith("{") ? text : /^data: ([^\r\n]*)/m.exec(text)![1]!;
    return JSON.parse(data).result;
  };

  it("answers the same {label, via} over HTTP and MCP, for the old list and for a secret", async () => {
    set("KEY_AGENT_PROBE", K1);
    set("KEY_FOUNDER", await fingerprint(K2));
    for (const [key, want] of [
      [KEY, { label: "agent:test", via: "legacy-list" }],
      [K1, { label: "agent:probe", via: "key-secret" }],
      [K2, { label: "founder", via: "key-secret" }],
    ] as const) {
      const over = await http(key);
      expect(over.status).toBe(200);
      expect(over.body).toEqual(want);
      expect(over.response.headers.get("cache-control")).toBe("no-store");
      const tooled = await mcp(key);
      expect(tooled.isError).toBe(false);
      expect(tooled.structuredContent).toEqual(want);
      expect(JSON.parse(tooled.content[0].text)).toEqual(want);
    }
  });

  it("answers an unknown, malformed or missing key, and a key sent from a web page, alike with unauthorized", async () => {
    set("KEY_AGENT_PROBE", K1);
    const refused = [
      [null, {}],
      ["wrong-key", {}],
      [K2, {}],
      [HEX64, {}],
      [KEY, { Origin: "https://evil.example" }],
      [K1, { Origin: "https://evil.example" }],
      [K1, { "Sec-Fetch-Site": "cross-site" }],
    ] as const;
    const first = await http(null);
    expect(first.status).toBe(401);
    expect(first.body.error.code).toBe("unauthorized");
    expect(first.response.headers.get("www-authenticate")).toBe("Bearer");
    const firstMcp = await mcp(null);
    expect(firstMcp.isError).toBe(true);
    expect(firstMcp.structuredContent.error.code).toBe("unauthorized");
    for (const [key, extra] of refused) {
      const over = await http(key, extra);
      expect({ status: over.status, body: over.body }, `${key} ${JSON.stringify(extra)}`).toEqual({ status: 401, body: first.body });
      const tooled = await mcp(key, extra);
      expect(tooled.structuredContent).toEqual(firstMcp.structuredContent);
      expect(tooled.isError).toBe(true);
    }
  });

  it("lists secrets of the real env, and a deleted one stops working on the next request", async () => {
    set("KEY_AGENT_PROBE", K1);
    expect((await http(K1)).body).toEqual({ label: "agent:probe", via: "key-secret" });
    delete (env as unknown as Record<string, unknown>)["KEY_AGENT_PROBE"];
    expect((await http(K1)).status).toBe(401);
    expect((await mcp(K1)).isError).toBe(true);
  });

  it("is not a route for other methods, and the tool is listed", async () => {
    const post = await call("/v1/whoami", { method: "POST", headers: headers(KEY), body: "{}" });
    expect(post.status).toBe(404);
    const listed = await rpc("tools/list", {});
    expect(listed.result.tools.map((t: { name: string }) => t.name)).toContain("whoami");
    expect((await tool("whoami", {})).structuredContent).toEqual({ label: "agent:test", via: "legacy-list" });
  });
});
