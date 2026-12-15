// Adding a picture by its address (T-0088, R-0014 section 5): the threat model first. Every refusal is a test with a
// stand-in far server (the global fetch, which answers by address) and an assertion that the far server was never asked
// where it should not have been, and that nothing was stored. Serving a picture is tested through the viewer.
import { imageAddress, sha256Hex } from "@spectral/core";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { resetFlags } from "../src/flags";
import { imageFetcher } from "../src/fetch-image";
import { call, env, headers, httpPublish, KEY, META, migrate, rpc, tool } from "./helpers";

beforeAll(migrate);

const FOUNDER = "founder-test-key";
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...Array.from({ length: 60 }, (_, i) => i)]);
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xdb, ...Array.from({ length: 60 }, (_, i) => i)]);
const HTML = new TextEncoder().encode("<!doctype html><script>alert(1)</script>");

let fetchFlag: boolean | "down";
/** Every request that left the Worker for a far server, as [address, init]. */
let far: [string, RequestInit][];
/** How a far address answers; the default is a PNG. */
let answers: Record<string, (init: RequestInit) => Response | Promise<Response>>;
const png = () => new Response(PNG, { headers: { "Content-Type": "image/png" } });
const redirect = (to: string, status = 302) => new Response(null, { status, headers: { Location: to } });

/** What was stored before the test: the database is not emptied between tests. */
let base: number[];
beforeEach(async () => {
  await env.DB.prepare("DELETE FROM image_fetches").run();
  base = await stored();
  resetFlags();
  fetchFlag = true;
  far = [];
  answers = {};
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const address = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (address.startsWith("https://us.i.posthog.com/")) {
      const key = JSON.parse(init!.body as string).flag_keys_to_evaluate[0];
      if (key === "spectral-image-fetch" && fetchFlag === "down") throw new TypeError("PostHog is unreachable");
      return Response.json({ flags: { [key]: { enabled: key === "spectral-image-fetch" ? fetchFlag : key === "spectral-preview-images" } }, errorsWhileComputingFlags: false });
    }
    far.push([address, init ?? {}]);
    return (answers[address] ?? png)(init ?? {});
  });
});
afterEach(() => vi.restoreAllMocks());

async function publish(key = KEY) {
  const response = await httpPublish({ title: "t", html: META }, key);
  expect(response.status).toBe(201);
  return (await response.json<{ artifactId: string }>()).artifactId;
}
async function account() {
  const response = await call("/v1/accounts", { method: "POST", headers: headers(FOUNDER, { "Content-Type": "application/json" }), body: "{}" });
  return response.json<{ accountId: string; key: string }>();
}

type Add = (artifactId: unknown, fields: Record<string, unknown>, key?: string | null) => Promise<[boolean, any]>;
const http: Add = async (artifactId, fields, key = KEY) => {
  const response = await call(`/v1/artifacts/${artifactId}/images`, {
    method: "POST",
    headers: headers(key, { "Content-Type": "application/json" }),
    body: JSON.stringify(fields),
  });
  return [response.status === 201, await response.json()];
};
const mcp: Add = async (artifactId, fields, key = KEY) => {
  const result = await tool("add_image", { artifactId, ...fields }, key);
  return [!result.isError, result.structuredContent];
};
const rows = async () => (await env.DB.prepare("SELECT * FROM images ORDER BY rowid").all<any>()).results;
const files = async () => (await env.ARTIFACTS.list()).objects.map((o) => o.key).filter((k) => k.includes("/images/"));
const stored = async () => [(await rows()).length, (await files()).length];
const fetchCount = async () => (await env.DB.prepare("SELECT COUNT(*) AS n FROM image_fetches").first<{ n: number }>())!.n;
const GOOD = "https://pictures.example.com/photo.png";

