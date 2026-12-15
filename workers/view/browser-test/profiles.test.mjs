// Who wrote a comment, in the chat view (T-0100, R-0017 task 1): the real API Worker and the real viewer, a chat app made of the
// official host half of the MCP Apps SDK (AppBridge, tests only), in both shapes (a sandbox proxy on another origin, like Claude's;
// the interface in an opaque srcdoc frame, like OpenCode's). Set up as comments.test.mjs sets it up.
//
// What is proved here: a person's comment shows an initials mark and their name, or "You" with their name unset; an agent's shows the
// bot icon and "Claude, for Dan" (or the agent's own name alone); a hostile name is text, never markup; and with profiles off the
// header is as it was, from the same server. Every wait is on a locator, never a delay (FDN-027).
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
async function draw(mode, workers, artifactId, { theme, viewport, colorScheme, rewrite } = {}) {
  const { tools } = await mcp(workers, "tools/list", {});
  const appTools = tools.filter((t) => (t._meta?.ui?.visibility ?? ["model", "app"]).includes("app")).map((t) => t.name);
  const toolResult = await mcp(workers, "tools/call", { name: "show_page", arguments: { artifactId } });
  const { contents } = await mcp(workers, "resources/read", { uri: tools.find((t) => t.name === "show_page")._meta.ui.resourceUri });
  const csp = contents[0]._meta.ui.csp;
  const page = await browser.newPage({ viewport: viewport ?? { width: 1280, height: 900 }, colorScheme: colorScheme ?? "light", deviceScaleFactor: 2 });
  await page.exposeFunction("mcp", async (method, params) => {
    const result = await mcp(workers, method, params);
    if (rewrite && method === "tools/call" && params.name === "list_comments" && result.structuredContent?.threads) {
      for (const thread of result.structuredContent.threads) for (const comment of thread.comments) rewrite(comment);
    }
    return result;
  });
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

const heads = (shown) => shown.view.locator(".thread .who").evaluateAll((all) =>
  all.map((who) => ({
    text: who.textContent,
    bot: who.querySelectorAll("svg.icon").length,
    mark: who.querySelector(".avatar")?.textContent ?? null,
    markClass: who.querySelector(".avatar")?.className ?? null,
    children: [...who.children].map((c) => c.tagName),
  })),
);

for (const mode of ["proxy", "direct"]) {
  describe(`in the chat app's ${mode} shape`, () => {
    it("shows a person's name with initials, or You; an agent's name with the bot icon and who it is for; and a hostile name as text", async () => {
      const artifactId = await publish(on, "who", PAGE);
      const notes = ["by a named person", "by an unnamed person", "by a connected app", "by an agent alone", "by a hostile person", "by a hostile agent"];
      for (const text of notes) await mcp(on, "tools/call", { name: "add_comment", arguments: { artifactId, text, version: 1 } });
      const authors = {
        "by a named person": { kind: "person", name: "Dana Whit" },
        "by an unnamed person": { kind: "person", name: null },
        "by a connected app": { kind: "agent", name: "Claude", for: "Dana Whit" },
        "by an agent alone": { kind: "agent", name: "laptop", for: null },
        "by a hostile person": { kind: "person", name: HOSTILE },
        "by a hostile agent": { kind: "agent", name: "Claude", for: HOSTILE },
      };
      const shown = await draw(mode, on, artifactId, { rewrite: (comment) => { comment.author = authors[comment.body]; } });
      await ready(shown);
      await shown.view.locator(".thread .note").filter({ hasText: "by a hostile agent" }).waitFor();
      const got = await heads(shown);
      expect(got).toHaveLength(6);
      // A person: the initials mark (first letter of the first and last word), then the name, then the kind's badge.
      expect(got[0]).toMatchObject({ text: expect.stringMatching(/^DWDana WhitKey$|^DWDana WhitConnected app$/), mark: "DW", bot: 0, children: ["SPAN", "SPAN", "SPAN"] });
      expect(got[0].markClass).toMatch(/^avatar c[0-5]$/);
      expect(got[1]).toMatchObject({ mark: "Y", bot: 0 });
      expect(got[1].text).toMatch(/^YYou/);
      // An agent: the bot icon, then "Claude, for Dana Whit", or just the agent's name.
      expect(got[2]).toMatchObject({ mark: null, bot: 1 });
      expect(got[2].text).toMatch(/^Claude, for Dana Whit/);
      expect(got[3]).toMatchObject({ mark: null, bot: 1 });
      expect(got[3].text).toMatch(/^laptop(Key|Connected app)$/);
      // Hostile names are text: no element made from them, nothing ran, and the whole name is on the page.
      expect(got[4].text).toContain(HOSTILE);
      expect(got[5].text).toContain(`Claude, for ${HOSTILE}`);
      expect(got[4].children).toEqual(["SPAN", "SPAN", "SPAN"]);
      expect(await shown.view.locator(".thread .who img, .thread .who script").count()).toBe(0);
      expect(await shown.view.locator("body").evaluate(() => window.__xss)).toBeUndefined();
      await shown.page.close();
    });

    it("with the server's own answer: an agent's comment says its name with the bot icon (a key acts for no one the interface can name)", async () => {
      const artifactId = await publish(on, "real", PAGE);
      await mcp(on, "tools/call", { name: "add_comment", arguments: { artifactId, text: "from the e2e key", version: 1 } });
      const shown = await draw(mode, on, artifactId);
      await ready(shown);
      await shown.view.locator(".thread .note").filter({ hasText: "from the e2e key" }).waitFor();
      const [head] = await heads(shown);
      expect(head).toMatchObject({ bot: 1, mark: null });
      expect(head.text).toMatch(/^e2e/);
      await shown.page.close();
    });

    it("with profiles off, the header is as it was: the credential's name and kind, no mark and no icon", async () => {
      const artifactId = await publish(off, "as before", PAGE);
      await mcp(off, "tools/call", { name: "add_comment", arguments: { artifactId, text: "plain", version: 1 } });
      const shown = await draw(mode, off, artifactId);
      await ready(shown);
      await shown.view.locator(".thread .note").filter({ hasText: "plain" }).waitFor();
      const [head] = await heads(shown);
      expect(head).toMatchObject({ bot: 0, mark: null, children: ["SPAN", "SPAN"] });
      expect(head.text).toMatch(/^e2e(Key|Connected app)$/);
      await shown.page.close();
    });
  });
}
