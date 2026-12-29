// The size of the chat view (T-0103), in Chromium, in the sandbox-proxy shape of chat app, with the real Workers and the official host half of the MCP Apps SDK
// (tests only). Proved here: no notification storm or feedback loop (one host echo case, and a change of the host's room), and the page frame stays 640px. T-0154 (R-0023 C4) cut the
// height-reporting and the other echo tests and the srcdoc shape. Every wait is on a locator or a state of the page, never a delay (FDN-027).
import { build } from "esbuild";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { KEY, META, startWorkers } from "../test/workers.mjs";
import { listenOnFreePort, onFreePort } from "./stack.mjs";
import { openCount, openThread, reload } from "./chat-view.mjs";

const here = (path) => fileURLToPath(new URL(path, import.meta.url));
const LOOK = '<link rel="stylesheet" href="/_sdk/@speck/look@0.2.0/look.css">';

let browser;
let on;
let viewOrigin;
let hostJs;
let hostPort;
let sandboxPort;
const servers = [];

function hostPolicy(csp = {}) {
  const r = (csp.resourceDomains || []).join(" ");
  return [
    "default-src 'none'",
    `script-src 'self' 'unsafe-inline' ${r}`,
    `style-src 'self' 'unsafe-inline' ${r}`,
    `img-src 'self' data: ${r}`,
    `font-src 'self' data: ${r}`,
    `media-src 'self' data: ${r}`,
    `connect-src ${(csp.connectDomains || []).join(" ") || "'none'"}`,
    `frame-src ${(csp.frameDomains || []).join(" ") || "'none'"}`,
    `base-uri ${(csp.baseUriDomains || []).join(" ") || "'self'"}`,
    "object-src 'none'",
  ].join("; ");
}
const serve = (host, handler) => listenOnFreePort(createServer(handler), host);

beforeAll(async () => {
  on = await onFreePort((viewPort) => {
    viewOrigin = `http://127.0.0.1:${viewPort}`;
    return startWorkers({
      viewPort,
      artifactOrigin: viewOrigin,
      viewBase: viewOrigin,
    });
  });
  hostJs = (
    await build({ entryPoints: [here("chat-preview-host/host.js")], bundle: true, write: false, format: "esm", logLevel: "silent" })
  ).outputFiles[0].text;
  servers.push(
    await serve("localhost", (request, response) => {
      if (request.url === "/host.js") return response.writeHead(200, { "content-type": "text/javascript" }).end(hostJs);
      response.writeHead(200, { "content-type": "text/html" }).end('<!DOCTYPE html><body><script type="module" src="/host.js"></script></body>');
    }),
    await serve("127.0.0.1", (request, response) => {
      const url = new URL(request.url, "http://127.0.0.1");
      if (url.pathname === "/sandbox.js") {
        return response.writeHead(200, { "content-type": "text/javascript" }).end(readFileSync(here("chat-preview-host/sandbox.js")));
      }
      response
        .writeHead(200, { "content-type": "text/html", "content-security-policy": hostPolicy(JSON.parse(url.searchParams.get("csp") || "{}")) })
        .end('<!DOCTYPE html><body style="margin:0"><script src="/sandbox.js"></script></body>');
    }),
  );
  [hostPort, sandboxPort] = servers.map((server) => server.address().port);
  browser = await chromium.launch();
}, 120_000);
afterAll(async () => {
  await browser?.close();
  for (const server of servers) server.close();
  await on?.dispose();
});