describe.each([
  ["HTTP", http],
  ["MCP", mcp],
] as const)("adding a picture by its address over %s, the flag on", (_name, add) => {
  it("stores a PNG by the same rules as base64, and the far server gets a plain GET with nothing of ours", async () => {
    const artifactId = await publish();
    const [ok, body] = await add(artifactId, { imageUrl: GOOD });
    expect([ok, Object.keys(body)]).toEqual([true, ["imageUrl"]]);
    const imageId = /\/i\/([0-9a-hjkmnp-tv-z]{26})$/.exec(body.imageUrl)![1]!;
    expect((await rows()).at(-1)).toMatchObject({ id_hash: await sha256Hex(imageId), artifact_id: artifactId, content_type: "image/png", bytes: PNG.length, sha256: await sha256Hex(PNG), created_by: "agent:test" });
    expect(far).toHaveLength(1);
    const [address, init] = far[0]!;
    expect(address).toBe(GOOD);
    const sent = new Headers(init.headers);
    expect(init.method).toBe("GET");
    expect(init.redirect).toBe("manual");
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(init.body ?? null).toBeNull();
    expect([...sent.keys()].sort()).toEqual(["accept", "user-agent"]);
    expect(sent.get("accept")).toBe("image/png, image/jpeg");
    expect(JSON.stringify([...sent])).not.toMatch(/test-publish-key|bearer|cookie|referer/i);
  });

  it("takes the type from the bytes: a JPEG sent as text/html is stored, an HTML page sent as image/png is refused", async () => {
    const artifactId = await publish();
    answers[GOOD] = () => new Response(JPEG, { headers: { "Content-Type": "text/html" } });
    expect((await add(artifactId, { imageUrl: GOOD }))[0]).toBe(true);
    expect((await rows()).at(-1)).toMatchObject({ content_type: "image/jpeg" });
    const before = await stored();
    answers[GOOD] = () => new Response(HTML, { headers: { "Content-Type": "image/png" } });
    const [ok, body] = await add(artifactId, { imageUrl: GOOD });
    expect([ok, body.error.code]).toEqual([false, "invalid_request"]);
    expect(body.error.message).toContain("PNG or JPEG");
    expect(await stored()).toEqual(before);
  });

  it("follows a redirect, a relative one too, and at most two", async () => {
    const artifactId = await publish();
    answers[GOOD] = () => redirect("https://cdn.example.org/a");
    answers["https://cdn.example.org/a"] = () => redirect("/b.png", 301);
    expect((await add(artifactId, { imageUrl: GOOD }))[0]).toBe(true);
    expect(far.map(([a]) => a)).toEqual([GOOD, "https://cdn.example.org/a", "https://cdn.example.org/b.png"]);
  });

  it("refuses a third redirect, without asking for what the third points at, and stores nothing", async () => {
    const artifactId = await publish();
    answers[GOOD] = () => redirect("https://one.example.org/");
    answers["https://one.example.org/"] = () => redirect("https://two.example.org/");
    answers["https://two.example.org/"] = () => redirect("https://three.example.org/");
    const [ok, body] = await add(artifactId, { imageUrl: GOOD });
    expect([ok, body.error.code]).toEqual([false, "invalid_request"]);
    expect(far.map(([a]) => a)).toEqual([GOOD, "https://one.example.org/", "https://two.example.org/"]);
    expect(await stored()).toEqual(base);
  });

  // The addresses a far server could redirect to, and the ones an agent could name. None may be requested.
  const REFUSED: [string, string][] = [
    ["an IPv4 number", "https://127.0.0.1/a.png"],
    ["a public IPv4 number", "https://93.184.216.34/a.png"],
    ["the metadata address", "https://169.254.169.254/latest/meta-data/"],
    ["a private IPv4 number", "https://10.0.0.1/a.png"],
    ["a decimal number", "https://2130706433/a.png"],
    ["a hex number", "https://0x7f000001/a.png"],
    ["a dotted hex number", "https://0x7f.0.0.1/a.png"],
    ["an octal number", "https://0177.0.0.1/a.png"],
    ["a short number", "https://127.1/a.png"],
    ["a number written in percent codes", "https://%31%32%37.0.0.1/a.png"],
    ["a number written in full-width digits", "https://１２７.０.０.１/a.png"],
    ["IPv6 loopback", "https://[::1]/a.png"],
    ["IPv6 mapped IPv4", "https://[::ffff:127.0.0.1]/a.png"],
    ["IPv6 mapped IPv4 in hex", "https://[::ffff:7f00:1]/a.png"],
    ["IPv6 link-local", "https://[fe80::1]/a.png"],
    ["http", "http://pictures.example.com/a.png"],
    ["another scheme", "ftp://pictures.example.com/a.png"],
    ["a port", "https://pictures.example.com:8443/a.png"],
    ["a user name", "https://me@pictures.example.com/a.png"],
    ["a user name and password", "https://me:secret@pictures.example.com/a.png"],
    ["speck.page", "https://speck.page/i/abc"],
    ["speck.page in capitals", "https://SPECK.PAGE/i/abc"],
    ["speck.page with a trailing dot", "https://speck.page./i/abc"],
    ["app.speck.page", "https://app.speck.page/a.png"],
    ["a name under speck.page", "https://evil.speck.page/a.png"],
    ["a workers.dev host", "https://spectral-api.someone.workers.dev/a.png"],
    ["localhost", "https://localhost/a.png"],
    ["localhost with a trailing dot", "https://localhost./a.png"],
    ["a name under localhost", "https://a.localhost/a.png"],
    ["a .local name", "https://printer.local/a.png"],
    ["a .internal name", "https://metadata.google.internal/a.png"],
    ["a name with no dot", "https://intranet/a.png"],
    ["more than 2,000 characters", `https://pictures.example.com/${"a".repeat(2_000)}.png`],
    ["a space in it", "https://pictures.example.com/a b.png"],
    ["a line break in it", "https://pictures.exa\nmple.com/a.png"],
    ["no scheme", "pictures.example.com/a.png"],
    ["a scheme-relative address", "//pictures.example.com/a.png"],
    ["a script address", "javascript:alert(1)"],
    ["a data address", "data:image/png;base64,iVBORw0KGgo="],
  ];

  it.each(REFUSED)("refuses %s and asks no far server, stores and counts nothing", async (_what, imageUrl) => {
    const artifactId = await publish();
    const [ok, body] = await add(artifactId, { imageUrl });
    expect([ok, body.error.code]).toEqual([false, "invalid_request"]);
    expect(body.error.message).toContain("imageUrl is not an address");
    expect(far).toEqual([]);
    expect(await stored()).toEqual(base);
    expect(await fetchCount()).toBe(0);
  });

  it.each(REFUSED.filter(([, address]) => /^(https?|ftp):/.test(address) && !/[\s]/.test(address) && /^[\x00-\x7f]*$/.test(address)))(
    "refuses a redirect to %s: that address is never requested, and nothing is stored",
    async (_what, target) => {
      const artifactId = await publish();
      answers[GOOD] = () => redirect(target);
      const [ok, body] = await add(artifactId, { imageUrl: GOOD });
      expect([ok, body.error.code]).toEqual([false, "invalid_request"]);
      expect(far.map(([a]) => a)).toEqual([GOOD]);
      expect(await stored()).toEqual(base);
      // The caller learns only that the picture could not be fetched, not what the redirect pointed at.
      expect(JSON.stringify(body)).not.toMatch(/127\.0\.0\.1|169\.254|localhost|speck\.page/);
    },
  );

  it("refuses a redirect to an address that is only half a redirect (no Location)", async () => {
    const artifactId = await publish();
    answers[GOOD] = () => new Response(null, { status: 302 });
    expect((await add(artifactId, { imageUrl: GOOD }))[0]).toBe(false);
    expect(await stored()).toEqual(base);
  });

  it("refuses a Content-Length over 3,000,000 without reading the body", async () => {
    const artifactId = await publish();
    let pulled = false;
    answers[GOOD] = () => {
      const body = new ReadableStream({ pull() { pulled = true; } }, { highWaterMark: 0 });
      return new Response(body, { headers: { "Content-Length": "3000001", "Content-Type": "image/png" } });
    };
    const [ok, body] = await add(artifactId, { imageUrl: GOOD });
    expect([ok, body.error.code]).toEqual([false, "too_large"]);
    expect(pulled).toBe(false);
    expect(await stored()).toEqual(base);
  });

  it("abandons a body that passes 3,000,000 bytes while it streams, whatever it declared", async () => {
    const artifactId = await publish();
    let cancelled = false;
    let sent = 0;
    answers[GOOD] = () =>
      new Response(
        new ReadableStream({
          pull(controller) {
            // An endless picture: it would never stop.
            sent += 1_000_000;
            controller.enqueue(new Uint8Array(1_000_000).fill(1));
          },
          cancel() { cancelled = true; },
        }),
        { headers: { "Content-Type": "image/png" } },
      );
    const [ok, body] = await add(artifactId, { imageUrl: GOOD });
    expect([ok, body.error.code]).toEqual([false, "too_large"]);
    expect(cancelled).toBe(true);
    expect(sent).toBeLessThan(6_000_000);
    expect(await stored()).toEqual(base);
  });

  it("stores a picture of exactly 3,000,000 bytes only by the rules of base64: over 500,000 it is refused, with the flag off", async () => {
    const artifactId = await publish();
    answers[GOOD] = () => new Response(new Uint8Array(600_000).map((_, i) => (i < 8 ? PNG[i]! : 7)));
    const [ok, body] = await add(artifactId, { imageUrl: GOOD });
    // The shrink flag is off here, so today's 500,000-byte rule applies, as to base64 bytes.
    expect([ok, body.error.code]).toEqual([false, "too_large"]);
    expect(body.error.message).toContain("500000");
    expect(await stored()).toEqual(base);
  });

  it.each([
    ["a 404", () => new Response("not here: secret far words", { status: 404 })],
    ["a 500", () => new Response("boom: secret far words", { status: 500 })],
    ["a 204", () => new Response(null, { status: 204 })],
    ["a network failure", () => { throw new TypeError("connect failed: secret far words"); }],
    ["an empty answer", () => new Response("", { status: 200 })],
  ])("refuses %s with one closed answer that repeats nothing of the far server", async (_what, answer) => {
    const artifactId = await publish();
    answers[GOOD] = answer;
    const [ok, body] = await add(artifactId, { imageUrl: GOOD });
    expect(ok).toBe(false);
    expect(body.error.code).toBe("invalid_request");
    expect(JSON.stringify(body)).not.toMatch(/secret far words|pictures\.example\.com/);
    expect(await stored()).toEqual(base);
  });

  it("gives the whole fetch ten seconds, as an AbortSignal.timeout on the request", async () => {
    const artifactId = await publish();
    const timeout = vi.spyOn(AbortSignal, "timeout");
    expect((await add(artifactId, { imageUrl: GOOD }))[0]).toBe(true);
    expect(timeout).toHaveBeenCalledWith(10_000);
  });

  it("refuses both imageUrl and imageBase64, and neither, and fetches nothing", async () => {
    const artifactId = await publish();
    for (const fields of [{ imageUrl: GOOD, imageBase64: btoa(String.fromCharCode(...PNG)) }, {}, { imageUrl: undefined }]) {
      const [ok, body] = await add(artifactId, fields);
      expect([ok, body.error.code]).toEqual([false, "invalid_request"]);
    }
    expect(far).toEqual([]);
    expect(await stored()).toEqual(base);
  });

  it("takes imageUrl as a string only", async () => {
    const artifactId = await publish();
    for (const imageUrl of [7, null, ["https://pictures.example.com/a.png"], { href: GOOD }, ""]) {
      const [ok, body] = await add(artifactId, { imageUrl });
      expect([ok, body.error.code]).toEqual([false, "invalid_request"]);
    }
    expect(far).toEqual([]);
  });

  it("checks the key and the page before it fetches (take-down is addImage's own rule: the same for base64)", async () => {
    const mine = await publish();
    expect((await add(mine, { imageUrl: GOOD }, null))[1].error.code).toBe("unauthorized");
    expect((await add("nonsense", { imageUrl: GOOD }))[1].error.code).toBe("not_found");
    expect((await add(mine, { imageUrl: GOOD }, "e2e-publish-key"))[1].error.code).toBe("not_found");
    expect(far).toEqual([]);
    expect(await fetchCount()).toBe(0);
  });
});

