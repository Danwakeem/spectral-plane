// The default look (T-0078, R-0013 check A) in Chromium against both real Workers under 'npm run dev':
// three pages, each published through /mcp with nothing but the one link line, under the viewer's real
// headers. Screenshots go to $LOOK_SHOTS, if set, for the founder to see.
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { LOOK_LINK, LOOK_PATH } from "../../../packages/core/src/look.ts";
import { KEY, startStack } from "./stack.mjs";

const SHOTS = process.env.LOOK_SHOTS;
const HEAD = (title) => `<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title>
<meta name="description" content="${title}"><meta property="og:title" content="${title}"><meta property="og:description" content="${title}">`;

// What an agent writes for a person who named no style: plain semantic HTML, no class, no style, one link line.
const FIXTURES = {
  article: `<!doctype html><html lang="en"><head>${HEAD("Why we stopped using the second monitor")}${LOOK_LINK}</head><body>
<header><h1>Why we stopped using the second monitor</h1><p>Six months of working on one screen, and what we noticed about focus.</p></header>
<main>
<p>We started in March with a simple <em>rule</em>: one screen, one task. The first week was uncomfortable. By the third, the <a href="#notes">notes below</a> had stopped growing.</p>
<h2>What changed</h2>
<ul><li>Fewer open tabs, by a third.</li><li>Meetings felt shorter.</li><li>Reviews got slower, then better.</li></ul>
<blockquote>The monitor was never the problem. The window we kept dragging onto it was.</blockquote>
<h2 id="notes">Notes</h2>
<p>Run <code>wmctrl -l</code> to count your windows. A very long address like https://example.com/a/really/long/path/that/keeps/going/and/going/and/going/without/a/break still has to fit.</p>
<pre><code>windows_open = 41
tabs_open    = 212</code></pre>
<details><summary>How we measured</summary><p>A weekly count, taken on Friday afternoon, by hand.</p></details>
<hr><p><small>Written for the team, 14 December.</small></p>
</main></body></html>`,
  comparison: `<!doctype html><html lang="en"><head>${HEAD("Three laptops compared")}${LOOK_LINK}</head><body data-look="wide">
<header><h1>Three laptops compared</h1><p>Weight, battery, price and who each one suits.</p></header>
<main>
<div data-look="grid">
<article><h2>Aster 14</h2><p>Light and quiet. Best for travel.</p><p><strong>$1,090</strong></p></article>
<article><h2>Borealis 15</h2><p>The big screen and the loud fan.</p><p><strong>$1,490</strong></p></article>
<article><h2>Cirrus 13</h2><p>The cheap one. Fine for documents.</p><p><strong>$690</strong></p></article>
</div>
<table><caption>Specifications</caption>
<thead><tr><th>Model</th><th>Weight</th><th>Battery</th><th>Screen</th><th>Memory</th><th>Storage</th><th>Price</th></tr></thead>
<tbody>
<tr><td>Aster 14</td><td>1.2 kg</td><td>18 h</td><td>14 in, 2.8K</td><td>16 GB</td><td>512 GB</td><td>$1,090</td></tr>
<tr><td>Borealis 15</td><td>1.9 kg</td><td>11 h</td><td>15.6 in, 4K</td><td>32 GB</td><td>1 TB</td><td>$1,490</td></tr>
<tr><td>Cirrus 13</td><td>1.1 kg</td><td>9 h</td><td>13.3 in, FHD</td><td>8 GB</td><td>256 GB</td><td>$690</td></tr>
</tbody></table>
<h2>Recommendation</h2>
<p>Take the <strong>Aster 14</strong>. It costs $400 more than the Cirrus and you will notice the battery every day.</p>
</main></body></html>`,
  form: `<!doctype html><html lang="en"><head>${HEAD("Potluck sign-up")}${LOOK_LINK}</head><body>
<header><h1>Potluck sign-up</h1><p>Saturday at the park. Tell us what you are bringing.</p></header>
<main>
<form onsubmit="return false">
<p><label for="who">Your name</label><input id="who" name="who" autocomplete="name" placeholder="Ana Lopez"></p>
<p><label for="kind">Kind of dish</label><select id="kind"><option>Main</option><option>Side</option><option>Dessert</option></select></p>
<p><label for="note">Anything we should know</label><textarea id="note" rows="3"></textarea></p>
<fieldset><legend>Diet</legend>
<label><input type="checkbox" name="veg"> Vegetarian</label>
<label><input type="checkbox" name="gf"> Gluten free</label>
<label><input type="radio" name="size" checked> Serves 4</label>
<label><input type="radio" name="size"> Serves 8</label></fieldset>
<p><button type="submit">Count me in</button> <button type="button" data-look="quiet">Maybe</button> <button type="button" data-look="secondary">Later</button> <button type="button" data-look="destructive">Remove me</button></p>
</form></main></body></html>`,
};

