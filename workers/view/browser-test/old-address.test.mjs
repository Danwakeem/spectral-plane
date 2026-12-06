// T-0022: the viewer is still reachable on its workers.dev address, but its CSP
// names only https://speck.page/_sdk/. An artifact that loads the SDK by a
// relative path therefore does not render its components when it is opened at
// the old address; a page that loads nothing from /_sdk/ is unaffected.
import { chromium } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startStack } from "./stack.mjs";

const SDK = "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser";
const PRODUCTION_ORIGIN = "https://speck.page";

let stack;
let browser;

beforeAll(async () => {
  // The viewer is reached on a local address, and names another origin in its
  // CSP: the old workers.dev address against the production CSP.
  stack = await startStack({ artifactOrigin: PRODUCTION_ORIGIN });
  browser = await chromium.launch();
}, 120_000);

afterAll(async () => {
  await browser?.close();
  await stack?.stop();
});

async function open(html) {
  const link = new URL(await stack.publish(html));
  const context = await browser.newContext();
  try {
    const page = await context.newPage();
    // Never let a blocked-or-allowed request reach the real speck.page.
    await page.route(`${PRODUCTION_ORIGIN}/**`, (route) => route.abort());
    const response = await page.goto(stack.view + link.pathname, { waitUntil: "load" });
    expect(response.headers()["content-security-policy"]).toContain(`script-src 'unsafe-inline' ${PRODUCTION_ORIGIN}/_sdk/;`);
    await page.waitForTimeout(1500);
    return { page, context };
  } catch (error) {
    await context.close();
    throw error;
  }
}

describe("an artifact opened at an address other than the CSP's origin", () => {
  it("does not define the SDK components when it loads the SDK by a relative path", async () => {
    const { page, context } = await open(`<!doctype html><meta charset="utf-8">
<link rel="stylesheet" href="${SDK}/web.css">
<script type="module" src="${SDK}/web.js"></script>
<body><ui-switch></ui-switch>`);
    try {
      expect(await page.evaluate(() => customElements.get("ui-switch") ?? null)).toBeNull();
    } finally {
      await context.close();
    }
  });

  it("renders a page that loads nothing from /_sdk/", async () => {
    const { page, context } = await open('<!doctype html><meta charset="utf-8"><body><p id="x">plain</p>');
    try {
      expect(await page.locator("#x").innerText()).toBe("plain");
    } finally {
      await context.close();
    }
  });
});
