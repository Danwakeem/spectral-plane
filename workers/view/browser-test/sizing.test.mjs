// The size of the chat view (T-0103), in Chromium, in both shapes of chat app (a sandbox proxy on another origin; an opaque srcdoc frame),
// with the real Workers and the official host half of the MCP Apps SDK (tests only). Proved here: the view reports the height of its own
// content, so it shrinks when its content does even though the chat app made its window taller; the page frame takes the room the host
// states (containerDimensions) within bounds and a taller default without it; and no notification storm or feedback loop. Every wait is on
// a locator or a state of the page, never a delay (FDN-027).
import { build } from "esbuild";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { KEY, META, startWorkers } from "../test/workers.mjs";
import { freePort } from "./stack.mjs";

const here = (path) => fileURLToPath(new URL(path, import.meta.url));
const LOOK = '<link rel="stylesheet" href="/_sdk/@speck/look@0.2.0/look.css">';

let browser;
let on; // chat preview, comments and revise on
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
const serve = (port, host, handler) =>
  new Promise((resolve) => {
    const server = createServer(handler);
    server.listen(port, host, () => resolve(server));
  });
const posthog = (enabled) => async (request) => {
  const body = await request.json();
  const flag = body.flag_keys_to_evaluate[0];
  return Response.json({ flags: { [flag]: { enabled: enabled.includes(flag) } }, errorsWhileComputingFlags: false });
};

beforeAll(async () => {
  const viewPort = await freePort();
  viewOrigin = `http://127.0.0.1:${viewPort}`;
  on = await startWorkers({
    viewPort,
    artifactOrigin: viewOrigin,
    viewBase: viewOrigin,
    outbound: posthog(["spectral-chat-preview", "spectral-comments", "spectral-revise"]),
  });
  hostJs = (
    await build({ entryPoints: [here("chat-preview-host/host.js")], bundle: true, write: false, format: "esm", logLevel: "silent" })
  ).outputFiles[0].text;
  [hostPort, sandboxPort] = [await freePort(), await freePort()];
  servers.push(
    await serve(hostPort, "localhost", (request, response) => {
      if (request.url === "/host.js") return response.writeHead(200, { "content-type": "text/javascript" }).end(hostJs);
      response.writeHead(200, { "content-type": "text/html" }).end('<!DOCTYPE html><body><script type="module" src="/host.js"></script></body>');
    }),
    await serve(sandboxPort, "127.0.0.1", (request, response) => {
      const url = new URL(request.url, "http://127.0.0.1");
      if (url.pathname === "/sandbox.js") {
        return response.writeHead(200, { "content-type": "text/javascript" }).end(readFileSync(here("chat-preview-host/sandbox.js")));
      }
      response
        .writeHead(200, { "content-type": "text/html", "content-security-policy": hostPolicy(JSON.parse(url.searchParams.get("csp") || "{}")) })
        .end('<!DOCTYPE html><body style="margin:0"><script src="/sandbox.js"></script></body>');
    }),
  );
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

async function draw(mode, workers, artifactId, { theme, viewport, colorScheme, containerDimensions, echo } = {}) {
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
  });
  const view = mode === "direct" ? page.frameLocator("#proxy") : page.frameLocator("#proxy").frameLocator("#view");
  return { page, view, pageFrame: view.frameLocator("#frame"), log: () => page.evaluate(() => structuredClone(window.hostLog)) };
}


const WINDOW = 760; // the height the test host gives the view's window (host.js)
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

