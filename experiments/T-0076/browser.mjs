// T-0076 experiment. Usage: node experiments/T-0076/browser.mjs [SCREENSHOT_DIR]
// Serves sample.html as the viewer would (the policy from workers/view/src/header-constants.ts) and
// look.css as an /_sdk/ file would be served (the headers from workers/view/assets/_headers), on
// 127.0.0.1, and opens it in Chrome: light and dark, phone and desktop width. Local and free.
// Needs 'npm ci' in the checkout (playwright) and a Chrome or Chromium; CHROME names one, if not Playwright's own.
import { existsSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { chromium } from "playwright";

const here = new URL("./", import.meta.url);
const read = (path) => readFileSync(new URL(path, here), "utf8");
const LOOK = "/_sdk/@speck/look@0.1.0/look.css";
const css = read("look.css");
const link = `<link rel="stylesheet" href="${LOOK}">`;
const sample = read("sample.html").replace('<link rel="stylesheet" href="look.css">', link);
// A page with a style of its own, written before the link: its rule must still win.
const own = sample.replace(link, `<style>h1 { color: rgb(200, 0, 0); }</style>${link}`);
// The same stylesheet from a path outside /_sdk/: the policy must block it.
const outside = sample.replace(link, link.replace(LOOK, "/elsewhere/look.css"));
const pages = { "/a/sample": sample, "/a/own": own, "/a/outside": outside };

const constants = read("../../workers/view/src/header-constants.ts");
const list = /export const CSP = \[([\s\S]*?)\]/.exec(constants)[1];
const policy = (origin) =>
  [...list.matchAll(/"([^"]+)"/g)].map((m) => m[1]).join("; ").replaceAll("{sdk}", `${origin}/_sdk/`).replaceAll("{state}", `${origin}/s/`);
const sdkHeaders = Object.fromEntries(
  read("../../workers/view/assets/_headers").split("\n").filter((line) => line.startsWith("  ")).map((line) => line.trim().split(/:\s*(.*)/s).slice(0, 2)),
);

const server = createServer((request, response) => {
  const origin = `http://${request.headers.host}`;
  if (request.url === LOOK || request.url === "/elsewhere/look.css") {
    return response.writeHead(200, { "Content-Type": "text/css; charset=utf-8", ...sdkHeaders }).end(css);
  }
  const page = pages[request.url];
  if (!page) return response.writeHead(404).end();
  response.writeHead(200, {
    "Content-Type": "text/html; charset=utf-8",
    "Content-Security-Policy": policy(origin),
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "no-store, no-transform",
  }).end(page);
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const origin = `http://127.0.0.1:${server.address().port}`;

const chrome = process.env.CHROME ?? ["/usr/bin/google-chrome", "/usr/bin/chromium"].find((path) => existsSync(path));
const browser = await chromium.launch(chrome ? { executablePath: chrome } : {});
let failed = 0;
const check = (label, ok, detail = "") => {
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${label}${detail ? `: ${detail}` : ""}`);
};
const measure = () => {
  const style = (selector) => getComputedStyle(document.querySelector(selector));
  return {
    font: style("body").fontFamily,
    background: style("body").backgroundColor,
    h1: style("h1").color,
    h1Size: parseFloat(style("h1").fontSize),
    button: document.querySelector("button").getBoundingClientRect().height,
    transition: style("button").transitionDuration,
    overflow: document.documentElement.scrollWidth - window.innerWidth,
    sheets: document.styleSheets.length,
  };
};

const seen = {};
for (const colorScheme of ["light", "dark"]) {
  for (const [name, width] of [["phone", 360], ["desktop", 1280]]) {
    const context = await browser.newContext({ colorScheme, viewport: { width, height: 800 } });
    const page = await context.newPage();
    const blocked = [];
    page.on("console", (message) => /Content Security Policy/i.test(message.text()) && blocked.push(message.text()));
    const response = await page.goto(`${origin}/a/sample`, { waitUntil: "load" });
    const m = await page.evaluate(measure);
    seen[`${colorScheme} ${name}`] = m;
    const label = `${colorScheme} ${name} (${width}px)`;
    check(`${label}: page served with the viewer's policy`, response.headers()["content-security-policy"].startsWith("sandbox allow-scripts; default-src 'none'"));
    check(`${label}: nothing blocked by the policy`, blocked.length === 0, blocked.join(" | "));
    check(`${label}: the look is applied`, m.font.startsWith("ui-sans-serif") && m.h1Size > 24, `font ${m.font.slice(0, 24)}, h1 ${m.h1Size}px`);
    check(`${label}: no sideways scroll`, m.overflow <= 0, `${m.overflow}px`);
    check(`${label}: buttons at least 44px tall`, m.button >= 44, `${m.button}px`);
    await page.keyboard.press("Tab");
    const ring = await page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle + " " + getComputedStyle(document.activeElement).outlineWidth);
    check(`${label}: keyboard focus shows a ring`, ring === "solid 2px", ring);
    if (process.argv[2]) await page.screenshot({ path: `${process.argv[2]}/${colorScheme}-${name}.png`, fullPage: true });
    await context.close();
  }
}
check("light and dark differ", seen["light phone"].background !== seen["dark phone"].background, `${seen["light phone"].background} / ${seen["dark phone"].background}`);

const context = await browser.newContext({ reducedMotion: "reduce" });
const page = await context.newPage();
await page.goto(`${origin}/a/sample`);
check("reduced motion: no transition", (await page.evaluate(measure)).transition === "0s");
await page.goto(`${origin}/a/own`);
const mine = await page.evaluate(measure);
check("a page's own rule wins, even written before the link", mine.h1 === "rgb(200, 0, 0)", mine.h1);
const blocked = [];
page.on("console", (message) => /Content Security Policy/i.test(message.text()) && blocked.push(message.text()));
await page.goto(`${origin}/a/outside`);
const out = await page.evaluate(measure);
check("the same stylesheet outside /_sdk/ is blocked", blocked.length === 1 && !out.font.startsWith("ui-sans-serif"), `${blocked.length} blocked, font ${out.font}`);

await browser.close();
server.close();
process.exit(failed ? 1 : 0);
