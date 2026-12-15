// Adding a preview image (R-0005 §7.3, T-0040): what is accepted, who may add, the
// flag, and both adapters. Serving is tested through the viewer
// (workers/view/test/images.test.mjs).
import { sha256Hex } from "@spectral/core";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { resetFlags } from "../src/flags";
import { call, E2E_KEY, env, headers, httpPublish, KEY, META, migrate, OTHER_KEY, tool } from "./helpers";

beforeAll(migrate);
/** What PostHog answers for the flag; "down" is unreachable. */
let flag: boolean | "down";
/** What PostHog answers for `spectral-image-shrink`, which is off unless a test turns it on. */
let shrinkFlag: boolean;
let asked: unknown[];
beforeEach(() => {
  resetFlags();
  flag = true;
  shrinkFlag = false;
  asked = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
    const body = JSON.parse(init!.body as string);
    asked.push(body.flag_keys_to_evaluate);
    if (flag === "down") throw new TypeError("PostHog is unreachable");
    const key = body.flag_keys_to_evaluate[0];
    return Response.json({ flags: { [key]: { enabled: key === "spectral-image-shrink" ? shrinkFlag : flag } }, errorsWhileComputingFlags: false });
  });
});
afterEach(() => vi.restoreAllMocks());

const SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const ascii = (text: string) => [...text].map((c) => c.charCodeAt(0));
/** A file of `length` bytes that begins with `start`. */
const file = (start: number[], length = start.length + 40) => {
  const bytes = new Uint8Array(length);
  for (let i = 0; i < length; i++) bytes[i] = i < start.length ? start[i]! : i % 251;
  return bytes;
};
const base64 = (bytes: Uint8Array) => btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(""));
const PNG = file(SIGNATURE);

async function publish(key = KEY) {
  const response = await httpPublish({ title: "t", html: META }, key);
  expect(response.status).toBe(201);
  return (await response.json<{ artifactId: string }>()).artifactId;
}

/** One request, as [status or ok, body]. */
type Add = (artifactId: unknown, imageBase64: unknown, key?: string | null) => Promise<[boolean, any]>;
const http: Add = async (artifactId, imageBase64, key = KEY) => {
  const response = await call(`/v1/artifacts/${artifactId}/images`, {
    method: "POST",
    headers: headers(key, { "Content-Type": "application/json" }),
    // The body cannot name another artifact, or a type.
    body: JSON.stringify({ imageBase64, artifactId: "ignored", contentType: "image/svg+xml" }),
  });
  return [response.status === 201, await response.json()];
};
const mcp: Add = async (artifactId, imageBase64, key = KEY) => {
  const result = await tool("add_preview_image", { artifactId, imageBase64, contentType: "image/svg+xml" }, key);
  return [!result.isError, result.structuredContent];
};

const rows = async () =>
  (await env.DB.prepare("SELECT * FROM images ORDER BY rowid").all<any>()).results;
const files = async () => (await env.ARTIFACTS.list()).objects.map((o) => o.key).filter((k) => k.includes("/images/"));
const stored = async () => [(await rows()).length, (await files()).length];