for (const mode of ["proxy", "direct"]) {
  describe(`in the chat app's ${mode} shape`, () => {
    it("reports a smaller height after a thread is resolved and hidden, in a window the host made taller than the content", async () => {
      const artifactId = await publish(on, "shrink", PAGE);
      await comment(artifactId, 1);
      const shown = await draw(mode, on, artifactId, { viewport: { width: 390, height: 900 }, containerDimensions: { maxHeight: 460 } });
      await ready(shown);
      await shown.view.locator(".thread").waitFor();
      const before = await settled(shown);
      await shown.page.screenshot({ path: here(`../../../work/tasks/T-0103-view-height/before-resolve-${mode}.png`) });
      await shown.view.locator('.thread button:text-is("Resolve")').first().click();
      await shown.view.locator("#open-count").filter({ hasText: "0 open" }).waitFor();
      const after = await settled(shown);
      expect(after).toBeLessThan(before - 20);
      expect(after).toBeLessThan(WINDOW - 100); // the window is taller than the content now, and the report still shrank
      const reported = await sizes(shown);
      expect(reported.at(-1)).toBeLessThan(reported.filter((h) => h === Math.ceil(before)).at(-1));
      await shown.page.screenshot({ path: here(`../../../work/tasks/T-0103-view-height/after-resolve-${mode}.png`) });
      await shown.page.close();
    });

    it("reports the content's height, not the window's, when the window is taller than the content", async () => {
      const artifactId = await publish(on, "equal", PAGE);
      const shown = await draw(mode, on, artifactId, { viewport: { width: 390, height: 900 }, containerDimensions: { maxHeight: 500 } });
      await ready(shown);
      const h = await settled(shown);
      expect(h).toBeLessThan(WINDOW - 100);
      const last = (await sizes(shown)).at(-1);
      expect(Math.abs(last - h)).toBeLessThanOrEqual(1);
      await shown.page.close();
    });

    it("takes the host's stated room for the page frame, never above 640, never below 320, and 640 without it", async () => {
      const artifactId = await publish(on, "frame", PAGE);
      // [stated, expected frame]; null: the frame is what is left of the room after the view's own measured chrome.
      const cases = [
        [undefined, 640],
        [{ height: 900 }, 640],
        [{ maxHeight: 700 }, null],
        [{ maxHeight: 400 }, 320],
        [{ maxHeight: 0 }, 640],
        [{ maxHeight: "tall" }, 640],
      ];
      for (const [containerDimensions, expected] of cases) {
        const shown = await draw(mode, on, artifactId, { viewport: { width: 390, height: 900 }, containerDimensions });
        await ready(shown);
        await shown.page.waitForFunction(() => window.hostLog.initialized);
        if (expected === null) {
          // 700 less the chrome (about 200) is between the bounds, so the whole view is exactly as tall as the stated room.
          const h = await settled(shown);
          expect(Math.abs(h - containerDimensions.maxHeight), JSON.stringify(containerDimensions)).toBeLessThanOrEqual(1);
          const frame = await frameHeight(shown);
          expect(frame).toBeGreaterThan(320);
          expect(frame).toBeLessThan(640);
        } else expect(await frameHeight(shown), JSON.stringify(containerDimensions)).toBe(expected);
        if (containerDimensions === undefined || containerDimensions.height) await shown.page.screenshot({ path: here(`../../../work/tasks/T-0103-view-height/frame-${containerDimensions ? "host-900" : "default"}-${mode}.png`) });
        await shown.page.close();
      }
    });

    for (const echo of ["height", "maxHeight"]) {
      for (const threads of [0, 1]) {
        it(`settles when the host echoes the reported height back as ${echo}, with ${threads} open thread(s)`, async () => {
          const artifactId = await publish(on, `echo-${echo}-${threads}`, PAGE);
          if (threads) await comment(artifactId, 1);
          const shown = await draw(mode, on, artifactId, { viewport: { width: 390, height: 900 }, echo });
          await ready(shown);
          if (threads) await shown.view.locator(".thread").waitFor();
          await settled(shown);
          // Nudge the loop once more with a change of content, so that the host echoes at least twice after the load.
          await shown.view.locator("#reload").click();
          await shown.view.locator("#reload:not([disabled])").waitFor();
          await settled(shown);
          const reported = await sizes(shown);
          const count = reported.length;
          // Quiet: a frame that is stable and a host that has nothing new to echo. Draw one more frame's worth of layout, then compare.
          await shown.page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
          expect((await sizes(shown)).length).toBe(count);
          const distinct = reported.filter((h, i) => i === 0 || h !== reported[i - 1]);
          // Bounded rounds: after the load the reports are few and stop changing, and the last two are equal or the sequence ended.
          expect(distinct.length, JSON.stringify(reported)).toBeLessThanOrEqual(4);
          const frame = await frameHeight(shown);
          expect(frame).toBeLessThanOrEqual(640);
          expect(frame).toBeGreaterThanOrEqual(320);
          await shown.page.close();
        });
      }
    }

    it("sends a bounded number of notifications after one change, and a change of the host's room does not set up a loop", async () => {
      const artifactId = await publish(on, "storm", PAGE);
      for (const n of [1, 2]) await comment(artifactId, n);
      const shown = await draw(mode, on, artifactId, { viewport: { width: 390, height: 900 }, containerDimensions: { maxHeight: 600 } });
      await ready(shown);
      await shown.view.locator(".thread").nth(1).waitFor();
      await settled(shown);
      // The load, with its comments, took a handful.
      expect((await sizes(shown)).length).toBeLessThanOrEqual(12);
      // One change in the list: a few notifications at most, the last one the content's.
      let count = (await sizes(shown)).length;
      await shown.view.locator('.thread button:text-is("Resolve")').first().click();
      await shown.view.locator("#open-count").filter({ hasText: "1 open" }).waitFor();
      await settled(shown);
      expect((await sizes(shown)).length - count).toBeLessThanOrEqual(3);
      // The host says it has more room: the frame follows once, the view reports once or twice, and then it is quiet.
      count = (await sizes(shown)).length;
      await shown.page.evaluate(() => window.bridge.sendHostContextChange({ containerDimensions: { maxHeight: 2000 } }));
      await shown.view.locator("#frame").evaluate((el) => new Promise((resolve) => { const done = () => (el.getBoundingClientRect().height === 640 ? resolve() : requestAnimationFrame(done)); done(); }));
      await settled(shown);
      expect(await frameHeight(shown)).toBe(640);
      // A request that round-trips through the host and back: whatever the page was going to say has been said.
      await shown.view.locator("#reload").click();
      await shown.view.locator("#reload:not([disabled])").waitFor();
      await settled(shown);
      expect((await sizes(shown)).length - count).toBeLessThanOrEqual(4);
      await shown.page.close();
    });
  });
}
