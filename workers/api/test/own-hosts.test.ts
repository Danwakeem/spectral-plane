// T-0235 (FDN-101): the Worker answers only on its own hosts, so that another name pointed at it reaches nothing.
import { beforeAll, describe, expect, it } from "vitest";
import worker from "../src/index";
import type { Env } from "../src/env";
import { env, headers, KEY, migrate, ORIGIN } from "./helpers";

beforeAll(migrate);

const APP = "https://app.speck.page";
const ctx = { waitUntil: () => {}, passThroughOnException: () => {}, props: {} } as unknown as ExecutionContext;
const send = (url: string, init: RequestInit = {}, as: Env = env) =>
  worker.fetch(new Request(url, { redirect: "manual", ...init }) as never, as, ctx);

const initialize = {
  method: "POST",
  headers: headers(KEY, { "Content-Type": "application/json", Accept: "application/json, text/event-stream" }),
  body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } } }),
};
const preflight = { method: "OPTIONS", headers: { Origin: "https://evil.example", "Access-Control-Request-Method": "POST" } };

// Path, request, and the status each of our two hosts gives it, as before this rule.
const requests: [string, RequestInit, app: number, dev: number][] = [
  ["/v1/whoami", { headers: headers(KEY) }, 200, 200],
  ["/mcp", initialize, 200, 200],
  ["/", {}, 200, 404],
  ["/_api/pages", {}, 401, 404],
  ["/authorize", {}, 200, 404],
  ["/v1/artifacts", preflight, 404, 404],
];

/** An environment that records every binding and secret a request reaches for. */
function watched(touched: string[]): Env {
  return new Proxy(env, {
    get(target, name) {
      if (!["APP_ORIGIN", "API_ORIGIN", "DEV_HOSTS"].includes(String(name))) touched.push(String(name));
      return Reflect.get(target, name);
    },
  });
}

async function expectNothing(url: string, init: RequestInit = {}, over: Partial<Env> = {}) {
  const touched: string[] = [];
  const response = await send(url, init, over.DEV_HOSTS === undefined ? watched(touched) : { ...env, ...over });
  expect([response.status, [...response.headers], await response.text()], `${init.method ?? "GET"} ${url}`).toEqual([404, [], ""]);
  expect(touched, url).toEqual([]);
}

describe("the Worker's own hosts", () => {
  it.each([
    "https://pages.example.com",
    "https://evil.workers.dev",
    "https://spectral-api.evil.workers.dev",
    "https://xspectral-api.example.workers.dev",
    "https://app.speck.page.example.com",
    "https://xapp.speck.page",
    "https://x.app.speck.page",
    "https://speck.page",
    "https://speck.page.",
    "https://PAGES.example.com",
    "https://app.speck.page:8443",
    "https://spectral-api.example.workers.dev:8443",
    "https://app.speck.page..",
    "https://192.0.2.1",
    "https://[2001:db8::1]",
    "http://localhost:8787",
    "http://127.0.0.1:8787",
  ])("answers nothing on %s, and reads nothing", async (host) => {
    for (const [path, init] of requests) await expectNothing(host + path, init);
  });

  it("answers as before on the app's host and its workers.dev host, in any case and with a trailing dot", async () => {
    for (const [path, init, app, dev] of requests) {
      expect((await send(APP + path, init)).status, `app ${path}`).toBe(app);
      expect((await send(ORIGIN + path, init)).status, `workers.dev ${path}`).toBe(dev);
    }
    for (const host of ["https://APP.SPECK.PAGE", "https://app.speck.page.", "https://app.speck.page:443", "https://Spectral-API.example.workers.dev."]) {
      expect((await send(`${host}/v1/whoami`, { headers: headers(KEY) })).status, host).toBe(200);
    }
  });

  it("takes no host from a header a client sets", async () => {
    const claimed = { ...headers(KEY), Host: "app.speck.page", "X-Forwarded-Host": "app.speck.page" };
    await expectNothing("https://pages.example.com/v1/whoami", { headers: claimed });
  });

  it("answers on a local host, at any port, only when DEV_HOSTS names it", async () => {
    const DEV_HOSTS = "127.0.0.1,localhost";
    for (const url of ["http://127.0.0.1:8787/v1/whoami", "http://localhost:54321/v1/whoami"]) {
      expect((await send(url, { headers: headers(KEY) }, { ...env, DEV_HOSTS })).status, url).toBe(200);
    }
    await expectNothing("http://pages.localhost/v1/whoami", { headers: headers(KEY) }, { DEV_HOSTS });
    await expectNothing("http://127.0.0.2/v1/whoami", { headers: headers(KEY) }, { DEV_HOSTS });
  });

  it("answers nothing for an empty host, or with no host configured", async () => {
    // A Request cannot be built without a host over HTTP; this address has none.
    const none = { url: "file:///v1/whoami" } as Request;
    expect((await worker.fetch(none as never, { ...env, DEV_HOSTS: "" }, ctx)).status).toBe(404);
    const bare = { ...env, APP_ORIGIN: undefined, API_ORIGIN: undefined };
    expect((await send(`${ORIGIN}/v1/whoami`, { headers: headers(KEY) }, bare)).status).toBe(404);
  });

  it("leaves the viewer's RPC entrypoint and the scheduled handler alone: neither has a host to judge", async () => {
    const { ViewResolver } = await import("../src/index");
    const bare = { ...env, APP_ORIGIN: undefined, API_ORIGIN: undefined };
    const resolver = new ViewResolver(ctx, bare);
    expect(await resolver.resolve("0".repeat(26))).toBeDefined();
    await worker.scheduled({ scheduledTime: Date.now(), cron: "17 3 * * *" } as ScheduledController, bare);
  });
});