const api = (workers, path, body, method = "POST") =>
  fetch(`${workers.urls.api}${path}`, {
    method,
    headers: { authorization: `Bearer ${KEY}`, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
async function mcp(workers, method, params) {
  const response = await fetch(`${workers.urls.api}/mcp`, {
    method: "POST",
    headers: { authorization: `Bearer ${KEY}`, "content-type": "application/json", accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  const text = await response.text();
  const line = text.split("\n").find((l) => l.startsWith("data: "));
  const message = JSON.parse(line ? line.slice(6) : text);
  if (message.error) throw new Error(message.error.message);
  return message.result;
}
async function publish(workers, title, html) {
  const response = await api(workers, "/v1/artifacts", { title, html });
  if (response.status !== 201) throw new Error(`publish: ${response.status} ${await response.text()}`);
  return (await response.json()).artifactId;
}
const stored = async (artifactId, include = "all") => (await (await api(on, `/v1/artifacts/${artifactId}/comments?include=${include}`, undefined, "GET")).json()).threads;

async function draw(mode, workers, artifactId, { theme, viewport, colorScheme, containerDimensions, echo, windowHeight } = {}) {
  const { tools } = await mcp(workers, "tools/list", {});
  const appTools = tools.filter((t) => (t._meta?.ui?.visibility ?? ["model", "app"]).includes("app")).map((t) => t.name);
  const toolResult = await mcp(workers, "tools/call", { name: "show_page", arguments: { artifactId } });
  const { contents } = await mcp(workers, "resources/read", { uri: tools.find((t) => t.name === "show_page")._meta.ui.resourceUri });
  const csp = contents[0]._meta.ui.csp;
  const page = await browser.newPage({ viewport: viewport ?? { width: 1280, height: 900 }, colorScheme: colorScheme ?? "light", deviceScaleFactor: 2 });
  await page.exposeFunction("mcp", (method, params) => mcp(workers, method, params));
  await page.goto(`http://localhost:${hostPort}/`);
  await page.waitForFunction(() => typeof window.startHost === "function");
  await page.evaluate((args) => window.startHost(args), {
    mode,
    policy: hostPolicy(csp),
    sandboxUrl: `http://127.0.0.1:${sandboxPort}/sandbox.html?csp=${encodeURIComponent(JSON.stringify(csp))}`,
    html: contents[0].text,
    csp,
    toolResult,
    appTools,
    theme,
    containerDimensions,
    echo,
    windowHeight,
  });
  const view = mode === "direct" ? page.frameLocator("#proxy") : page.frameLocator("#proxy").frameLocator("#view");
  return { page, view, pageFrame: view.frameLocator("#frame"), log: () => page.evaluate(() => structuredClone(window.hostLog)) };
}


const PAGE = `<!doctype html>${META}${LOOK}<main><h1>Plan</h1><p id="p">Some text.</p></main>`;

async function ready(shown) {
  await shown.pageFrame.locator("html").waitFor({ state: "attached" });
  await shown.view.locator("#comment:not([disabled])").waitFor();
}
const sizes = (shown) => shown.page.evaluate(() => window.hostLog.sizeList.map((s) => s.height));
/** The content's height as the page itself measures it. */
const content = (shown) =>
  shown.view.locator("body").evaluate((body) => {
    const style = getComputedStyle(body);
    return body.getBoundingClientRect().height + parseFloat(style.marginTop) + parseFloat(style.marginBottom);
  });
const frameHeight = (shown) => shown.view.locator("#frame").evaluate((el) => el.getBoundingClientRect().height);
/** Wait until the last size the host was told is within a pixel of the content's height. */
async function settled(shown) {
  const h = await content(shown);
  await shown.page.waitForFunction((h) => Math.abs(window.hostLog.sizeList.at(-1)?.height - h) <= 1, h);
  return h;
}
const comment = (artifactId, n) =>
  mcp(on, "tools/call", { name: "add_comment", arguments: { artifactId, text: `Note number ${n}`, version: 1 } });

// T-0154 (R-0023 C4): only the no-loop test is kept, in one shape (the proxy shape).
for (const mode of ["proxy"]) {
  describe(`in the chat app's ${mode} shape`, () => {
    // T-0154: one echo case is kept (the others were cut): the host feeds the reported height back, with one open thread.
    it("keeps the frame at 640 and settles when the host echoes the reported height back as height, with 1 open thread(s)", async () => {
      const artifactId = await publish(on, "echo-height-1", PAGE);
      await comment(artifactId, 1);
      const shown = await draw(mode, on, artifactId, { viewport: { width: 390, height: 900 }, echo: "height" });
      await ready(shown);
      await shown.view.locator(".thread").waitFor({ state: "attached" });
      await settled(shown);
      // Nudge the loop once more with a change of content, so that the host echoes at least twice after the load.
      await reload(shown);
      await settled(shown);
      const reported = await sizes(shown);
      const count = reported.length;
      // Quiet: a frame that is stable and a host that has nothing new to echo. Draw one more frame's worth of layout, then compare.
      await shown.page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      expect((await sizes(shown)).length).toBe(count);
      const distinct = reported.filter((h, i) => i === 0 || h !== reported[i - 1]);
      // Bounded rounds: the load and the reload move the content (loading text, threads), and each move is reported once; nothing else.
      expect(reported.length, JSON.stringify(reported)).toBeLessThanOrEqual(8);
      expect(distinct.length, JSON.stringify(reported)).toBeLessThanOrEqual(6);
      expect(await frameHeight(shown)).toBe(640);
      await shown.page.close();
    });

    it("sends a bounded number of notifications after one change, and a change of the host's room does not set up a loop", async () => {
      const artifactId = await publish(on, "storm", PAGE);
      for (const n of [1, 2]) await comment(artifactId, n);
      const shown = await draw(mode, on, artifactId, { viewport: { width: 390, height: 900 } });
      await ready(shown);
      await shown.view.locator(".thread").nth(1).waitFor({ state: "attached" });
      await settled(shown);
      // The load, with its comments, took a handful.
      expect((await sizes(shown)).length).toBeLessThanOrEqual(12);
      // The menu, the list, a thread and its reply form lie over the view: none of them changes the height reported, nor does a change of thread.
      let count = (await sizes(shown)).length;
      await openThread(shown, 1);
      await shown.view.locator('.thread.current button:text-is("Reply")').click();
      await shown.view.locator('.thread.current button:text-is("Resolve")').click();
      await openCount(shown, 1);
      await settled(shown);
      expect(await frameHeight(shown)).toBe(640);
      expect((await sizes(shown)).length).toBe(count);
      // The host states a small room: the frame ignores it and the view reports nothing new.
      count = (await sizes(shown)).length;
      await shown.page.evaluate(() => window.bridge.sendHostContextChange({ containerDimensions: { maxHeight: 400 } }));
      await settled(shown);
      expect(await frameHeight(shown)).toBe(640);
      // A request that round-trips through the host and back: whatever the page was going to say has been said.
      await reload(shown);
      await settled(shown);
      expect((await sizes(shown)).length - count).toBeLessThanOrEqual(4);
      await shown.page.close();
    });
  });
}
