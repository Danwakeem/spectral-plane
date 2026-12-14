// The chart blocks of @speck/look@0.2.0 (T-0083, R-0014 section 7) in Chromium against both real Workers under
// 'npm run dev'. One fixture page, every block written exactly as the words an agent receives give it, published
// through /mcp and opened under the viewer's real headers, light and dark, at 360 and 1,280 pixels. The same page
// with the 0.1.0 line and with no stylesheet must still show every label and number. Screenshots go to
// $CHARTS_SHOTS, if set, for the founder to see.
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { LOOK_LINK, LOOK_WORDS } from "../../../packages/core/src/look.ts";
import { KEY, startStack } from "./stack.mjs";

const SHOTS = process.env.CHARTS_SHOTS;
const HEAD = (title) => `<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title>
<meta name="description" content="${title}"><meta property="og:title" content="${title}"><meta property="og:description" content="${title}">`;

// The shapes the words give, with their placeholders; each is checked against the words below, so the page
// is written the way an agent reading the words would write it (the review of T-0082, correction 1).
const SHAPES = {
  stat: (label, number) => `<div><dt>${label}</dt><dd>${number}</dd></div>`,
  bar: (value, label, number) => `<li style="--value: ${value}"><span>${label}</span> <b>${number}</b></li>`,
  part: (value, label) => `<li style="--value: ${value}"><span>${label}</span></li>`,
  event: (when, what) => `<li><time>${when}</time> <strong>${what}</strong></li>`,
};
const WORDS_FORM = {
  stat: SHAPES.stat("label", "number"),
  bar: SHAPES.bar("N", "label", "N"),
  part: SHAPES.part("N", "label N%"),
  event: SHAPES.event("when", "what"),
  statsOpen: 'data-look="stats" on a <dl>',
  barsOpen: '<ul style="--max: LARGEST">',
  columns: 'data-look="columns" the same on an <ol>',
  line: '<svg data-look="line" viewBox="0 0 100 40" preserveAspectRatio="none">',
  polyline: '<polyline fill="none" stroke="currentColor" points="x,y …">',
};

const YEARS = Array.from({ length: 8 }, (_, i) => 2019 + i);
const COLUMN_VALUES = [3, 5, 4, 8, 6, 9, 7, 18];
// More than the words allow, and numbers that are wrong: a bar or column must still stay in its box.
const MANY = Array.from({ length: 12 }, (_, i) => 2015 + i);
// Every label and number the page writes; the plain-list checks look for each of them.
const TEXTS = [
  "Finalists", "5", "Video parts", "14", "Reader votes", "48,210",
  "Avery Longname-Hyphenated Okafor", "18,400", "Sam Reyes", "12,950", "Kit Tanaka", "9,100", "Jo Marsh", "60",
  "Street 52%", "Transition 31%", "Contest 14%", "Other 3%",
  ...YEARS.map(String), "18",
  "March 2026", "First full part", "August 2026", "Contest win", "December 2026", "Named a finalist",
  "Votes per week: 4,000 in week 1, 36,000 in week 6.",
];