describe("a name of ours from the configuration is never fetched from", () => {
  it("refuses the host of APP_ORIGIN and VIEW_BASE whatever they are", async () => {
    const before = { app: env.APP_ORIGIN, view: env.VIEW_BASE };
    env.APP_ORIGIN = "https://ours.example.net";
    try {
      const artifactId = await publish();
      const [ok, body] = await http(artifactId, { imageUrl: "https://ours.example.net/a.png" });
      expect([ok, body.error.message]).toEqual([false, expect.stringContaining("imageUrl is not an address")]);
      expect((await http(artifactId, { imageUrl: "https://x.ours.example.net/a.png" }))[0]).toBe(false);
      expect(far).toEqual([]);
      // A redirect to it stops too.
      answers[GOOD] = () => redirect("https://ours.example.net/a.png");
      expect((await http(artifactId, { imageUrl: GOOD }))[0]).toBe(false);
      expect(far.map(([a]) => a)).toEqual([GOOD]);
    } finally {
      env.APP_ORIGIN = before.app;
      env.VIEW_BASE = before.view;
    }
  });
});

describe("with the flag off or not answering", () => {
  it.each([[false], ["down" as const]])("refuses imageUrl in words that say it is not available, flag %s, and base64 still works", async (value) => {
    fetchFlag = value;
    const artifactId = await publish();
    for (const add of [http, mcp]) {
      const [ok, body] = await add(artifactId, { imageUrl: GOOD });
      expect([ok, body.error.code]).toEqual([false, "invalid_request"]);
      expect(body.error.message).toContain("not available");
      expect(body.error.message).toContain("imageBase64");
    }
    expect(far).toEqual([]);
    expect(await fetchCount()).toBe(0);
    expect((await http(artifactId, { imageBase64: btoa(String.fromCharCode(...PNG)) }))[0]).toBe(true);
    expect((await mcp(artifactId, { imageBase64: btoa(String.fromCharCode(...PNG)) }))[0]).toBe(true);
  });

  it("is not asked for a call that names no address", async () => {
    const asked: string[] = [];
    const posthog = vi.mocked(globalThis.fetch).getMockImplementation()!;
    vi.mocked(globalThis.fetch).mockImplementation(async (input, init) => {
      if (typeof input === "string" && input.includes("posthog")) asked.push(JSON.parse(init!.body as string).flag_keys_to_evaluate[0]);
      return posthog(input, init);
    });
    const artifactId = await publish();
    await http(artifactId, { imageBase64: btoa(String.fromCharCode(...PNG)) });
    expect(asked).not.toContain("spectral-image-fetch");
  });
});

