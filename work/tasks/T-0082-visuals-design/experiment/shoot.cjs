// T-0082 experiment: node shoot.cjs OUT_DIR  (opens page.html beside this file; writes screenshots to OUT_DIR)
const path = require("node:path");
const { chromium } = require("playwright");
(async () => {
  const out = process.argv[2];
  const browser = await chromium.launch();
  for (const scheme of ["light", "dark"]) for (const width of [360, 1280]) {
    const context = await browser.newContext({ viewport: { width, height: 800 }, colorScheme: scheme });
    const page = await context.newPage();
    const errors = [];
    page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
    await page.goto("file://" + path.join(__dirname, "page.html"));
    await page.evaluate(() => document.fonts.ready);
    const seen = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
      bars: [...document.querySelectorAll("main > [data-look=bars] > li")].map((li) => Math.round(parseFloat(getComputedStyle(li, "::before").width))),
      columns: [...document.querySelectorAll("[data-look=columns] > li")].map((li) => Math.round(parseFloat(getComputedStyle(li, "::after").height))),
      line: getComputedStyle(document.querySelector("svg[data-look=line] polyline")).stroke,
    }));
    console.log(scheme, width, JSON.stringify(seen), errors.length ? errors : "no console errors");
    await page.screenshot({ path: path.join(out, `${scheme}-${width}.png`), fullPage: true });
    await context.close();
  }
  await browser.close();
})();
