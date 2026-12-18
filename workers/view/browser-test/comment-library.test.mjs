// The comment library (R-0019 §7.1, T-0115) as the real API Worker serves it, built by Wrangler as production is built (this stack
// runs `wrangler dev`, which uses the config's bundler settings), and run in Chromium: the served interface holds the library as plain
// source (no placeholder, no bundler helper), and the frame script made from it follows no link out of the page (R-0019 §6.6) while
// a #fragment link still scrolls.
import { chromium } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { KEY, startStack } from "./stack.mjs";

const URI = "ui://speck/page-preview-1";
let stack;
let browser;
let text;

async function mcp(method, params) {
  const response = await fetch(`${stack.api}/mcp`, {
    method: "POST",
    headers: { Authorization: `Bearer ${KEY}`, "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  const body = await response.text();
  return JSON.parse(body.startsWith("{") ? body : /^data: (.*)$/m.exec(body)[1]).result;
}

beforeAll(async () => {
  stack = await startStack();
  text = (await mcp("resources/read", { uri: URI })).contents[0].text;
  browser = await chromium.launch();
}, 120_000);

afterAll(async () => {
  await browser?.close();
  await stack?.stop();
});

describe("the comment library in the interface of a Worker built as production is", () => {
  it("is plain source: no placeholder and no __name helper anywhere in the resource", () => {
    for (const placeholder of ["__PAGE_COMMENTS_LIB__", "__VIEW_BASE__", "__LOOK_STYLES__"]) expect(text).not.toContain(placeholder);
    expect(text).not.toContain("__name");
    expect(text).toMatch(/^const LIB = \(function pageCommentsLib\(\) \{/m);
  });

  it("builds a frame script with no helper in it, and that script follows no link out of the page but scrolls to a #fragment", async () => {
    const source = /^const LIB = (\(function pageCommentsLib[^]*?\)\(\));\nconst \{/m.exec(text)[1];
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.setContent('<!doctype html><body><iframe id="f" sandbox="allow-scripts" style="width:600px;height:300px"></iframe></body>');
    const base = `${stack.view}/`;
    const html = `<!doctype html><html><body><a id="out" href="${base}elsewhere">out</a> <a id="rel" href="elsewhere">relative</a> <a id="down" href="#bottom">down</a>
<div style="height:3000px"></div><h2 id="bottom">The bottom</h2><p id="marker">still here</p></body></html>`;
    const shown = await page.evaluate(
      ({ source, html, base }) => {
        const lib = new Function("return " + source)();
        const doc = new DOMParser().parseFromString(html, "text/html");
        const framed = lib.compose(html, "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'", doc, base, {});
        const hasHelper = lib.frameScriptText().includes("__name");
        document.getElementById("f").srcdoc = framed;
        return { hasHelper, scripted: framed.includes(lib.frameScriptText()) };
      },
      { source, html, base },
    );
    expect(shown).toEqual({ hasHelper: false, scripted: true });
    const frame = await (await page.waitForSelector("#f")).contentFrame();
    await frame.waitForSelector("#marker");
    await frame.click("#out");
    await frame.click("#rel");
    expect(frame.url()).toBe("about:srcdoc");
    await expect(frame.locator("#marker").textContent()).resolves.toBe("still here");
    expect(await frame.evaluate(() => window.scrollY)).toBe(0);
    await frame.click("#down");
    expect(await frame.evaluate(() => window.scrollY)).toBeGreaterThan(1000);
    expect(frame.url()).toBe("about:srcdoc");
    await context.close();
  });
});
