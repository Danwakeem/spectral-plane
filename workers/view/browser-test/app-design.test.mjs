// T-0086: the pages of the app look designed, and stay usable: a card per page in a grid on a wide screen, one column
// on a phone with nothing scrolling sideways, buttons a thumb can hit, a hostile title kept inside its card, and the
// actions still working from the card. Chromium against both Workers under local 'npm run dev'; GitHub is a stand-in.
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

describe("the app's pages are designed", () => {
  it("shows one card per page, with its status, dates, versions and actions, and the actions work from the card", async () => {
    const { page, context } = await open("/pages", { width: 1280, height: 900 });
    const cards = page.locator(".page");
    expect(await cards.count()).toBe(5);
    const card = cards.filter({ has: page.getByRole("heading", { name: "Roadmap", exact: true }) });
    expect(await card.locator(".badge").textContent()).toBe("Shown");
    for (const word of ["Made", "Updated", "Versions"]) expect(await card.locator(`dt:text-is("${word}")`).count()).toBe(1);
    expect(await card.getByRole("link", { name: "Open" }).count()).toBe(1);
    await card.getByRole("button", { name: "Take down" }).click();
    await page.waitForURL(`${stack.app}/pages?done=down`);
    expect(await page.locator(".ok").textContent()).toContain("The page was taken down.");
    expect(await card.locator(".badge").textContent()).toBe("Taken down");
    expect(await card.getByRole("link", { name: "Open" }).count()).toBe(0);
    await card.getByRole("button", { name: "Put back" }).click();
    await page.waitForURL(`${stack.app}/pages?done=up`);
    expect(await card.locator(".badge").textContent()).toBe("Shown");
    await context.close();
  });

  it("lays the cards in a grid on a wide screen, in light and dark", async () => {
    for (const scheme of ["light", "dark"]) {
      const { page, context } = await open("/pages", { width: 1280, height: 900 }, scheme);
      const lefts = await page.locator(".page").evaluateAll((els) => [...new Set(els.map((el) => Math.round(el.getBoundingClientRect().left)))]);
      expect(lefts.length, scheme).toBeGreaterThanOrEqual(2);
      expect(await sideways(page), scheme).toBe(false);
      await context.close();
    }
  });

  it("at 390 px wide: one column, nothing scrolls sideways, every button is at least 40 px tall, and a 200-character title with no spaces (the longest a title can be) stays in its card", async () => {
    for (const path of ["/pages", "/keys", "/"]) {
      const { page, context } = await open(path, { width: 390, height: 844 });
      expect(await sideways(page), path).toBe(false);
      const small = await page.locator("button, a.button").evaluateAll((els) => els.filter((el) => el.getBoundingClientRect().height < 40).map((el) => el.textContent));
      expect(small, path).toEqual([]);
      if (path === "/pages") {
        const lefts = await page.locator(".page").evaluateAll((els) => [...new Set(els.map((el) => Math.round(el.getBoundingClientRect().left)))]);
        expect(lefts).toHaveLength(1);
        const inside = await page.locator(".page").evaluateAll((els) =>
          els.every((card) => {
            const box = card.getBoundingClientRect();
            return [...card.querySelectorAll("h2, button, a, .badge")].every((el) => {
              const r = el.getBoundingClientRect();
              return r.left >= box.left - 0.5 && r.right <= box.right + 0.5;
            });
          }),
        );
        expect(inside).toBe(true);
        expect(await page.getByRole("heading", { name: LONG }).count()).toBe(1);
      }
      await context.close();
    }
  });

  it("shows the key once in a block that fits a phone, with no sideways scroll", async () => {
    const { page, context } = await open("/keys", { width: 390, height: 844 });
    await page.getByLabel("Name").fill("phone key");
    await page.getByRole("button", { name: "Make a key" }).click();
    await page.waitForSelector("pre");
    expect(await sideways(page)).toBe(false);
    expect(await page.locator(".ok").textContent()).toContain("cannot be shown again");
    await context.close();
  });
});
