// R-0003 §7 Task C criteria 1-3: a sample artifact uses the self-hosted SDK in
// Chromium, under the viewer's sandbox CSP, against 'npm run dev'. A proxy stands
// in front of the viewer so that one test can take ACAO away and nothing else.
import { createServer, request as httpRequest } from "node:http";
import { chromium } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startStack } from "./stack.mjs";

const SDK = "/_sdk/@ui-sdk/web@0.1.0-beta.23";

let stack;
let browser;
let proxy;
let origin;
let linkPath;
let stripAcao = false;
const requests = [];

/** The sample: SDK script and stylesheet from /_sdk/, a switch and tabs. */
const sample = (base) => `<!doctype html><meta charset="utf-8"><title>sdk sample</title>
<script>
window.violations = [];
document.addEventListener("securitypolicyviolation", (e) => violations.push(e.violatedDirective + " " + e.blockedURI));
</script>
<link rel="stylesheet" href="${base}${SDK}/browser/web.css">
<script type="module" src="${base}${SDK}/browser/web.js"></script>
<body>
<label>Notify <ui-switch><ui-switch-thumb></ui-switch-thumb></ui-switch></label>
<ui-tabs default-value="one">
  <ui-tabs-list aria-label="Sections">
    <ui-tabs-tab value="one"><button>One</button></ui-tabs-tab>
    <ui-tabs-tab value="two"><button>Two</button></ui-tabs-tab>
  </ui-tabs-list>
  <ui-tabs-panel value="one">First panel</ui-tabs-panel>
  <ui-tabs-panel value="two">Second panel</ui-tabs-panel>
</ui-tabs>`;

beforeAll(async () => {
  let target;
  proxy = createServer((request, response) => {
    requests.push(request.url);
    const upstream = httpRequest(target + request.url, { method: request.method, headers: request.headers }, (reply) => {
      const headers = { ...reply.headers };
      if (stripAcao) delete headers["access-control-allow-origin"];
      // So that the two runs share nothing.
      if (request.url.startsWith("/_sdk/")) headers["cache-control"] = "no-store";
      response.writeHead(reply.statusCode, headers);
      reply.pipe(response);
    });
    request.pipe(upstream);
  });
  await new Promise((resolve) => proxy.listen(0, "127.0.0.1", resolve));
  origin = `http://127.0.0.1:${proxy.address().port}`;
  stack = await startStack({ artifactOrigin: origin });
  target = stack.view;
  linkPath = new URL(await stack.publish(sample(origin))).pathname;
  browser = await chromium.launch();
}, 120_000);

afterAll(async () => {
  await browser?.close();
  proxy?.closeAllConnections();
  proxy?.close();
  await stack?.stop();
});

async function open(run) {
  const context = await browser.newContext();
  try {
    const page = await context.newPage();
    const errors = [];
    page.on("console", (message) => message.type() === "error" && errors.push(message.text()));
    page.on("pageerror", (error) => errors.push(String(error)));
    const redirects = [];
    const sdk = [];
    page.on("response", (response) => {
      if (response.status() >= 300 && response.status() < 400) redirects.push(response.url());
      if (response.url().includes("/_sdk/")) sdk.push([response.status(), response.url()]);
    });
    const response = await page.goto(origin + linkPath, { waitUntil: "load" });
    expect(response.headers()["content-security-policy"]).toContain("sandbox allow-scripts;");
    await run(page, { errors, redirects, sdk });
  } finally {
    await context.close();
  }
}

// Chromium does not know 'webrtc' (T-0018, N4) and says so on every artifact.
const expected = (message) => message.includes("Unrecognized Content-Security-Policy directive 'webrtc'");

