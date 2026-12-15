// A person's picture beside their comments, in the chat view (T-0102, R-0017 task 3): the real API Worker and the real viewer, a chat
// app made of the official host half of the MCP Apps SDK (AppBridge, tests only), in both shapes (a sandbox proxy on another origin,
// like Claude's; the interface in an opaque srcdoc frame, like OpenCode's). Set up as profiles.test.mjs sets it up.
//
// What is proved: the picture shows from its `data:` address; with every request to our own origin blocked (T-0096's test shape) it
// still shows; with the chat app's policy blocking `data:` images too, the initials mark shows in its place, by the image's `error`
// event; an address that is not a small PNG or JPEG in base64 is never drawn. What the server puts in `people`, and that an agent is
// given none of it, is proved in workers/api/test/profile-picture.test.ts. Every wait is on a locator, never a delay (FDN-027).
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
let on; // chat preview, comments and profiles on
let off; // chat preview and comments on, profiles off
let viewOrigin;
let hostJs;
let hostPort;
let sandboxPort;
const servers = [];

// Whether this chat app's policy blocks `data:` images (the spec's default allows them; a stricter app may not).
let blockData = false;
function hostPolicy(csp = {}) {
  const r = (csp.resourceDomains || []).join(" ");
  return [
    "default-src 'none'",
    `script-src 'self' 'unsafe-inline' ${r}`,
    `style-src 'self' 'unsafe-inline' ${r}`,
    `img-src 'self' ${blockData ? "" : "data:"} ${r}`,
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
    outbound: posthog(["spectral-chat-preview", "spectral-comments", "spectral-profiles"]),
  });
  off = await startWorkers({ outbound: posthog(["spectral-chat-preview", "spectral-comments"]) });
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
  await off?.dispose();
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

/**
 * `rewrite` stands in for the server's author lookup: a person's comment cannot be written through any adapter yet (the view writes
 * through the connected app's token), so the interface is shown comments whose `author` the test chooses. The server's own answers
 * are proved in workers/api/test/profiles.test.ts; what is proved here is what the interface does with an answer of that shape.
 */
async function draw(mode, workers, artifactId, { theme, viewport, colorScheme, rewrite, people, blockViewer } = {}) {
  const { tools } = await mcp(workers, "tools/list", {});
  const appTools = tools.filter((t) => (t._meta?.ui?.visibility ?? ["model", "app"]).includes("app")).map((t) => t.name);
  const toolResult = await mcp(workers, "tools/call", { name: "show_page", arguments: { artifactId } });
  const { contents } = await mcp(workers, "resources/read", { uri: tools.find((t) => t.name === "show_page")._meta.ui.resourceUri });
  const csp = contents[0]._meta.ui.csp;
  const page = await browser.newPage({ viewport: viewport ?? { width: 1280, height: 900 }, colorScheme: colorScheme ?? "light", deviceScaleFactor: 2 });
  await page.exposeFunction("mcp", async (method, params) => {
    const result = await mcp(workers, method, params);
    if (people && method === "tools/call" && params.name === "preview_page" && result.structuredContent) result.structuredContent.people = people;
    if (rewrite && method === "tools/call" && params.name === "list_comments" && result.structuredContent?.threads) {
      for (const thread of result.structuredContent.threads) for (const comment of thread.comments) rewrite(comment);
    }
    return result;
  });
  // T-0096's shape: the chat app's own request to our origin is refused, so nothing of ours can come from the network.
  if (blockViewer) await page.route(`${viewOrigin}/**`, (route) => route.abort());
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
  });
  const view = mode === "direct" ? page.frameLocator("#proxy") : page.frameLocator("#proxy").frameLocator("#view");
  return { page, view, pageFrame: view.frameLocator("#frame"), log: () => page.evaluate(() => structuredClone(window.hostLog)) };
}


/** The interface is ready: its Comment button works once the page is drawn and comments are on. */
async function ready(shown) {
  await shown.pageFrame.locator("html[data-ready]").waitFor({ state: "attached" });
  await shown.view.locator("#comment:not([disabled])").waitFor();
}

const PAGE = `<!doctype html>${META}${LOOK}<main><p id="p">Hello</p></main><script>document.documentElement.setAttribute("data-ready", "1");</script>`;
const HOSTILE = '<img src=x onerror="window.__xss=1"> <script>window.__xss=2</script>';


const ONE_PIXEL = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
const KEY_OF_DANA = "d".repeat(32);

/** What the interface shows in each comment's header: the picture (loaded or not) or the initials mark. */
const marks = (shown) =>
  shown.view.locator(".thread .who").evaluateAll((all) =>
    all.map((who) => ({
      img: who.querySelector("img.avatar") ? { src: who.querySelector("img.avatar").src.slice(0, 22), loaded: who.querySelector("img.avatar").naturalWidth > 0 } : null,
      mark: who.querySelector("span.avatar")?.textContent ?? null,
    })),
  );

/** One comment by a person whose `author` carries the key `preview_page`'s `people` is given for. */
async function page1(workers, name = "Dana Whit") {
  const artifactId = await publish(workers, "pictured", PAGE);
  await mcp(workers, "tools/call", { name: "add_comment", arguments: { artifactId, text: "with a face", version: 1 } });
  const rewrite = (comment) => { comment.author = { kind: "person", name, key: KEY_OF_DANA }; };
  return { artifactId, rewrite };
}