describe.each([
  ["HTTP", http],
  ["MCP", mcp],
] as const)("adding a preview image over %s", (_name, add) => {
  it.each([
    ["a PNG", PNG, "image/png"],
    ["a JPEG", file([0xff, 0xd8, 0xff, 0xdb]), "image/jpeg"],
    ["1 JPEG signature alone", new Uint8Array([0xff, 0xd8, 0xff]), "image/jpeg"],
    ["500,000 bytes", file(SIGNATURE, 500_000), "image/png"],
  ])("stores %s under its own type, as sent, and only its id's hash", async (_what, bytes, type) => {
    const artifactId = await publish();
    const [ok, body] = await add(artifactId, base64(bytes));
    expect([ok, Object.keys(body)]).toEqual([true, ["imageUrl"]]);
    const imageId = /^https:\/\/[a-z.-]+\/i\/([0-9a-hjkmnp-tv-z]{26})$/.exec(body.imageUrl)![1]!;
    expect(body.imageUrl.startsWith(`${env.VIEW_BASE}/i/`)).toBe(true);
    const row = (await rows()).at(-1);
    expect(row).toMatchObject({
      id_hash: await sha256Hex(imageId),
      artifact_id: artifactId,
      content_type: type,
      sha256: await sha256Hex(bytes),
      bytes: bytes.length,
      created_by: "agent:test",
    });
    expect(row.r2_key).toMatch(new RegExp(`^artifacts/${artifactId}/images/[0-9a-f-]{36}$`));
    expect(new Uint8Array(await (await env.ARTIFACTS.get(row.r2_key))!.arrayBuffer())).toEqual(bytes);
    expect(JSON.stringify(row)).not.toContain(imageId);
  });

  it.each([
    ["SVG", base64(new Uint8Array(ascii('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>'))), "invalid_request"],
    ["HTML", base64(new Uint8Array(ascii("<!doctype html><script>alert(1)</script>"))), "invalid_request"],
    ["a GIF", base64(file(ascii("GIF89a"))), "invalid_request"],
    ["HTML before a PNG", base64(file(ascii("<p>" + String.fromCharCode(...SIGNATURE)))), "invalid_request"],
    ["a PNG signature cut short", base64(new Uint8Array(SIGNATURE.slice(0, 7))), "invalid_request"],
    ["an empty file", "", "invalid_request"],
    ["not base64", "%%%%", "invalid_request"],
    ["base64 without its padding", base64(file(SIGNATURE, 47)).replace(/=+$/, ""), "invalid_request"],
    ["base64 with a newline", `${base64(PNG).slice(0, 8)}\n${base64(PNG).slice(8)}`, "invalid_request"],
    ["base64url", base64(file(SIGNATURE.concat([0xfb, 0xff]))).replaceAll("+", "-").replaceAll("/", "_"), "invalid_request"],
    ["a data: address", `data:image/png;base64,${base64(PNG)}`, "invalid_request"],
    ["a number", 7, "invalid_request"],
    ["nothing", undefined, "invalid_request"],
    ["500,001 bytes", base64(file(SIGNATURE, 500_001)), "too_large"],
    ["1,000,000 bytes", base64(file(SIGNATURE, 1_000_000)), "too_large"],
  ])("refuses %s and stores nothing", async (_what, imageBase64, code) => {
    const artifactId = await publish();
    const before = await stored();
    const [ok, body] = await add(artifactId, imageBase64);
    expect([ok, body.error.code]).toEqual([false, code]);
    expect(await stored()).toEqual(before);
  });

  it("keeps e2e and every other key apart, and answers unknown pages the same way", async () => {
    const mine = await publish();
    const e2e = await publish(E2E_KEY);
    const before = await stored();
    for (const [artifactId, key] of [
      [mine, E2E_KEY],
      [e2e, KEY],
      ["01890000-0000-7000-8000-000000000000", KEY],
      ["nonsense", KEY],
    ] as const) {
      expect(await add(artifactId, base64(PNG), key)).toEqual([false, { error: { code: "not_found", message: "no such artifact" } }]);
    }
    expect(await stored()).toEqual(before);
    expect((await add(e2e, base64(PNG), E2E_KEY))[0]).toBe(true);
    // Any other key may add to a page whose id it has (FDN-031).
    expect((await add(mine, base64(PNG), OTHER_KEY))[0]).toBe(true);
  });

  it("refuses without a key, and does not ask for the flag", async () => {
    const artifactId = await publish();
    const before = await stored();
    for (const key of [null, "wrong"]) {
      const [ok, body] = await add(artifactId, base64(PNG), key);
      expect([ok, body.error.code]).toEqual([false, "unauthorized"]);
    }
    expect(asked).toEqual([]);
    expect(await stored()).toEqual(before);
  });

  it.each([[false], ["down"]] as const)("is switched off when the flag answers %s, and stores nothing", async (answer) => {
    const artifactId = await publish();
    const before = await stored();
    flag = answer;
    expect(await add(artifactId, base64(PNG))).toEqual([
      false,
      { error: { code: "not_found", message: "adding preview images is switched off right now" } },
    ]);
    expect(asked).toEqual([["spectral-preview-images"]]);
    expect(await stored()).toEqual(before);
  });
});