describe("criterion 1: an SDK component under the sandbox CSP", () => {
  it("defines, styles and operates the components with no CSP violation", async () => {
    stripAcao = false;
    await open(async (page, { errors, redirects, sdk }) => {
      await page.waitForFunction(() => customElements.get("ui-switch") && customElements.get("ui-tabs"), null, { timeout: 15_000 });
      // The artifact is in an opaque origin, so the module script was a CORS load.
      expect(await page.evaluate(() => window.origin)).toBe("null");

      const toggle = page.getByRole("switch");
      expect(await toggle.getAttribute("aria-checked")).toBe("false");
      await toggle.click();
      expect(await toggle.getAttribute("aria-checked")).toBe("true");
      await page.getByRole("tab", { name: "Two" }).click();
      await page.getByText("Second panel").waitFor({ state: "visible" });
      expect(await page.getByText("First panel").isVisible()).toBe(false);

      // web.css applied: the thumb has a size only because the stylesheet gives it one.
      const width = await page.locator("ui-switch-thumb").evaluate((node) => node.getBoundingClientRect().width);
      expect(width).toBeGreaterThan(0);
      expect(await page.evaluate(() => [...document.styleSheets].some((s) => s.href?.endsWith("/browser/web.css")))).toBe(true);

      expect(await page.evaluate(() => window.violations)).toEqual([]);
      expect(errors.filter((message) => !expected(message))).toEqual([]);
      expect(redirects).toEqual([]);
      // The loader fetched its component chunks too, every one of them served.
      expect(sdk.length).toBeGreaterThan(4);
      expect(sdk.filter(([status]) => status !== 200)).toEqual([]);
    });
  });

  it("reports a violation for a script from anywhere else, so an empty list means something", async () => {
    await open(async (page) => {
      await page.evaluate(
        () =>
          new Promise((resolve) => {
            const script = document.createElement("script");
            script.src = "https://cdn.example.invalid/x.js";
            script.onerror = resolve;
            document.body.append(script);
          }),
      );
      expect(await page.evaluate(() => window.violations.join())).toContain("script-src");
    });
  });
});

describe("criterion 2: without ACAO the SDK does not load", () => {
  it("is blocked by CORS in the browser and defines no component", async () => {
    stripAcao = true;
    try {
      await open(async (page, { errors }) => {
        await page.waitForTimeout(2000);
        expect(requests).toContain(`${SDK}/browser/web.js`);
        expect(await page.evaluate(() => Boolean(customElements.get("ui-switch")))).toBe(false);
        expect(errors.join("\n")).toMatch(/CORS policy.*Access-Control-Allow-Origin/);
      });
    } finally {
      stripAcao = false;
    }
  });
});

// Against Wrangler's own reading of the config and _headers, as deployed.
describe("criterion 3: routing under 'npm run dev'", () => {
  const raw = (method, path) => {
    const { hostname, port } = new URL(stack.view);
    return new Promise((resolve, reject) => {
      httpRequest({ hostname, port, method, path }, (response) => {
        response.resume();
        response.on("end", () => resolve(response));
      })
        .on("error", reject)
        .end();
    });
  };

  it("serves a file with the _headers set", async () => {
    const response = await raw("GET", `${SDK}/browser/web.js`);
    expect(response.statusCode).toBe(200);
    expect(response.headers).toMatchObject({
      "access-control-allow-origin": "*",
      "cross-origin-resource-policy": "cross-origin",
      "content-security-policy": "sandbox; default-src 'none'",
      "cache-control": "public, max-age=31536000, immutable",
      "x-content-type-options": "nosniff",
    });
  });

  it.each([
    "/_sdk/",
    "/_sdk",
    `${SDK}/`,
    `${SDK}/browser/index.html`,
    `${SDK}/browser/web.js/`,
    `${SDK}/browser/unknown.js`,
    "/_sdk/%40ui-sdk/web%400.1.0-beta.23/browser/web.js",
    `${SDK}/browser/%77eb.js`,
    `/${SDK}/browser/web.js`,
    `${SDK}//browser/web.js`,
    `${SDK.replace("_sdk", "%5Fsdk")}/browser/web.js`,
    `${SDK}%2Fbrowser/web.js`,
    "/_headers",
  ])("answers %s with 404, never a redirect", async (path) => {
    const response = await raw("GET", path);
    expect(response.statusCode).toBe(404);
    expect(response.headers.location).toBeUndefined();
    expect(response.headers["access-control-allow-origin"]).toBeUndefined();
    expect(response.headers["content-security-policy"]).toContain("sandbox allow-scripts;");
  });

  it("sandboxes a direct navigation to an SDK file", async () => {
    const context = await browser.newContext();
    try {
      const page = await context.newPage();
      const response = await page.goto(`${stack.view}${SDK}/browser/web.js`);
      expect(response.status()).toBe(200);
      expect(response.headers()["content-security-policy"]).toBe("sandbox; default-src 'none'");
    } finally {
      await context.close();
    }
  });
});