const body = `<header><h1>Skater of the Year 2026</h1><p>Every number below is made up, to try the chart blocks.</p></header>
<main>
<h2>Headline numbers</h2>
<dl data-look="stats">${SHAPES.stat("Finalists", "5")}${SHAPES.stat("Video parts", "14")}${SHAPES.stat("Reader votes", "48,210")}</dl>
<h2>Votes by skater</h2>
<ul data-look="bars" style="--max: 18400">
${SHAPES.bar(18400, "Avery Longname-Hyphenated Okafor", "18,400")}
${SHAPES.bar(12950, "Sam Reyes", "12,950")}
${SHAPES.bar(9100, "Kit Tanaka", "9,100")}
${SHAPES.bar(60, "Jo Marsh", "60")}
</ul>
<h2>Where the votes came from</h2>
<ul data-look="share">
${SHAPES.part(52, "Street 52%")}${SHAPES.part(31, "Transition 31%")}${SHAPES.part(14, "Contest 14%")}${SHAPES.part(3, "Other 3%")}
</ul>
<h2>Parts per year</h2>
<ol data-look="columns" style="--max: 18">
${YEARS.map((year, i) => SHAPES.bar(COLUMN_VALUES[i], year, COLUMN_VALUES[i])).join("\n")}
</ol>
<h2>How it went</h2>
<ol data-look="timeline">
${SHAPES.event("March 2026", "First full part")}
${SHAPES.event("August 2026", "Contest win")}
${SHAPES.event("December 2026", "Named a finalist")}
</ol>
<h2>Votes per week</h2>
<figure>
<svg data-look="line" viewBox="0 0 100 40" preserveAspectRatio="none" role="img" aria-label="Votes per week, rising">
<polyline fill="none" stroke="currentColor" points="0,36 20,30 40,31 60,18 80,12 100,4"/>
</svg>
<figcaption>Votes per week: 4,000 in week 1, 36,000 in week 6.</figcaption>
</figure>
<h2>Counted</h2>
<p><label>Votes counted <progress value="72" max="100">72%</progress> 72%</label></p>
</main>`;
const page = (link) => `<!doctype html><html lang="en"><head>${HEAD("Skater of the Year 2026")}${link}</head><body>${body}</body></html>`;
// Written as the words say: "the same on an <ol>" for columns means the bars' items; "share" gets a single span.
const SHARE_AS_BARS = `<!doctype html><html lang="en"><head>${HEAD("Share, two elements")}${LOOK_LINK}</head><body><main>
<ul data-look="share">${SHAPES.bar(52, "Street", "52%")}${SHAPES.bar(31, "Transition", "31%")}${SHAPES.bar(17, "Other", "17%")}</ul></main></body></html>`;
const STRESS = `<!doctype html><html lang="en"><head>${HEAD("Stress")}${LOOK_LINK}</head><body><main>
<ul data-look="bars">${SHAPES.bar(4210, "Billing", "4,210")}${SHAPES.bar(60, "Support", "60")}</ul>
<ul data-look="bars" style="--max: 4000">${SHAPES.bar(4210, "Billing over max", "4,210")}${SHAPES.bar(1000, "Support", "1,000")}</ul>
<ol data-look="columns">${MANY.map((year, i) => SHAPES.bar(900 + i * 10, year, 900 + i * 10)).join("")}</ol>
<ol data-look="columns" style="--max: 5">${YEARS.map((year, i) => SHAPES.bar(COLUMN_VALUES[i], year, COLUMN_VALUES[i])).join("")}</ol>
</main></body></html>`;
const LOOK_010 = '<link rel="stylesheet" href="/_sdk/@speck/look@0.1.0/look.css">';