// The CPU limit is tight for large bodies, and the MCP adapter keeps a clone of the
// request for put_back_artifact (T-0036): an image's body must be parsed only once.
it("parses an MCP add_preview_image body of 500,000 bytes once", async () => {
  const artifactId = await publish();
  const imageBase64 = base64(file(SIGNATURE, 500_000));
  const parse = vi.spyOn(JSON, "parse");
  const request = JSON.stringify({
    jsonrpc: "2.0",
    id: 1,
    method: "tools/call",
    params: { name: "add_preview_image", arguments: { artifactId, imageBase64 } },
  });
  const response = await call("/mcp", {
    method: "POST",
    headers: headers(KEY, { "Content-Type": "application/json", Accept: "application/json, text/event-stream" }),
    body: request,
  });
  expect(await response.text()).toContain("imageUrl");
  expect(parse.mock.calls.filter(([text]) => typeof text === "string" && text.includes(imageBase64))).toHaveLength(1);
});

// Pictures made small (T-0085, R-0014 §3): Images is a test double, because the real one is a Cloudflare service.
// The rule is the core's; the double only answers, or fails, as the service may.
const FOUNDER = "founder-test-key";
const JPEG_HEAD = [0xff, 0xd8, 0xff, 0xdb];
const jpeg = (length: number) => file(JPEG_HEAD, length);
const png = (length: number) => file(SIGNATURE, length);

interface Call { transform: any; output: any; inputBytes: number }
let calls: Call[];
const realImages = env.IMAGES;
/** What the double answers for each call: bytes, or a failure like Images' 9422 when its allowance is used up. */
let answers: ((call: Call, n: number) => Uint8Array)[];
afterEach(() => {
  env.IMAGES = realImages;
});
async function images(...next: typeof answers) {
  calls = [];
  answers = next;
  env.IMAGES = {
    input(stream: ReadableStream<Uint8Array>) {
      const pending: Partial<Call> = { transform: undefined };
      const chain = {
        transform(t: unknown) {
          pending.transform = t;
          return chain;
        },
        async output(o: unknown) {
          const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
          const call = { transform: pending.transform, output: o, inputBytes: bytes.byteLength };
          calls.push(call);
          const answer = answers[calls.length - 1] ?? (() => { throw new Error("no answer"); });
          const out = answer(call, calls.length);
          return { response: () => new Response(out) };
        },
      };
      return chain;
    },
  } as unknown as ImagesBinding;
}
const refuse9422 = () => {
  throw Object.assign(new Error("9422"), { code: 9422 });
};

interface Issued { accountId: string; key: string }
async function makeAccount(): Promise<Issued> {
  const response = await call("/v1/accounts", { method: "POST", headers: headers(FOUNDER, { "Content-Type": "application/json" }), body: "{}" });
  expect(response.status).toBe(201);
  return response.json<Issued>();
}
const lastRow = async () => (await rows()).at(-1);
const storedBytes = async (row: any) => new Uint8Array(await (await env.ARTIFACTS.get(row.r2_key))!.arrayBuffer());