/** Publishes as an agent would, over /mcp. */
async function publishOverMcp(api, html) {
  const response = await fetch(`${api}/mcp`, {
    method: "POST",
    headers: { Authorization: `Bearer ${KEY}`, "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "publish_artifact", arguments: { title: "look test", html } } }),
  });
  const text = await response.text();
  const message = JSON.parse(text.startsWith("{") ? text : /^data: (.*)$/m.exec(text)[1]);
  if (message.result?.isError !== false) throw new Error(`publish: ${text}`);
  return message.result.structuredContent.viewUrl;
}

let stack;
let browser;
const links = {};

beforeAll(async () => {
  stack = await startStack();
  for (const [name, html] of Object.entries(FIXTURES)) links[name] = await publishOverMcp(stack.api, html);
  links.own = await publishOverMcp(
    stack.api,
    FIXTURES.article.replace(LOOK_LINK, `<style>h1 { color: rgb(200, 0, 0); } body { font-family: Georgia, serif; } :root { --background: rgb(250, 240, 200); }</style>${LOOK_LINK}`),
  );
  if (SHOTS) await mkdir(SHOTS, { recursive: true });
  browser = await chromium.launch();
}, 120_000);
afterAll(async () => {
  await browser?.close();
  await stack?.stop();
});

const SIZES = { phone: 360, desktop: 1280 };
// Chromium does not know 'webrtc' (T-0018, N4) and says so on every page.
const expected = (message) => message.includes("Unrecognized Content-Security-Policy directive 'webrtc'");

/** Opens a page and gathers what the look did to it. */
async function visit(link, { scheme = "light", width = 1280, reducedMotion = "no-preference", prepare } = {}) {
  const context = await browser.newContext({ colorScheme: scheme, viewport: { width, height: 800 }, reducedMotion });
  try {
    const page = await context.newPage();
    const problems = [];
    const sdk = [];
    page.on("console", (message) => message.type() === "error" && !expected(message.text()) && problems.push(message.text()));
    page.on("pageerror", (error) => problems.push(String(error)));
    page.on("requestfailed", (request) => problems.push(`failed: ${request.url()}`));
    page.on("response", (response) => response.url().includes("/_sdk/") && sdk.push([response.status(), new URL(response.url()).pathname, response.headers()["content-type"]]));
    await page.addInitScript(() => {
      window.violations = [];
      document.addEventListener("securitypolicyviolation", (e) => window.violations.push(`${e.violatedDirective} ${e.blockedURI}`));
    });
    const response = await page.goto(link, { waitUntil: "load" });
    if (prepare) await prepare(page);
    // The fonts the page uses have been fetched once this settles.
    await page.evaluate(() => document.fonts.ready);
    const measured = await page.evaluate(() => {
      const style = (selector) => {
        const node = document.querySelector(selector);
        return node ? getComputedStyle(node) : null;
      };
      return {
        background: style("body").backgroundColor,
        color: style("body").color,
        bodyFont: style("body").fontFamily,
        h1Font: style("h1").fontFamily,
        h1Color: style("h1").color,
        h1Size: parseFloat(style("h1").fontSize),
        overflow: document.documentElement.scrollWidth - window.innerWidth,
        inter: document.fonts.check("16px Inter"),
        iosevka: document.fonts.check("700 32px Iosevka"),
        loaded: [...document.fonts].filter((f) => f.status === "loaded").map((f) => `${f.family} ${f.weight} ${f.style}`),
        sheets: document.styleSheets.length,
        violations: window.violations,
      };
    });
    return { page, response, measured, problems, sdk };
  } finally {
    // The caller may still want the page (a screenshot): closed by `done`.
    visit.last = context;
  }
}
const shoot = async (name, page) => SHOTS && (await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true }));