describe("the words an agent reads", () => {
  const listing = async (key: string | null = KEY) => (await rpc("tools/list", {}, key)).result.tools.find((t: any) => t.name === "add_image");
  const init = async (key: string | null = KEY) => (await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } }, key)).result.instructions as string;

  it("offer imageUrl, the rights sentence and the sign-in sentence only where the flag is on", async () => {
    const on = await listing();
    expect(Object.keys(on.inputSchema.properties)).toEqual(["artifactId", "imageBase64", "imageUrl"]);
    expect(on.inputSchema.required).toEqual(["artifactId"]);
    expect(on.description).toContain("Only add pictures the person has the right to publish");
    expect(on.description).toContain("without signing in");
    expect(await init()).toContain("add_image with imageUrl");
    resetFlags();
    fetchFlag = false;
    const off = await listing();
    expect(Object.keys(off.inputSchema.properties)).toEqual(["artifactId", "imageBase64"]);
    expect(off.inputSchema.required).toEqual(["artifactId", "imageBase64"]);
    expect(off.description).not.toContain("without signing in");
    expect(await init()).not.toContain("add_image with imageUrl");
    // Not for a caller with no key: the flag is for a caller.
    resetFlags();
    fetchFlag = true;
    expect(await init(null)).not.toContain("add_image with imageUrl");
  });
});

