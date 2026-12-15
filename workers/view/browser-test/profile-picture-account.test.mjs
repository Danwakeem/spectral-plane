// The picture on the Account page, in Chromium (T-0102, R-0017 task 3): the real API Worker under local `npm run dev`, GitHub a
// stand-in that gives an avatar address on GitHub's own picture host, and that host answered inside the Worker (no real provider is
// fetched). What is proved: pressing "Use the picture from GitHub" shows the picture on the Account page, and the browser really loads
// it (the app's policy now has `img-src 'self'`); an image from any other site is still blocked by that policy; Remove picture brings
// the initials mark back. Every wait is on a locator or an event (FDN-027).
import { createServer } from "node:http";
import { chromium } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startStack } from "./stack.mjs";

let stack, browser, page, github;
const consoleErrors = [];

beforeAll(async () => {
  github = createServer((request, response) => {
    const url = new URL(request.url, "http://stand-in");
    response.setHeader("Content-Type", "application/json");
    if (request.method === "GET" && url.pathname === "/login/oauth/authorize") {
      const back = new URL(url.searchParams.get("redirect_uri"));
      back.searchParams.set("code", "pic-code");
      back.searchParams.set("state", url.searchParams.get("state"));
      return response.writeHead(302, { Location: back.toString() }).end();
    }
    if (request.method === "POST" && url.pathname === "/login/oauth/access_token") return response.end(JSON.stringify({ access_token: "gho_pic", token_type: "bearer", scope: "" }));
    if (request.method === "GET" && url.pathname === "/user") return response.end(JSON.stringify({ id: 77001, login: "pic-browser", avatar_url: "https://avatars.githubusercontent.com/u/77001?v=4" }));
    if (request.method === "GET" && url.pathname === "/user/emails") return response.writeHead(404).end("{}");
    response.writeHead(404).end();
  });
  await new Promise((resolve) => github.listen(0, "127.0.0.1", resolve));
  stack = await startStack({
    github: `http://127.0.0.1:${github.address().port}`,
    entries: { api: "../test/fixtures/profiles-api-entry.mjs" },
    posthogToken: "phc_browser_test",
  });
  browser = await chromium.launch();
  page = await (await browser.newContext()).newPage();
  page.setDefaultTimeout(8_000);
  page.on("console", (message) => message.type() === "error" && consoleErrors.push(message.text()));
}, 120_000);

afterAll(async () => {
  await browser?.close();
  github?.close();
  await stack?.stop();
});

describe("your picture on the Account page", () => {
  it("shows the picture the browser really loads, still blocks images from other sites, and Remove brings the initials back", async () => {
    await page.goto(`${stack.app}/`);
    await page.getByRole("link", { name: "Continue with GitHub" }).click();
    await page.waitForURL(`${stack.app}/pages`);
    const response = await page.goto(`${stack.app}/account`);
    expect(response.headers()["content-security-policy"]).toBe("default-src 'none'; style-src 'self'; img-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'");
    await page.getByText("Your profile").waitFor();
    // Before: the initials mark, the button for the way that gave a picture, no picture.
    expect(await page.locator(".profile-picture .avatar").evaluate((el) => el.tagName)).toBe("SPAN");
    expect(await page.locator(".profile-picture .avatar").textContent()).toBe("P");

    await page.getByRole("button", { name: "Use the picture from GitHub" }).click();
    await page.waitForURL(/\/account\?done=picture-saved/);
    const picture = page.locator("img.avatar");
    await picture.waitFor();
    // The browser fetched it from our own origin, with the session cookie, and decoded it.
    await page.waitForFunction(() => document.querySelector("img.avatar")?.complete === true);
    expect(await picture.evaluate((img) => img.naturalWidth)).toBeGreaterThan(0);
    expect(await picture.getAttribute("src")).toMatch(/^\/account\/picture\/[0-9a-z]{26}$/);
    expect(consoleErrors.filter((e) => /Content Security Policy|Refused/.test(e))).toEqual([]);

    // The policy still blocks an image from any other site: only `'self'` was added.
    const violated = await page.evaluate(
      () =>
        new Promise((resolve) => {
          document.addEventListener("securitypolicyviolation", (event) => resolve(event.violatedDirective), { once: true });
          const img = document.createElement("img");
          img.src = "https://evil.example/face.png";
          document.body.append(img);
        }),
    );
    expect(violated).toMatch(/^img-src/);

    // The same address, with no session, is the answer of a route that does not exist.
    const src = await picture.getAttribute("src");
    const bare = await fetch(`${stack.app}${src}`);
    expect(bare.status).toBe(404);

    await page.getByRole("button", { name: "Remove picture" }).click();
    await page.waitForURL(/\/account\?done=picture-removed/);
    await page.locator("span.avatar").waitFor();
    expect(await page.locator("img.avatar").count()).toBe(0);
    expect(await page.getByRole("button", { name: "Remove picture" }).count()).toBe(0);
  });
});
