// T-0027 criterion 3, local only (no credential, no production call): publishes
// dashboard.html to both Workers under local dev servers and opens it in
// Chromium under the viewer's CSP, at desktop and phone widths, light and dark.
//
//   npm ci --ignore-scripts && node work/tasks/T-0027-dora-dashboard/local-check.mjs [SCREENSHOT_DIR]
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";
import { startStack } from "../../../workers/view/browser-test/stack.mjs";

const shots = process.argv[2];
const html = await readFile(new URL("dashboard.html", import.meta.url), "utf8");
let stack, browser;
try {
  stack = await startStack();
  const link = await stack.publish(html);
  assert.equal(await (await fetch(link)).text(), html);
  console.log("published locally; served bytes equal dashboard.html");
  browser = await chromium.launch();
  for (const [name, width, height] of [["desktop", 1280, 900], ["phone", 390, 844], ["narrow", 320, 640]]) {
    for (const colorScheme of ["light", "dark"]) {
      const context = await browser.newContext({ viewport: { width, height }, colorScheme });
      const page = await context.newPage();
      const errors = [];
      const ignored = [];
      const requests = [];
      // Chromium does not know 'webrtc' and says so on every artifact (workers/view/README.md, N4).
      page.on("console", (m) => (m.text().includes("directive 'webrtc'") ? ignored : errors).push(`${m.type()}: ${m.text()}`));
      page.on("pageerror", (e) => errors.push(String(e)));
      page.on("request", (r) => r.url().startsWith("data:") || requests.push(r.url()));
      const response = await page.goto(link, { waitUntil: "load" });
      assert.equal(response.status(), 200);
      assert.match(response.headers()["content-security-policy"], /^sandbox allow-scripts; default-src 'none'/);
      for (const summary of await page.locator("summary").all()) await summary.click();
      const seen = await page.evaluate(() => ({
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        // Tables may scroll inside their own box; report any that need to.
        scrolling: [...document.querySelectorAll(".scroll")].filter((e) => e.scrollWidth > e.clientWidth).length,
        flatCharts: [...document.querySelectorAll(".chart .col")].filter((e) => e.getBoundingClientRect().height < 50).length,
        bars: [...document.querySelectorAll(".chart .col span")].filter((e) => e.getBoundingClientRect().height > 1).length,
        text: document.body.innerText,
        // Layout, measured: the narrowest title column, the tallest bar-row cell
        // and tile figure in lines, and any block wider than the box it is in.
        titleColumn: Math.min(...["Reviewed pull requests", "Runs at least a minute slower"].map((name) =>
          document.querySelector(`[aria-label^="${name}"] table`).rows[1].cells[0].getBoundingClientRect().width)),
        unnamedBoxes: [...document.querySelectorAll(".scroll")].filter((e) => !e.getAttribute("aria-label") || e.tabIndex !== 0).length,
        // What a screen reader gets for the verdict cells: the marks are hidden from it.
        verdicts: [...document.querySelectorAll('[aria-label^="Reviewed pull requests"] tbody tr')].map((row) => {
          const cell = row.cells[1].cloneNode(true);
          cell.querySelectorAll('[aria-hidden="true"]').forEach((e) => e.remove());
          return cell.textContent.trim();
        }),
        gaps: document.querySelectorAll(".chart .col.gap").length,
        share: Object.fromEntries([...document.querySelectorAll("meta[content]")].map((e) =>
          [e.getAttribute("property") ?? e.getAttribute("name"), e.content])),
        barLines: Math.max(...[...document.querySelectorAll(".bar > div")].map((e) => Math.round(e.getBoundingClientRect().height / parseFloat(getComputedStyle(e).lineHeight)))),
        figureLines: Math.max(...[...document.querySelectorAll(".value")].map((e) => Math.round(e.getBoundingClientRect().height / parseFloat(getComputedStyle(e).lineHeight)))),
        spilling: [...document.querySelectorAll("main *:not(.scroll)")]
          .filter((e) => !e.closest(".scroll") && e.clientWidth > 0 && e.scrollWidth > e.clientWidth + 1)
          .map((e) => `${e.tagName.toLowerCase()}.${e.className}`),
      }));
      console.log(`  layout: narrowest title column ${Math.round(seen.titleColumn)}px, tallest bar cell ${seen.barLines} line(s), tallest tile figure ${seen.figureLines} line(s), spilling: ${seen.spilling.join(" ") || "none"}`);
      assert.deepEqual(errors, []);
      assert.deepEqual(requests, [link]);
      assert.equal(seen.overflow, 0, "the page scrolls sideways");
      assert.equal(seen.flatCharts, 0, "a chart has no height");
      assert.ok(seen.bars > 100, `only ${seen.bars} visible chart segments`);
      assert.doesNotMatch(seen.text, /\b(null|NaN|undefined|Infinity)\b/);
      assert.equal(seen.unnamedBoxes, 0, "a table box has no name or cannot take focus");
      assert.ok(seen.verdicts.length > 0);
      for (const verdict of seen.verdicts) assert.match(verdict, /^(Round \d+: (fail|pass)\. ?)+$/);
      assert.equal(seen.gaps, 1, "the merge without a CI job is not drawn as a gap");
      assert.ok(seen.share["og:title"]);
      assert.equal(seen.share["og:description"], seen.share.description);
      assert.match(seen.share.description, /On the main branch, the latest successful run/);
      assert.deepEqual([seen.share["og:type"], seen.share["twitter:card"]], ["website", "summary"]);
      assert.deepEqual(["og:image", "og:url", "twitter:image"].filter((k) => k in seen.share), []);
      console.log(`${name} ${width}px ${colorScheme}: no errors, 1 request, no sideways scroll, ${seen.bars} chart segments, ${seen.scrolling} table(s) scroll in their box, ${ignored.length} expected webrtc message(s)`);
      if (shots) await page.screenshot({ path: `${shots}/${name}-${colorScheme}.png`, fullPage: true });
      await context.close();
    }
  }
} finally {
  await browser?.close();
  await stack?.stop();
}