describe("the day's count of fetches", () => {
  const today = () => `${new Date().toISOString().slice(0, 10)}T00:00:00.000Z`;
  const seed = async (owner: string, n: number, at = new Date().toISOString()) => {
    for (let i = 0; i < n; i++) await env.DB.prepare("INSERT INTO image_fetches (owner, created_at) VALUES (?, ?)").bind(owner, at).run();
  };

  it("refuses the 101st fetch of an account in a day with limit_reached, over HTTP and MCP, and does not fetch", async () => {
    const a = await account();
    const artifactId = (await (await httpPublish({ title: "t", html: META }, a.key)).json<{ artifactId: string }>()).artifactId;
    await seed(a.accountId, 99);
    expect((await http(artifactId, { imageUrl: GOOD }, a.key))[0]).toBe(true);
    expect(far).toHaveLength(1);
    for (const add of [http, mcp]) {
      const [ok, body] = await add(artifactId, { imageUrl: GOOD }, a.key);
      expect([ok, body.error.code]).toEqual([false, "limit_reached"]);
      expect(body.error.message).toContain("100");
    }
    expect(far).toHaveLength(1);
    expect(await fetchCount()).toBe(100);
    // base64 is not a fetch.
    expect((await http(artifactId, { imageBase64: btoa(String.fromCharCode(...PNG)) }, a.key))[0]).toBe(true);
  });

  it("counts a fetch that stores nothing, and not another account's or yesterday's", async () => {
    const a = await account();
    const b = await account();
    const artifactId = (await (await httpPublish({ title: "t", html: META }, a.key)).json<{ artifactId: string }>()).artifactId;
    await seed(b.accountId, 100);
    await seed(a.accountId, 100, new Date(Date.parse(today()) - 1).toISOString());
    answers[GOOD] = () => new Response("nope", { status: 404 });
    await seed(a.accountId, 98);
    expect((await http(artifactId, { imageUrl: GOOD }, a.key))[1].error.code).toBe("invalid_request");
    expect((await http(artifactId, { imageUrl: GOOD }, a.key))[1].error.code).toBe("invalid_request");
    expect((await http(artifactId, { imageUrl: GOOD }, a.key))[1].error.code).toBe("limit_reached");
    expect(await stored()).toEqual(base);
  });

  it("does not limit a house key, and counts nothing for it", async () => {
    const artifactId = await publish();
    for (let i = 0; i < 3; i++) expect((await http(artifactId, { imageUrl: GOOD }))[0]).toBe(true);
    expect(await fetchCount()).toBe(0);
  });

  it("keeps no address: the count has an owner and a time only", async () => {
    const columns = (await env.DB.prepare("PRAGMA table_info(image_fetches)").all<{ name: string }>()).results.map((c) => c.name);
    expect(columns).toEqual(["id", "owner", "created_at"]);
  });
});