describe.each(Object.keys(FIXTURES))("the %s page, with only the link line", (fixture) => {
  describe.each(["light", "dark"])("in %s", (scheme) => {
    it.each(Object.entries(SIZES))("looks right at %s width", async (size, width) => {
      const { page, response, measured: m, problems, sdk } = await visit(links[fixture], { scheme, width });
      try {
        // Under the viewer's real headers.
        expect(response.headers()["content-security-policy"]).toMatch(/^sandbox allow-scripts; default-src 'none';/);
        expect(m.violations).toEqual([]);
        expect(problems).toEqual([]);
        // The stylesheet and the fonts it names came from /_sdk/, all served, with their media types.
        expect(sdk.filter(([status]) => status !== 200)).toEqual([]);
        const loaded = Object.fromEntries(sdk.map(([, path, type]) => [path.split("/").pop(), type]));
        expect(loaded["look.css"]).toBe("text/css; charset=utf-8");
        expect(loaded["inter-latin.woff2"]).toBe("font/woff2");
        expect(loaded["iosevka-bold-latin.woff2"]).toBe("font/woff2");
        // The look is applied: Inter for text, Iosevka for headings, a size that is not the browser's.
        expect(m.bodyFont).toMatch(/^Inter,/);
        expect(m.h1Font).toMatch(/^Iosevka,/);
        expect(m.inter).toBe(true);
        expect(m.iosevka).toBe(true);
        expect(m.loaded).toEqual(expect.arrayContaining(["Inter 400 700 normal", "Iosevka 700 normal"]));
        expect(m.h1Size).toBeGreaterThanOrEqual(width === 360 ? 32 : 40);
        // shadcn neutral: shadcn tokens, as the browser reports them: oklch(1 0 0) is white, oklch(0.145 0 0) near-black.
        expect(m.background).toBe(scheme === "light" ? "oklch(1 0 0)" : "oklch(0.145 0 0)");
        expect(m.overflow).toBeLessThanOrEqual(0);
        await shoot(`${fixture}-${scheme}-${size}`, page);
      } finally {
        await visit.last.close();
      }
    });
  });
});

describe("what a person or an agent can rely on", () => {
  it("lets a page's own rules win, written before the link, whatever their weight", async () => {
    const { measured: m } = await visit(links.own);
    await visit.last.close();
    expect(m.h1Color).toBe("rgb(200, 0, 0)");
    expect(m.bodyFont).toMatch(/^Georgia/);
    // A token set again in the page's own :root rule changes the look under it.
    expect(m.background).toBe("rgb(250, 240, 200)");
  });

  it("gives light and dark different pages, and lets <html class> pin one", async () => {
    const { measured: light } = await visit(links.article, { scheme: "light" });
    await visit.last.close();
    const { measured: dark } = await visit(links.article, { scheme: "dark" });
    await visit.last.close();
    expect(light.background).not.toBe(dark.background);
    const pin = (value) => (page) => page.evaluate((v) => document.documentElement.classList.add(v), value);
    const { measured: pinnedDark } = await visit(links.article, { scheme: "light", prepare: pin("dark") });
    await visit.last.close();
    const { measured: pinnedLight } = await visit(links.article, { scheme: "dark", prepare: pin("light") });
    await visit.last.close();
    expect(pinnedDark.background).toBe(dark.background);
    expect(pinnedLight.background).toBe(light.background);
  });

  it("makes controls at least 44 pixels tall, with a visible focus ring and the checked tokens", async () => {
    const { page, measured } = await visit(links.form, { width: 360 });
    try {
      const heights = await page.evaluate(() =>
        [...document.querySelectorAll("button, input:not([type=checkbox]):not([type=radio]), select, textarea, label:has(> input[type=checkbox]), label:has(> input[type=radio])")].map((n) => [n.tagName + (n.type ? `[${n.type}]` : ""), n.getBoundingClientRect().height]),
      );
      expect(heights.length).toBeGreaterThanOrEqual(8);
      expect(heights.filter(([, h]) => h < 44)).toEqual([]);
      expect(measured.overflow).toBeLessThanOrEqual(0);
      await page.keyboard.press("Tab");
      const ring = await page.evaluate(() => {
        const s = getComputedStyle(document.activeElement);
        return [s.outlineStyle, s.outlineWidth, s.outlineColor];
      });
      expect(ring).toEqual(["solid", "2px", "oklch(0.145 0 0)"]);
    } finally {
      await visit.last.close();
    }
  });

  it("turns transitions off under reduced motion", async () => {
    const { page } = await visit(links.form, { reducedMotion: "reduce" });
    try {
      expect(await page.evaluate(() => getComputedStyle(document.querySelector("button")).transitionDuration)).toBe("0s");
    } finally {
      await visit.last.close();
    }
    const { page: normal } = await visit(links.form);
    try {
      expect(await normal.evaluate(() => getComputedStyle(document.querySelector("button")).transitionDuration)).not.toBe("0s");
    } finally {
      await visit.last.close();
    }
  });

  it("scrolls a wide table inside itself on a phone, not the page", async () => {
    const { page, measured } = await visit(links.comparison, { width: 360 });
    try {
      expect(measured.overflow).toBeLessThanOrEqual(0);
      const [scrolls, box] = await page.evaluate(() => {
        const t = document.querySelector("table");
        return [t.scrollWidth > t.clientWidth, t.getBoundingClientRect().right];
      });
      expect(scrolls).toBe(true);
      expect(box).toBeLessThanOrEqual(360);
    } finally {
      await visit.last.close();
    }
  });

  it("is served from the address the words give", async () => {
    const response = await fetch(new URL(LOOK_PATH, stack.view));
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("text/css; charset=utf-8");
  });
});