describe.each([
  ["HTTP", http],
  ["MCP add_image", async (artifactId: unknown, imageBase64: unknown, key: string | null = KEY): Promise<[boolean, any]> => {
    const result = await tool("add_image", { artifactId, imageBase64 }, key);
    return [!result.isError, result.structuredContent];
  }],
] as const)("a picture made small, over %s", (_name, add) => {
  beforeEach(() => {
    shrinkFlag = true;
  });

  it("stores a large JPEG as the small JPEG Images gave, asked for 1,600 pixels, never enlarged, quality 80", async () => {
    const small = jpeg(300_000);
    await images(() => small);
    const artifactId = await publish();
    const [ok, body] = await add(artifactId, base64(jpeg(2_900_000)));
    expect([ok, Object.keys(body)]).toEqual([true, ["imageUrl"]]);
    expect(calls).toEqual([
      { inputBytes: 2_900_000, transform: { width: 1600, height: 1600, fit: "scale-down" }, output: { format: "image/jpeg", quality: 80, background: "#ffffff" } },
    ]);
    const row = (await lastRow())!;
    expect(row).toMatchObject({ content_type: "image/jpeg", bytes: 300_000, sha256: await sha256Hex(small), artifact_id: artifactId });
    expect(await storedBytes(row)).toEqual(small);
  });

  it("keeps a PNG a PNG when the result is small enough, in one transformation", async () => {
    const small = png(200_000);
    await images(() => small);
    const artifactId = await publish();
    expect((await add(artifactId, base64(png(2_000_000))))[0]).toBe(true);
    expect(calls.map((c) => c.output)).toEqual([{ format: "image/png" }]);
    expect(await lastRow()).toMatchObject({ content_type: "image/png", bytes: 200_000 });
  });

  it("encodes a PNG that is still over 500,000 bytes once more, as a JPEG on white, and stores that", async () => {
    const big = png(700_000);
    const small = jpeg(150_000);
    await images(() => big, () => small);
    const artifactId = await publish();
    expect((await add(artifactId, base64(png(2_500_000))))[0]).toBe(true);
    expect(calls.map((c) => [c.output, c.inputBytes])).toEqual([
      [{ format: "image/png" }, 2_500_000],
      [{ format: "image/jpeg", quality: 80, background: "#ffffff" }, 700_000],
    ]);
    const row = (await lastRow())!;
    expect(row).toMatchObject({ content_type: "image/jpeg", bytes: 150_000 });
    expect(await storedBytes(row)).toEqual(small);
  });

  it.each([
    ["a PNG still over as a JPEG", [() => png(700_000), () => jpeg(600_000)], png(2_500_000), 2],
    ["a JPEG still over after one transformation", [() => jpeg(550_000)], jpeg(2_500_000), 1],
  ] as const)("refuses %s as too large, in words that say so, and stores nothing", async (_what, outs, sent, n) => {
    await images(...outs);
    const artifactId = await publish();
    const before = await stored();
    const [ok, body] = await add(artifactId, base64(sent));
    expect([ok, body.error.code]).toEqual([false, "too_large"]);
    expect(body.error.message).toMatch(/still over 500000 bytes after it was made smaller/);
    expect(calls).toHaveLength(n);
    expect(await stored()).toEqual(before);
  });

  it("counts the stored bytes, which are the small result's, against the account", async () => {
    const small = jpeg(200_000);
    await images(() => small, () => small);
    const account = await makeAccount();
    const artifactId = await publish(account.key);
    const pageBytes = (await env.DB.prepare("SELECT SUM(bytes) AS n FROM versions WHERE artifact_id = ?").bind(artifactId).first<{ n: number }>())!.n;
    // Room for the small picture and not for the large one it came from.
    await env.DB.prepare("UPDATE accounts SET limit_bytes = ? WHERE id = ?").bind(pageBytes + 200_000 + 10, account.accountId).run();
    expect((await add(artifactId, base64(jpeg(2_900_000)), account.key))[0]).toBe(true);
    const held = (await env.DB.prepare("SELECT SUM(bytes) AS n FROM images WHERE artifact_id = ?").bind(artifactId).first<{ n: number }>())!.n;
    expect(held).toBe(200_000);
    // The second would pass 100% of the room: refused by storage, and no file or row stays.
    const before = await stored();
    const [ok, body] = await add(artifactId, base64(jpeg(2_900_000)), account.key);
    expect([ok, body.error.code]).toEqual([false, "limit_reached"]);
    expect(await stored()).toEqual(before);
  });

  it.each([
    ["Images refusing, as when the allowance is used up", refuse9422],
    ["an answer that is not a picture", () => new Uint8Array(ascii("<html>"))],
    ["an answer of another type than asked", () => jpeg(1000)],
    ["an empty answer", () => new Uint8Array(0)],
  ] as const)("falls back to today's rule on %s: a 400,000-byte PNG as sent, a 2 MB one refused", async (_what, failing) => {
    await images(failing, failing, failing);
    const artifactId = await publish();
    const sent = png(400_000);
    expect((await add(artifactId, base64(sent)))[0]).toBe(true);
    expect(await storedBytes((await lastRow())!)).toEqual(sent);
    const before = await stored();
    const [ok, body] = await add(artifactId, base64(png(2_000_000)));
    expect([ok, body.error.code]).toEqual([false, "too_large"]);
    expect(body.error.message).toMatch(/at most 500000 bytes: make it smaller yourself/);
    expect(await stored()).toEqual(before);
  });

  it("falls back, as sent, when only the second transformation of a PNG fails", async () => {
    await images(() => png(700_000), refuse9422);
    const artifactId = await publish();
    // 450,000 bytes as sent: fine as sent. (Its first result is bigger than itself, which is the double's doing.)
    const sent = png(450_000);
    expect((await add(artifactId, base64(sent)))[0]).toBe(true);
    expect(calls).toHaveLength(2);
    expect(await storedBytes((await lastRow())!)).toEqual(sent);
  });

  it("refuses a picture over 3,000,000 bytes, and one that is not a PNG or a JPEG, without asking Images", async () => {
    await images(() => jpeg(1000));
    const artifactId = await publish();
    expect((await add(artifactId, base64(jpeg(3_000_001))))[1].error.code).toBe("too_large");
    expect((await add(artifactId, base64(file(ascii("GIF89a"), 5000))))[1].error.code).toBe("invalid_request");
    expect((await add(artifactId, base64(file(ascii("<svg"), 5000))))[1].error.code).toBe("invalid_request");
    expect(calls).toEqual([]);
    expect((await add(artifactId, base64(jpeg(3_000_000))))[0]).toBe(true);
  });

  it("asks Images only after the key, the page and the limits are checked", async () => {
    await images(() => jpeg(1000), () => jpeg(1000));
    const mine = await publish();
    const e2e = await publish(E2E_KEY);
    for (const [id, key] of [[mine, null], [mine, "wrong"], [mine, E2E_KEY], [e2e, KEY], ["nonsense", KEY]] as const) {
      expect((await add(id, base64(jpeg(2_000_000)), key))[0]).toBe(false);
    }
    const account = await makeAccount();
    const page = await publish(account.key);
    await env.DB.prepare("UPDATE accounts SET limit_bytes = 1 WHERE id = ?").bind(account.accountId).run();
    expect((await add(page, base64(jpeg(2_000_000)), account.key))[1].error.code).toBe("limit_reached");
    expect(calls).toEqual([]);
  });
});