describe("the fetcher, on its own", () => {
  const allowAll = (address: string) => new URL(address);
  const to = { maxBytes: 3_000_000, maxRedirects: 2, timeoutMs: 20, allowed: allowAll };

  it("gives up on an answer that is slower than its bound, and says so", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(
      (_input, init) => new Promise((_resolve, reject) => init!.signal!.addEventListener("abort", () => reject(init!.signal!.reason))),
    );
    expect(await imageFetcher().fetch(new URL(GOOD), to)).toEqual({ ok: false, reason: "too_slow" });
  });

  it("gives up on a body that stalls after the headers", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (_input, init) => {
      const body = new ReadableStream({
        pull: () => new Promise((_resolve, reject) => init!.signal!.addEventListener("abort", () => reject(init!.signal!.reason))),
      });
      return new Response(body, { headers: { "Content-Type": "image/png" } });
    });
    expect(await imageFetcher().fetch(new URL(GOOD), to)).toEqual({ ok: false, reason: "too_slow" });
  });

  it("asks the rule about every redirect's target before it follows it", async () => {
    const asked: string[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => redirect("/next"));
    const result = await imageFetcher().fetch(new URL(GOOD), { ...to, allowed: (a) => (asked.push(a), null) });
    expect(result).toEqual({ ok: false, reason: "refused" });
    expect(asked).toEqual(["https://pictures.example.com/next"]);
    expect(vi.mocked(globalThis.fetch)).toHaveBeenCalledTimes(1);
  });
});

describe("the address rule, for the names it must let through", () => {
  it.each([
    "https://Pictures.Example.com/a.png?x=1#frag",
    "https://pictures.example.com:443/a.png",
    "https://xn--bcher-kva.example/a.png",
    "https://notspeck.page/a.png",
    "https://speck.page.example.com/a.png",
    "https://localhost.example.com/a.png",
    "https://upload.wikimedia.org/wikipedia/commons/a.jpg",
  ])("lets %s through", (address) => {
    expect(imageAddress(address)).toBeInstanceOf(URL);
  });
});