for (const mode of ["proxy", "direct"]) {
  describe(`in the chat app's ${mode} shape`, () => {
    it("shows the picture from its data: address beside the person's comment", async () => {
      const { artifactId, rewrite } = await page1(on);
      const shown = await draw(mode, on, artifactId, { rewrite, people: [{ key: KEY_OF_DANA, name: "Dana Whit", picture: ONE_PIXEL }] });
      await ready(shown);
      await shown.view.locator(".thread .who img.avatar").waitFor();
      await shown.view.locator(".thread .who img.avatar").evaluate((img) => img.decode());
      expect(await marks(shown)).toEqual([{ img: { src: ONE_PIXEL.slice(0, 22), loaded: true }, mark: null }]);
      await shown.page.close();
    });

    it("shows the picture beside a comment typed in the chat view too, with its \"in <app>\" badge", async () => {
      const { artifactId } = await page1(on);
      // What save_comment's comment lists as: a person, the connection's name, and the same key `people` is given for (the workers test checks the server's side).
      const rewrite = (comment) => { comment.author = { kind: "person", name: "Dana Whit", in: "Claude", key: KEY_OF_DANA }; };
      const shown = await draw(mode, on, artifactId, { rewrite, people: [{ key: KEY_OF_DANA, name: "Dana Whit", picture: ONE_PIXEL }] });
      await ready(shown);
      await shown.view.locator(".thread .who img.avatar").waitFor();
      await shown.view.locator(".thread .who img.avatar").evaluate((img) => img.decode());
      expect(await marks(shown)).toEqual([{ img: { src: ONE_PIXEL.slice(0, 22), loaded: true }, mark: null }]);
      expect(await shown.view.locator(".thread .who .badge").allTextContents()).toEqual(["in Claude"]);
      await shown.page.close();
    });

    it("still shows it with every request to our own origin blocked", async () => {
      const { artifactId, rewrite } = await page1(on);
      const shown = await draw(mode, on, artifactId, { rewrite, blockViewer: true, people: [{ key: KEY_OF_DANA, name: "Dana Whit", picture: ONE_PIXEL }] });
      await ready(shown);
      await shown.view.locator(".thread .who img.avatar").waitFor();
      await shown.view.locator(".thread .who img.avatar").evaluate((img) => img.decode());
      expect((await marks(shown))[0]).toEqual({ img: { src: ONE_PIXEL.slice(0, 22), loaded: true }, mark: null });
      await shown.page.close();
    });

    it("falls back to the initials mark when the chat app's policy blocks data: images too", async () => {
      blockData = true;
      try {
        const { artifactId, rewrite } = await page1(on);
        const shown = await draw(mode, on, artifactId, { rewrite, blockViewer: true, people: [{ key: KEY_OF_DANA, name: "Dana Whit", picture: ONE_PIXEL }] });
        await ready(shown);
        // The image's error event swaps in the mark: wait for the mark, then there is no image left.
        await shown.view.locator(".thread .who span.avatar").waitFor();
        expect(await marks(shown)).toEqual([{ img: null, mark: "DW" }]);
        await shown.page.close();
      } finally {
        blockData = false;
      }
    });

    it("draws no picture for a person it has none for, or an address that is not a small PNG or JPEG in base64", async () => {
      const bad = ["data:text/html;base64,PHNjcmlwdD4=", "data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=", "https://evil.example/face.png", "javascript:alert(1)", `data:image/png;base64,${"A".repeat(22_100)}`, ""];
      for (const picture of [null, ...bad]) {
        const { artifactId, rewrite } = await page1(on);
        const shown = await draw(mode, on, artifactId, { rewrite, people: [{ key: KEY_OF_DANA, name: "Dana Whit", picture }] });
        await ready(shown);
        await shown.view.locator(".thread .who span.avatar").waitFor();
        expect(await marks(shown), String(picture).slice(0, 30)).toEqual([{ img: null, mark: "DW" }]);
        await shown.page.close();
      }
    });

    it("keeps the initials mark for an author the people list does not name, and with profiles off draws no mark at all", async () => {
      const { artifactId, rewrite } = await page1(on);
      const shown = await draw(mode, on, artifactId, { rewrite, people: [{ key: "e".repeat(32), name: "Someone Else", picture: ONE_PIXEL }] });
      await ready(shown);
      await shown.view.locator(".thread .who span.avatar").waitFor();
      expect(await marks(shown)).toEqual([{ img: null, mark: "DW" }]);
      await shown.page.close();
      const plain = await publish(off, "plain", PAGE);
      await mcp(off, "tools/call", { name: "add_comment", arguments: { artifactId: plain, text: "plain", version: 1 } });
      const unmarked = await draw(mode, off, plain);
      await ready(unmarked);
      await unmarked.view.locator(".thread .note").filter({ hasText: "plain" }).waitFor();
      expect(await marks(unmarked)).toEqual([{ img: null, mark: null }]);
      await unmarked.page.close();
    });
  });
}
