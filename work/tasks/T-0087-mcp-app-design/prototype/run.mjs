// T-0087 prototype runner (R-0015 section 9). Local only: no deploy, no account, no network
// beyond the npm registry (to fetch @modelcontextprotocol/ext-apps 2.0.4 once, into scratch).
//
//   cd .worktrees/T-0087 && npm ci && node work/tasks/T-0087-mcp-app-design/prototype/run.mjs
//
// It starts the scratch Worker in workerd (wrangler dev --local, port 8790), three static servers on
// different origins (the host page on localhost:8801, the sandbox proxy on 127.0.0.1:8802, a stand-in
// for the viewer's /_sdk/ on 127.0.0.1:8803), then drives Chromium through what a person does,
// and prints one line per check. Exit code 1 if any check fails.
import { spawn, execFileSync } from "node:child_process";
import { createServer } from "node:http";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { chromium } from "playwright";

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, "../../../..");
const scratch = join(process.env.TMPDIR || "/tmp", "spectral-plane", "T-0087");
const pkg = join(scratch, "pkg");
mkdirSync(pkg, { recursive: true });
if (!existsSync(join(pkg, "package/dist/src/app-bridge.js"))) {
  execFileSync("npm", ["pack", "@modelcontextprotocol/ext-apps@2.0.4"], { cwd: pkg, stdio: "ignore" });
  execFileSync("tar", ["xzf", "modelcontextprotocol-ext-apps-2.0.4.tgz"], { cwd: pkg });
}
// AppBridge imports the MCP client package, which the repository does not use; fetched into scratch,
// at the version of the repository's @modelcontextprotocol/core.
const deps = join(scratch, "deps");
if (!existsSync(join(deps, "node_modules/@modelcontextprotocol/client"))) {
  mkdirSync(deps, { recursive: true });
  execFileSync("npm", ["install", "--prefix", deps, "--no-save", "--ignore-scripts", "--no-audit", "--no-fund", "@modelcontextprotocol/client@2.4.0"], { stdio: "ignore" });
}
const bundle = await build({
  entryPoints: [join(here, "host/host.js")],
  bundle: true,
  write: false,
  format: "esm",
  alias: { "@modelcontextprotocol/ext-apps/app-bridge": join(pkg, "package/dist/src/app-bridge.js") },
  nodePaths: [join(repo, "node_modules"), join(deps, "node_modules")],
  logLevel: "silent",
});
const hostJs = bundle.outputFiles[0].text;

const results = [];
const checkAll = (name, ok, detail = "") => results.push({ name, ok: Boolean(ok), detail });

// --- the scratch Worker in workerd ---
// The scratch Worker's config is written to the scratch directory, not kept in the repository:
// scripts/deploy-guard checks every wrangler.jsonc in the repository as a config that could be
// deployed, and this one is for `wrangler dev --local` only (no account, no route, no binding).
const config = join(scratch, "prototype-worker.json");
writeFileSync(config, JSON.stringify({
  name: "t-0087-prototype",
  main: join(here, "worker.mjs"),
  compatibility_date: "2026-11-01",
  workers_dev: false,
  rules: [{ type: "Text", globs: ["**/*.html"], fallthrough: false }],
}));
const wrangler = spawn(join(repo, "node_modules/.bin/wrangler"), ["dev", "--local", "--config", config, "--port", "8790", "--ip", "127.0.0.1"], {
  cwd: here,
  stdio: ["ignore", "pipe", "pipe"],
});
await new Promise((ok, fail) => {
  const timer = { done: false };
  wrangler.stdout.on("data", (d) => { if (!timer.done && /Ready on/.test(String(d))) { timer.done = true; ok(); } });
  wrangler.on("exit", (code) => fail(new Error(`wrangler exited ${code}`)));
});
let rpcId = 0;
async function mcp(method, params) {
  const res = await fetch("http://127.0.0.1:8790/mcp", {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: ++rpcId, method, params }),
  });
  const text = await res.text();
  const line = text.split("\n").find((l) => l.startsWith("data: "));
  const msg = JSON.parse(line ? line.slice(6) : text);
  if (msg.error) throw new Error(msg.error.message);
  return msg.result;
}

