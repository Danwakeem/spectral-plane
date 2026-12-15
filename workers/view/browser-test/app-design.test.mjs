// T-0086, trimmed by T-0113: the server-rendered pages of the app stay usable on a phone (nothing scrolling sideways, buttons a thumb can hit,
// the key shown once in a block that fits), and the longest title stays in its card on the React Pages screen. The cards, the grid and the
// actions on a card are the React screen's own (app-react.test.mjs). Chromium against both Workers under local 'npm run dev'; GitHub is a stand-in.
import { createServer } from "node:http";
import { chromium } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { FOUNDER_KEY, startStack } from "./stack.mjs";

let stack, browser, github, state;
const tokens = new Map();
let codes = 0;
const LONG = "W".repeat(200);
const bearer = (key) => ({ Authorization: `Bearer ${key}`, "Content-Type": "application/json" });

beforeAll(async () => {
  github = createServer(async (request, response) => {
    const url = new URL(request.url, "http://stand-in");
    let body = "";
    for await (const chunk of request) body += chunk;
    if (url.pathname === "/login/oauth/authorize") {
      const code = `design-code-${++codes}`;
      tokens.set(`gho_${code}`, { id: 86001, login: "design-person" });
      const back = new URL(url.searchParams.get("redirect_uri"));
      back.searchParams.set("code", code);
      back.searchParams.set("state", url.searchParams.get("state"));
      return response.writeHead(302, { Location: back.toString() }).end();
    }
    if (url.pathname === "/login/oauth/access_token") {
      const form = new URLSearchParams(body);
      response.setHeader("Content-Type", "application/json");
      return response.end(JSON.stringify({ access_token: `gho_${form.get("code")}`, token_type: "bearer", scope: "" }));
    }
    if (url.pathname === "/user") {
      const person = tokens.get(/^Bearer (.+)$/.exec(request.headers.authorization ?? "")?.[1]);
      response.setHeader("Content-Type", "application/json");
      return person ? response.end(JSON.stringify(person)) : response.writeHead(401).end("{}");
    }
    response.writeHead(404).end();
  });
  await new Promise((resolve) => github.listen(0, "127.0.0.1", resolve));
  stack = await startStack({ github: `http://127.0.0.1:${github.address().port}` });
  browser = await chromium.launch();
  // Sign in once; every test opens its own context with that session.
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(`${stack.app}/`);
  await page.getByRole("link", { name: "Continue with GitHub" }).click();
  await page.waitForURL(`${stack.app}/pages`);
  await page.goto(`${stack.app}/keys`);
  await page.getByLabel("Name").fill("designer");
  await page.getByRole("button", { name: "Make a key" }).click();
  await page.waitForSelector("pre");
  const key = (await page.locator("pre").first().textContent()).trim();
  for (const title of ["Roadmap", "Trip to Lisbon", "Standup notes", "Budget", LONG]) {
    const response = await fetch(`${stack.api}/v1/artifacts`, {
      method: "POST",
      headers: bearer(key),
      body: JSON.stringify({ title, html: `<!doctype html><title>t</title><meta name="description" content="d"><meta property="og:title" content="t"><meta property="og:description" content="d"><p>${title.length}</p>` }),
    });
    expect(response.status).toBe(201);
  }
  state = await context.storageState();
  await context.close();
}, 120_000);

afterAll(async () => {
  await browser?.close();
  github?.close();
  await stack?.stop();
});

async function open(path, viewport, colorScheme = "light") {
  const context = await browser.newContext({ storageState: state, viewport, colorScheme });
  const page = await context.newPage();
  await page.goto(`${stack.app}${path}`);
  return { page, context };
}
const sideways = (page) => page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);

describe("the app's server-rendered pages are designed, and the longest title stays in its card", () => {
  it("at 390 px wide: the home page has nothing scrolling sideways and every button is at least 40 px tall", async () => {
    const { page, context } = await open("/", { width: 390, height: 844 });
    expect(await sideways(page)).toBe(false);
    const small = await page.locator("button, a.button").evaluateAll((els) => els.filter((el) => el.getBoundingClientRect().height < 40).map((el) => el.textContent));
    expect(small).toEqual([]);
    await context.close();
  });

  it("at 390 px wide, in the React Pages screen: nothing scrolls sideways, and a 200-character title with no spaces (the longest a title can be) stays in its card", async () => {
    const { page, context } = await open("/pages", { width: 390, height: 844 });
    const title = page.getByRole("heading", { name: LONG });
    await title.waitFor();
    expect(await sideways(page)).toBe(false);
    const inside = await title.evaluate((el) => {
      const card = el.closest('[data-slot="card"]');
      const box = card.getBoundingClientRect();
      const r = el.getBoundingClientRect();
      return r.left >= box.left - 0.5 && r.right <= box.right + 0.5;
    });
    expect(inside).toBe(true);
    await context.close();
  });

  it("shows the key once in a block that fits a phone, with no sideways scroll", async () => {
    const { page, context } = await open("/access", { width: 390, height: 844 });
    await page.getByLabel("Name").fill("phone key");
    await page.getByRole("button", { name: "Make a key" }).click();
    await page.waitForSelector("pre");
    expect(await sideways(page)).toBe(false);
    expect(await page.locator(".ok").textContent()).toContain("cannot be shown again");
    await context.close();
  });
});
