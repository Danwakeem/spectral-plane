// T-0114 prototype run: node run.mjs (from this folder). Chromium from Playwright; *.localhost mapped to 127.0.0.1.
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import { APP, EVIL, log, start } from "./server.mjs";

const server = await start();
const browser = await chromium.launch({ args: ["--host-resolver-rules=MAP *.localhost 127.0.0.1"] });
console.log("Chromium", browser.version());
const context = await browser.newContext();
const setup = await context.newPage();
await setup.goto(APP + "/set-cookie");

const out = [];
async function scenario(name, path, waitMs = 1500) {
  const start = log.length;
  const page = await context.newPage();
  const consoleLines = [];
  page.on("console", (m) => consoleLines.push(m.text()));
  page.on("popup", () => consoleLines.push("POPUP OPENED"));
  let topUrlAfter;
  try {
    await page.goto(APP + path);
    // Wait for the frame's report (an event), or give up: a blocked script never reports.
    await page.waitForFunction(() => window.results && window.results.probes.length > 0, null, { timeout: waitMs }).catch(() => {});
    await page.waitForLoadState("networkidle").catch(() => {});
    topUrlAfter = page.url();
  } catch (e) {
    topUrlAfter = "error " + e.message;
  }
  const results = await page.evaluate(() => window.results).catch(() => null);
  const requests = log.slice(start).map((l) => `${l.method} ${l.host}${l.path} dest=${l.dest} site=${l.site} mode=${l.mode} origin=${l.origin || "-"} cookie=${l.cookie ? "yes" : "no"}`);
  out.push({ name, topUrlAfter, results, requests, console: consoleLines.filter((l) => /Content Security Policy|Blocked|sandbox|Unsafe/i.test(l)).slice(0, 12) });
  await page.close();
}

await scenario("(a) srcdoc under the shell's policy", "/shell-srcdoc");
await scenario("(a) srcdoc with the shell's policy removed", "/shell-srcdoc-open");
await scenario("(a2) frame route, shell + frame-src path", "/shell-frame");
await scenario("(a2) frame route, shell without frame-src", "/shell-frame-noframesrc");
await scenario("(a2) the page navigates its frame elsewhere", "/shell-frame?nav=" + encodeURIComponent(EVIL + "/phish"), 2500);
await scenario("(a2) the page navigates its frame to another frame address", "/shell-frame?nav=" + encodeURIComponent(APP + "/_frame/other"), 2500);

await scenario("(a2) the page has a meta refresh to elsewhere", "/shell-frame?variant=refresh", 2500);
// A person clicks a link in the page (a trusted click), one in the frame and one with target=_top.
{
  const start = log.length;
  const page = await context.newPage();
  const lines = [];
  page.on("console", (m) => lines.push(m.text()));
  await page.goto(APP + "/shell-frame?variant=link");
  const frame = page.frameLocator("iframe");
  await frame.locator("#top").click().catch((e) => lines.push("click failed " + e.message.slice(0, 80)));
  await page.waitForLoadState("networkidle").catch(() => {});
  const topAfterTopLink = page.url();
  await frame.locator("#out").click().catch((e) => lines.push("click failed " + e.message.slice(0, 80)));
  await page.waitForLoadState("networkidle").catch(() => {});
  const results = await page.evaluate(() => window.results);
  out.push({ name: "(a2) a person clicks links in the page", topAfterTopLink, frames: page.frames().map((f) => f.url()), baseURI: results.probes[0] && results.probes[0].probe.baseURI, violations: results.violations, console: lines.filter((l) => /navigat|Content Security|sandbox|base/i.test(l)).slice(0, 6), requests: log.slice(start).map((l) => `${l.method} ${l.host}${l.path} dest=${l.dest} site=${l.site} cookie=${l.cookie ? "yes" : "no"}`) });
  await page.close();
}
// The frame address opened as a page of its own (a link, a typed address).
{
  const start = log.length;
  const page = await context.newPage();
  const res = await page.goto(APP + "/_frame/page");
  out.push({ name: "(a2) frame address opened top-level", status: res.status(), body: (await page.content()).slice(0, 80), requests: log.slice(start).map((l) => `${l.method} ${l.host}${l.path} dest=${l.dest} site=${l.site} cookie=${l.cookie ? "yes" : "no"}`) });
  await page.close();
}
// The frame address framed by another site.
{
  const start = log.length;
  const page = await context.newPage();
  const lines = [];
  page.on("console", (m) => lines.push(m.text()));
  await page.goto(EVIL + "/framer");
  await page.waitForLoadState("networkidle").catch(() => {});
  const frames = page.frames().slice(1).map((f) => f.url());
  out.push({ name: "(a2) frame address framed by another site", frames, console: lines.filter((l) => /ancestors|Refused|blocked/i.test(l)), requests: log.slice(start).map((l) => `${l.method} ${l.host}${l.path} dest=${l.dest} site=${l.site} cookie=${l.cookie ? "yes" : "no"}`) });
  await page.close();
}

console.log(JSON.stringify(out, null, 2));
await browser.close();
server.close();