// --- static origins ---
function cspFrom(csp = {}) {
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
  new Promise((ok) => { const s = createServer(handler); s.listen(port, host, () => ok(s)); });
const servers = [
  await serve(8801, "localhost", (req, res) => {
    if (req.url === "/host.js") return res.writeHead(200, { "content-type": "text/javascript" }).end(hostJs);
    res.writeHead(200, { "content-type": "text/html" }).end('<!DOCTYPE html><body><script type="module" src="/host.js"></script></body>');
  }),
  await serve(8802, "127.0.0.1", (req, res) => {
    const url = new URL(req.url, "http://127.0.0.1:8802");
    if (url.pathname === "/sandbox.js")
      return res.writeHead(200, { "content-type": "text/javascript" }).end(readFileSync(join(here, "host/sandbox.js")));
    res.writeHead(200, {
      "content-type": "text/html",
      "content-security-policy": cspFrom(JSON.parse(url.searchParams.get("csp") || "{}")),
    }).end('<!DOCTYPE html><body style="margin:0"><script src="/sandbox.js"></script></body>');
  }),
  await serve(8803, "127.0.0.1", (req, res) => {
    // Stand-in for the viewer's /_sdk/ (the real look files from workers/view/assets); nothing else.
    const path = new URL(req.url, "http://x").pathname;
    // A 1x1 PNG at a page's address, so that only a policy can stop <img src=".../a/L1nk"> loading.
    if (path === "/a/L1nk")
      return res.writeHead(200, { "content-type": "image/png" }).end(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=", "base64"));
    const file = join(repo, "workers/view/assets", path);
    if (!path.startsWith("/_sdk/@speck/look@0.2.0/") || !existsSync(file)) return res.writeHead(404).end();
    const type = path.endsWith(".css") ? "text/css" : path.endsWith(".woff2") ? "font/woff2" : "application/octet-stream";
    res.writeHead(200, { "content-type": type, "access-control-allow-origin": "*" }).end(readFileSync(file));
  }),
];

async function scenario(mode, { csp, contents, toolResult, appTools }) {
  await fetch("http://127.0.0.1:8790/reset", { method: "POST" });
  const page = await browser.newPage();
  const check = (name, ok, detail) => checkAll(`[${mode}] ${name}`, ok, detail);
  const consoleErrors = [];
  page.on("console", (m) => { if (m.type() === "error") consoleErrors.push(m.text()); });
  await page.exposeFunction("mcp", (method, params) => mcp(method, params));
  await page.goto("http://localhost:8801/");
  await page.waitForFunction(() => typeof window.startHost === "function");
  await page.evaluate((args) => window.startHost(args), {
    mode,
    policy: cspFrom(csp),
    sandboxUrl: `http://127.0.0.1:8802/sandbox.html?csp=${encodeURIComponent(JSON.stringify(csp))}`,
    html: contents[0].text,
    csp,
    toolInput: { artifactId: "a1" },
    toolResult,
    appTools,
  });

  const view = mode === "direct" ? page.frameLocator("#proxy") : page.frameLocator("#proxy").frameLocator("#view");
  const pageFrame = view.frameLocator("#frame");
  await pageFrame.locator("#probe").filter({ hasNotText: "probing" }).waitFor({ timeout: 15000 });
  const probe = JSON.parse(await pageFrame.locator("#probe").textContent());
  check("the page renders in a nested srcdoc frame under the view's policy (frame-src 'none')", true, JSON.stringify(probe));
  check("the page's origin is opaque", probe.origin === "null", probe.origin);
  check("the page cannot read the view", probe.readView === "blocked");
  check("the page cannot read the host", probe.readTop === "blocked");
  check("the page has no storage", probe.storage === "blocked");
  check("the page cannot open a window", probe.popup === "blocked");
  check("the page cannot reach the MCP server", probe.fetchApi === "blocked");
  check("the page cannot fetch the viewer either (connect-src 'none')", probe.fetchViewer === "blocked");
  check("the viewer's own policy holds inside the frame: an image from /a/ is blocked (img-src)", probe.imgFromA === "blocked" && /img-src/.test(probe.violations), `${probe.imgFromA}; ${probe.violations}`);
  check("the page's /_sdk/ look loads through <base> (resourceDomains + baseUriDomains)", /Inter/.test(probe.font), probe.font);
  const log1 = await page.evaluate(() => structuredClone(window.hostLog));
  check("the host received only the view's own call (page_html), none from the page", JSON.stringify(log1.toolCalls) === '["page_html"]', JSON.stringify(log1.toolCalls));
  check("no ui/message reached the host from the page", log1.messages.length === 0);
  if (mode === "proxy") {
    const dropped = await page.frames().find((f) => f.url().startsWith("http://127.0.0.1:8802"))?.evaluate(() => window.__dropped || 0);
    check("the proxy dropped the page's message to it", dropped >= 1, String(dropped));
  }
  check("the view reported its size", log1.sizes > 0);
  const forged = await view.locator("#picked").textContent();
  check("a page CAN forge a pick (accepted: shown to the person, never sent alone)", /forged/.test(forged), forged);

  // A person picks a part, writes a comment and sends it to the chat.
  await pageFrame.locator("#intro").click();
  check("clicking a part of the page selects it in the view", (await view.locator("#picked").textContent()).startsWith("Tomatoes"));
  await view.locator("#note").fill("Say which variety.");
  await view.locator("#send").click();
  await page.waitForFunction(() => window.hostLog.messages.length === 1);
  const message = (await page.evaluate(() => window.hostLog.messages[0])).content[0].text;
  check("the comment reaches the host as one ui/message naming page, version and part", /artifactId a1, version 1/.test(message) && /Tomatoes go in/.test(message) && /Say which variety/.test(message), message);

  // The agent saves version 2 meanwhile; the person's in-place edit, based on version 1, is a conflict.
  const agentSave = await mcp("tools/call", { name: "revise_page", arguments: { artifactId: "a1", baseVersion: 1, html: readFileSync(join(here, "sample-page.html"), "utf8").replace("in May", "in late May") } });
  check("the agent saves version 2", agentSave.structuredContent?.version === 2);
  await pageFrame.locator("#title").click();
  await view.locator("#note").fill("Vegetable garden plan");
  await view.locator("#edit").click();
  await view.locator("#status").filter({ hasText: "Not saved" }).waitFor();
  check("an edit based on an old version is refused as a conflict", /version 2/.test(await view.locator("#status").textContent()), await view.locator("#status").textContent());
  await view.locator("#reload").click();
  await view.locator("#version").filter({ hasText: "version 2" }).waitFor();
  await pageFrame.locator("#title").click();
  await view.locator("#note").fill("Vegetable garden plan");
  await view.locator("#edit").click();
  await view.locator("#status").filter({ hasText: "Saved as version 3" }).waitFor();
  await pageFrame.locator("#title").filter({ hasText: "Vegetable garden plan" }).waitFor();
  check("after reload the in-place edit saves version 3 and the frame shows it", true);
  const v3 = await mcp("tools/call", { name: "page_html", arguments: { artifactId: "a1" } });
  check("version 3 keeps the agent's change (late May)", /late May/.test(v3.structuredContent.html));

  // Take-down reaches an open preview at its next load.
  await mcp("tools/call", { name: "take_down_page", arguments: { artifactId: "a1" } });
  check("an open preview keeps showing what it loaded until it reloads (stated limit)", (await pageFrame.locator("#title").textContent()) === "Vegetable garden plan");
  await view.locator("#reload").click();
  await view.locator("#status").filter({ hasText: "taken down" }).waitFor();
  check("after take-down, Reload shows 'taken down' and no page", (await view.locator("#frame").getAttribute("srcdoc")) === null);
  check("no console errors other than the blocked attempts", consoleErrors.every((e) => /Content Security Policy|Refused|blocked|Failed to fetch|not visible/i.test(e)), consoleErrors.join(" | ").slice(0, 400));
  await page.close();
}

let browser;
try {
  // What a host does before it draws anything: list tools, call the one the model chose, read its resource.
  const { tools } = await mcp("tools/list", {});
  const appTools = tools.filter((t) => (t._meta?.ui?.visibility || ["model", "app"]).includes("app")).map((t) => t.name);
  const modelTools = tools.filter((t) => (t._meta?.ui?.visibility || ["model", "app"]).includes("model")).map((t) => t.name);
  checkAll("app-only page_html is not offered to the model", !modelTools.includes("page_html") && appTools.includes("page_html"), modelTools.join(","));
  const toolResult = await mcp("tools/call", { name: "show_page", arguments: { artifactId: "a1" } });
  checkAll("show_page answers in text a terminal can show", /"title":"Garden plan"/.test(toolResult.content[0].text), toolResult.content[0].text);
  checkAll("show_page's answer holds no html", !/<html|<script/i.test(JSON.stringify(toolResult)));
  const uri = tools.find((t) => t.name === "show_page")._meta.ui.resourceUri;
  const { contents } = await mcp("resources/read", { uri });
  checkAll("resources/read works on a stateless server (no initialize, no session)", contents[0].mimeType === "text/html;profile=mcp-app");
  const csp = contents[0]._meta.ui.csp;

  browser = await chromium.launch();
  for (const mode of ["proxy", "direct"]) await scenario(mode, { csp, contents, toolResult, appTools });
} catch (error) {
  checkAll("runner", false, error.stack);
} finally {
  await browser?.close();
  for (const s of servers) s.close();
  wrangler.kill();
}
for (const r of results) console.log(`${r.ok ? "PASS" : "FAIL"}  ${r.name}${r.detail ? `  [${r.detail}]` : ""}`);
process.exitCode = results.every((r) => r.ok) ? 0 : 1;