describe("with the flag off, Images is never asked", () => {
  it("stores a 400,000-byte PNG as sent, refuses a 2 MB one with words that say to make it smaller, and asks nothing", async () => {
    await images(() => jpeg(1000));
    const artifactId = await publish();
    const sent = png(400_000);
    expect((await http(artifactId, base64(sent)))[0]).toBe(true);
    expect(await storedBytes((await lastRow())!)).toEqual(sent);
    const [ok, body] = await http(artifactId, base64(png(2_000_000)));
    expect([ok, body.error.code]).toEqual([false, "too_large"]);
    expect(body.error.message).toMatch(/at most 500000 bytes: make it smaller yourself/);
    expect(calls).toEqual([]);
  });

  it("asks PostHog for the shrink flag only for a caller with a key, and fails closed when PostHog is down", async () => {
    await images(() => jpeg(1000));
    shrinkFlag = true;
    const artifactId = await publish();
    asked = [];
    await http(artifactId, base64(png(400_000)), null);
    expect(asked).toEqual([]);
    await http(artifactId, base64(png(400_000)));
    expect(asked).toEqual([["spectral-preview-images"], ["spectral-image-shrink"]]);
    expect(calls).toHaveLength(1);
    // PostHog down: both flags fail closed. The picture flag is off, so nothing is stored at all.
    resetFlags();
    flag = "down";
    expect((await http(artifactId, base64(png(400_000))))[0]).toBe(false);
    expect(calls).toHaveLength(1);
  });

  it("works with no Images binding at all, the flag on", async () => {
    shrinkFlag = true;
    env.IMAGES = undefined;
    const artifactId = await publish();
    expect((await http(artifactId, base64(png(400_000))))[0]).toBe(true);
    expect((await http(artifactId, base64(png(2_000_000))))[1].error.code).toBe("too_large");
  });
});

