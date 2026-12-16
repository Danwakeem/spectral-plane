import { applyD1Migrations, type D1Migration } from "cloudflare:test";
import { env as baseEnv, exports } from "cloudflare:workers";
import { expect } from "vitest";
import type { Env } from "../src/env";
import { sdkLeaks, sdkOnly } from "../../view/test/sdk-only";
import { artifactStore } from "../src/store";

export const env = baseEnv as unknown as Env & { TEST_MIGRATIONS: D1Migration[]; TEST_SDK_HEADERS: string };
export const ORIGIN = "https://spectral-api.example.workers.dev";
export const KEY = "test-publish-key";
export const OTHER_KEY = "other-publish-key";
export const E2E_KEY = "e2e-publish-key";

/** The share metadata publishing requires, to put before a test page. */
export const META =
  '<title>t</title><meta name="description" content="d"><meta property="og:title" content="t"><meta property="og:description" content="d">';

export const migrate = () => applyD1Migrations(env.DB, env.TEST_MIGRATIONS);

/** Every request in the suite goes through here, so criterion 4 is checked on every response. */
export async function call(path: string, init: RequestInit = {}): Promise<Response> {
  const response = await (exports as unknown as { default: Fetcher }).default.fetch(
    new Request(ORIGIN + path, init),
  );
  const forbidden = [...response.headers.keys()].filter(
    (h) => h.startsWith("access-control-") || h === "set-cookie",
  );
  expect(forbidden, `${init.method ?? "GET"} ${path} -> ${response.status}`).toEqual([]);
  // Nor any header meant only for the viewer's SDK files (CORP and the rest).
  expect(sdkLeaks(response.headers, sdkOnly(env.TEST_SDK_HEADERS)), `${path} -> ${response.status}`).toEqual([]);
  return response;
}

export function headers(key: string | null, extra: Record<string, string> = {}): Record<string, string> {
  return { ...(key === null ? {} : { Authorization: `Bearer ${key}` }), ...extra };
}

export const httpPublish = (body: unknown, key: string | null = KEY) =>
  call("/v1/artifacts", {
    method: "POST",
    headers: headers(key, { "Content-Type": "application/json" }),
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

export async function rpc(method: string, params: unknown, key: string | null = KEY): Promise<any> {
  const response = await call("/mcp", {
    method: "POST",
    headers: headers(key, {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
    }),
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  const text = await response.text();
  expect(response.status, text).toBe(200);
  const data = text.startsWith("{") ? text : /^data: ([^\r\n]*)/m.exec(text)![1]!;
  return JSON.parse(data);
}

export async function tool(name: string, args: unknown, key: string | null = KEY) {
  const message = await rpc("tools/call", { name, arguments: args }, key);
  expect(message.error).toBeUndefined();
  return message.result as { isError: boolean; structuredContent: any; content: { text: string }[] };
}

export const linkIdOf = (viewUrl: string) => new URL(viewUrl).pathname.replace(/^\/a\//, "");

export const count = async (table: "artifacts" | "versions" | "links") =>
  (await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${table}`).first<{ n: number }>())!.n;

/**
 * Sets an account's new pages to public (T-0124, R-0020 §7.1): a page published with that account's key then gets a link on speck.page, as
 * every page did before pages could be restricted. Tests that look at what a public link serves call it in their setup; none of their assertions change.
 */
export const publicNewPages = (accountId: string) => artifactStore(env).setNewPages(accountId, "public");