/** Publishes as an agent would, over /mcp. */
async function publishOverMcp(api, html) {
  const response = await fetch(`${api}/mcp`, {
    method: "POST",
    headers: { Authorization: `Bearer ${KEY}`, "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "publish_artifact", arguments: { title: "charts test", html } } }),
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
  links.charts = await publishOverMcp(stack.api, page(LOOK_LINK));
  links.old = await publishOverMcp(stack.api, page(LOOK_010));
  links.none = await publishOverMcp(stack.api, page(""));
  links.stress = await publishOverMcp(stack.api, STRESS);
  links.shareAsBars = await publishOverMcp(stack.api, SHARE_AS_BARS);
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

/** Opens a page and gathers what a person would see of it. */
async function visit(link, { scheme = "light", width = 1280 } = {}) {
  const context = await browser.newContext({ colorScheme: scheme, viewport: { width, height: 800 } });
  const page = await context.newPage();
  const problems = [];
  const sdk = [];
  page.on("console", (message) => message.type() === "error" && !expected(message.text()) && problems.push(message.text()));
  page.on("pageerror", (error) => problems.push(String(error)));
  page.on("requestfailed", (request) => problems.push(`failed: ${request.url()}`));
  page.on("response", (response) => response.url().includes("/_sdk/") && sdk.push([response.status(), new URL(response.url()).pathname]));
  await page.addInitScript(() => {
    window.violations = [];
    document.addEventListener("securitypolicyviolation", (e) => window.violations.push(`${e.violatedDirective} ${e.blockedURI}`));
  });
  const response = await page.goto(link, { waitUntil: "load" });
  await page.evaluate(() => document.fonts.ready);
  const measured = await page.evaluate(() => ({
    overflow: document.documentElement.scrollWidth - window.innerWidth,
    text: document.body.innerText,
    violations: window.violations,
  }));
  return { context, page, response, measured, problems, sdk };
}
const shoot = async (name, page) => SHOTS && (await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true }));

/** The pairs of text boxes inside each block that overlap by more than a pixel in both directions. */
const overlaps = (page) =>
  page.evaluate(() => {
    const out = [];
    for (const block of document.querySelectorAll("[data-look]")) {
      const boxes = [];
      const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (!node.textContent.trim()) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        for (const r of range.getClientRects()) if (r.width > 0 && r.height > 0) boxes.push({ text: node.textContent.trim(), r });
      }
      for (let i = 0; i < boxes.length; i++) {
        for (let j = i + 1; j < boxes.length; j++) {
          const a = boxes[i].r;
          const b = boxes[j].r;
          const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
          const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
          if (w > 1 && h > 1) out.push(`${block.dataset.look}: "${boxes[i].text}" over "${boxes[j].text}"`);
        }
      }
    }
    return out;
  });

describe("the words and the fixture agree", () => {
  it("name every block and the shapes the page is written in, exactly", () => {
    for (const [name, form] of Object.entries(WORDS_FORM)) expect(LOOK_WORDS, name).toContain(form);
    for (const block of ["stats", "bars", "columns", "share", "timeline", "line"]) expect(LOOK_WORDS).toContain(`data-look="${block}"`);
  });
});

describe.each(["light", "dark"])("the chart blocks, in %s", (scheme) => {
  it.each(Object.entries(SIZES))("show at %s width: nothing blocked, no sideways scroll, no overlapping labels", async (size, width) => {
    const { context, page, response, measured: m, problems, sdk } = await visit(links.charts, { scheme, width });
    try {
      // Under the viewer's real headers: the page's own style attributes and inline SVG are allowed by them.
      expect(response.headers()["content-security-policy"]).toMatch(/^sandbox allow-scripts; default-src 'none';/);
      expect(m.violations).toEqual([]);
      expect(problems).toEqual([]);
      expect(sdk.filter(([status]) => status !== 200)).toEqual([]);
      expect(sdk.map(([, path]) => path)).toContain("/_sdk/@speck/look@0.2.0/look.css");
      expect(sdk.every(([, path]) => path.startsWith("/_sdk/@speck/look@0.2.0/"))).toBe(true);
      expect(m.overflow).toBeLessThanOrEqual(0);
      for (const text of TEXTS) expect(m.text, text).toContain(text);
      expect(await overlaps(page)).toEqual([]);

      const seen = await page.evaluate(() => {
        const box = (selector) => document.querySelector(selector).getBoundingClientRect();
        const bars = [...document.querySelectorAll('[data-look="bars"] > li')].map((li) => parseFloat(getComputedStyle(li, "::before").width));
        const columns = document.querySelector('[data-look="columns"]');
        return {
          barWidths: bars,
          columnsScroll: columns.scrollWidth > columns.clientWidth,
          columnsRight: columns.getBoundingClientRect().right,
          statCards: [...document.querySelectorAll('[data-look="stats"] > div')].map((d) => d.getBoundingClientRect().width),
          swatches: [...document.querySelectorAll('[data-look="share"] > li')].map((li) => [...li.children].filter((c) => getComputedStyle(c, "::before").content !== "none").length),
          segments: [...document.querySelectorAll('[data-look="share"] > li')].map((li) => parseFloat(getComputedStyle(li, "::before").flexGrow)),
          lineStroke: getComputedStyle(document.querySelector('svg[data-look="line"] polyline')).stroke,
          lineHeight: box('svg[data-look="line"]').height,
          lineRight: box('svg[data-look="line"]').right,
          timelineDots: [...document.querySelectorAll('[data-look="timeline"] > li')].map((li) => getComputedStyle(li, "::before").content),
          progress: (({ appearance, backgroundColor, borderRadius, height }) => ({ appearance, backgroundColor, borderRadius, height }))(getComputedStyle(document.querySelector("progress"))),
        };
      });
      // Bars are in proportion to --value over --max, and the smallest still shows a mark.
      const [a, b, c, d] = seen.barWidths;
      expect(a).toBeGreaterThan(b);
      expect(b).toBeGreaterThan(c);
      expect(Math.abs(b / a - 12950 / 18400)).toBeLessThan(0.01);
      expect(d).toBeGreaterThanOrEqual(2);
      // The share bar has one segment per part, in proportion, and one swatch per part (not two).
      expect(seen.segments).toEqual([52, 31, 14, 3]);
      expect(seen.swatches).toEqual([1, 1, 1, 1]);
      // Twelve columns on a phone scroll inside their own box instead of running their labels together.
      // Eight columns, as the words allow, fit on a phone without scrolling.
      expect(seen.columnsScroll).toBe(false);
      expect(seen.columnsRight).toBeLessThanOrEqual(width);
      expect(seen.lineRight).toBeLessThanOrEqual(width);
      expect(seen.lineHeight).toBeGreaterThan(80);
      expect(seen.lineStroke).not.toBe("none");
      expect(seen.timelineDots).toEqual(['""', '""', '""']);
      // <progress> is drawn by the look (its fill is the chart colour; the screenshots show it), not the browser's green and grey.
      expect(seen.progress).toMatchObject({ appearance: "none", backgroundColor: scheme === "light" ? "oklch(0.97 0 0)" : "oklch(0.269 0 0)", height: "12px" });
      await shoot(`charts-${scheme}-${size}`, page);
    } finally {
      await context.close();
    }
  });
});

describe.each(Object.entries(SIZES))("bars and columns with no --max, a value above --max, or too many columns, at %s width", (_size, width) => {
  it("stay inside their boxes, with no sideways scroll", async () => {
    const { context, page, measured: m, problems } = await visit(links.stress, { width });
    try {
      expect(problems).toEqual([]);
      expect(m.overflow).toBeLessThanOrEqual(0);
      const found = await page.evaluate(() =>
        [...document.querySelectorAll('[data-look="bars"] > li')].map((li) => {
          const box = li.getBoundingClientRect();
          const bar = parseFloat(getComputedStyle(li, "::before").width);
          const number = li.lastElementChild.getBoundingClientRect();
          const barStart = li.firstElementChild.getBoundingClientRect().right;
          return { bar, fits: bar <= box.width, clearOfNumber: barStart + bar <= number.left + 1 };
        }),
      );
      expect(found).toHaveLength(4);
      for (const row of found) {
        expect(row.fits).toBe(true);
        expect(row.clearOfNumber).toBe(true);
      }
      const cols = await page.evaluate(() =>
        [...document.querySelectorAll('[data-look="columns"]')].map((ol) => {
          const box = ol.getBoundingClientRect();
          return [...ol.children].every((li) => {
            const h = parseFloat(getComputedStyle(li, "::after").height);
            return h <= box.height && li.getBoundingClientRect().top <= li.getBoundingClientRect().bottom && h < li.getBoundingClientRect().height;
          });
        }),
      );
      expect(cols).toEqual([true, true]);
      expect(await overlaps(page)).toEqual([]);
      await shoot(`stress-light-${_size}`, page);
    } finally {
      await context.close();
    }
  });

  it("scroll twelve columns inside their own box on a phone", async () => {
    if (width !== 360) return;
    const { context, page } = await visit(links.stress, { width });
    try {
      expect(await page.evaluate(() => { const ol = document.querySelector('[data-look="columns"]'); return ol.scrollWidth > ol.clientWidth; })).toBe(true);
    } finally {
      await context.close();
    }
  });
});

describe("the share block written with a label and a number in two elements", () => {
  it("still draws one swatch per part", async () => {
    const { context, page, problems } = await visit(links.shareAsBars, { width: 360 });
    try {
      expect(problems).toEqual([]);
      const swatches = await page.evaluate(() =>
        [...document.querySelectorAll('[data-look="share"] > li')].map((li) => [...li.children].filter((c) => getComputedStyle(c, "::before").content !== "none").length),
      );
      expect(swatches).toEqual([1, 1, 1]);
      expect(await overlaps(page)).toEqual([]);
    } finally {
      await context.close();
    }
  });
});

describe.each([
  ["the 0.1.0 line", "old"],
  ["no stylesheet", "none"],
])("the same page with %s", (_name, key) => {
  it.each(Object.entries(SIZES))("still shows every label and number at %s width", async (size, width) => {
    const { context, page, measured: m, problems } = await visit(links[key], { width });
    try {
      expect(problems).toEqual([]);
      for (const text of TEXTS) expect(m.text, text).toContain(text);
      if (key === "old") {
        expect(m.overflow).toBeLessThanOrEqual(0);
        // The blocks do nothing there: they read as plain lists.
        expect(await page.evaluate(() => getComputedStyle(document.querySelector('[data-look="bars"] > li'), "::before").content)).toBe("none");
      }
      await shoot(`${key === "old" ? "look-0.1.0" : "no-stylesheet"}-light-${size}`, page);
    } finally {
      await context.close();
    }
  });
});