describe("pictures on a page and in a day (R-0014 §4)", () => {
  const add = async (artifactId: string, key: string, via: "http" | "mcp" = "http") =>
    (await (via === "http" ? http : mcp)(artifactId, base64(PNG), key))[1];

  it("refuses the 31st picture on a page, with limit_reached, over HTTP and MCP, and stores nothing", async () => {
    const account = await makeAccount();
    const page = await publish(account.key);
    const other = await publish(account.key);
    for (let i = 0; i < 30; i++) expect(await add(page, account.key)).toHaveProperty("imageUrl");
    const before = await stored();
    for (const via of ["http", "mcp"] as const) {
      const body = await add(page, account.key, via);
      expect(body.error.code).toBe("limit_reached");
      expect(body.error.message).toMatch(/limit of 30 pictures/);
    }
    expect(await stored()).toEqual(before);
    // Another page of the account still takes one; the limit is the page's.
    expect(await add(other, account.key)).toHaveProperty("imageUrl");
  });

  it("refuses the 101st picture an account adds in a day, and not another account's, and stores nothing", async () => {
    const account = await makeAccount();
    const other = await makeAccount();
    const pages = [await publish(account.key), await publish(account.key), await publish(account.key), await publish(account.key)];
    for (let i = 0; i < 100; i++) expect(await add(pages[i % 4]!, account.key)).toHaveProperty("imageUrl");
    const before = await stored();
    const body = await add(pages[0]!, account.key);
    expect([body.error.code, body.error.message]).toEqual(["limit_reached", expect.stringMatching(/100 pictures added in a day/)]);
    expect((await add(pages[1]!, account.key, "mcp")).error.code).toBe("limit_reached");
    expect(await stored()).toEqual(before);
    expect(await add(await publish(other.key), other.key)).toHaveProperty("imageUrl");
    // Yesterday's do not count.
    await env.DB.prepare("UPDATE images SET created_at = '2020-01-01T00:00:00.000Z'").run();
    expect(await add(pages[0]!, account.key)).toHaveProperty("imageUrl");
  });

  it("applies with the flag on as with it off, before Images is asked", async () => {
    shrinkFlag = true;
    await images(() => png(100));
    const account = await makeAccount();
    const page = await publish(account.key);
    for (let i = 0; i < 30; i++) {
      await env.DB.prepare("INSERT INTO images (id_hash, artifact_id, r2_key, content_type, sha256, bytes, created_at, created_by) VALUES (?1, ?2, ?3, 'image/png', 's', 1, ?4, 'x')")
        .bind(`h${i}`, page, `k${i}`, new Date().toISOString()).run();
    }
    const body = await add(page, account.key);
    expect(body.error.code).toBe("limit_reached");
    expect(calls).toEqual([]);
  });

  it("add_preview_image and add_image answer alike, for every key", async () => {
    const mine = await publish();
    const e2e = await publish(E2E_KEY);
    for (const name of ["add_preview_image", "add_image"]) {
      for (const [id, key] of [[mine, E2E_KEY], [e2e, KEY], ["nonsense", KEY]] as const) {
        const result = await tool(name, { artifactId: id, imageBase64: base64(PNG) }, key);
        expect([result.isError, result.structuredContent]).toEqual([true, { error: { code: "not_found", message: "no such artifact" } }]);
      }
      expect((await tool(name, { artifactId: mine, imageBase64: base64(PNG) })).isError).toBe(false);
    }
  });
});
