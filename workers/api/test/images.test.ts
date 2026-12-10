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
let asked: unknown[];
beforeEach(() => {
  resetFlags();
  flag = true;
  asked = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
    const body = JSON.parse(init!.body as string);
    asked.push(body.flag_keys_to_evaluate);
    if (flag === "down") throw new TypeError("PostHog is unreachable");
    return Response.json({ flags: { [body.flag_keys_to_evaluate[0]]: { enabled: flag } }, errorsWhileComputingFlags: false });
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
