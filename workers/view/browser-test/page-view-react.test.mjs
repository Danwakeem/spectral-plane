// T-0180: the page view's layout, the main path at one width (1280×800, light): the page fills the window under one toolbar, the comments are
// closed on arrival, the toggle opens them beside the page, and a comment written on a part is there. Run with T0180_SHOTS=<folder> to also
// save the four screenshots of the task (desktop and phone, comments closed and open, a page with two threads). Waits are on locators,
// events and polled values only (FDN-027).
import { mkdir } from "node:fs/promises";
import { createServer } from "node:http";
import { chromium } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { META } from "../test/workers.mjs";
import { openComments, pressMenu } from "./page-view.mjs";
import { FOUNDER_KEY, startStack } from "./stack.mjs";

const SHOTS = process.env.T0180_SHOTS;
let stack, browser, context, page, github;
const who = { id: 71800, login: "toolbar-person" };
const tokens = new Map();
let codes = 0;

async function standIn() {
  const server = createServer(async (request, response) => {
    const url = new URL(request.url, "http://stand-in");
    let body = "";
    for await (const chunk of request) body += chunk;
    if (request.method === "GET" && url.pathname === "/login/oauth/authorize") {
      const code = `write-code-${++codes}`;
      tokens.set(`gho_${code}`, who);
      const back = new URL(url.searchParams.get("redirect_uri"));
      back.searchParams.set("code", code);
      back.searchParams.set("state", url.searchParams.get("state"));
      return response.writeHead(302, { Location: back.toString() }).end();
    }
    if (request.method === "POST" && url.pathname === "/login/oauth/access_token") {
      const form = new URLSearchParams(body);
      const right = form.get("client_secret") === "browser-test-client-secret" && tokens.has(`gho_${form.get("code")}`);
      response.setHeader("Content-Type", "application/json");
      return response.end(JSON.stringify(right ? { access_token: `gho_${form.get("code")}`, token_type: "bearer", scope: "" } : { error: "bad_verification_code" }));
    }
    if (request.method === "GET" && url.pathname === "/user") {
      const person = tokens.get(/^Bearer (.+)$/.exec(request.headers.authorization ?? "")?.[1]);
      response.setHeader("Content-Type", "application/json");
      return person ? response.end(JSON.stringify(person)) : response.writeHead(401).end("{}");
    }
    response.writeHead(404).end();
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return server;
}

beforeAll(async () => {
  github = await standIn();
  stack = await startStack({ github: `http://127.0.0.1:${github.address().port}` });
  browser = await chromium.launch();
  context = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2, colorScheme: "light" });
  page = await context.newPage();
  page.setDefaultTimeout(8_000);
}, 180_000);

afterAll(async () => {
  await browser?.close();
  github?.close();
  await stack?.stop();
});

const bearer = (key) => ({ Authorization: `Bearer ${key}`, "Content-Type": "application/json" });
const see = (locator) => locator.first().waitFor({ state: "visible" });
const count = (locator, n) => expect.poll(() => locator.count(), { timeout: 8_000 }).toBe(n);
const frameOf = (p) => p.frameLocator('iframe[title="Your page"]');
const bubbleNumbers = async (frame) => (await frame.locator("button[data-n]").evaluateAll((all) => all.map((b) => Number(b.dataset.n)))).sort();
const geometry = (p) => p.evaluate(() => { const box = document.querySelector("iframe").getBoundingClientRect(); return { left: Math.round(box.left), width: Math.round(box.width), bottom: Math.round(box.bottom), window: [innerWidth, innerHeight], scrolls: document.documentElement.scrollHeight > innerHeight }; });
const shot = async (p, name) => {
  if (!SHOTS) return;
  await mkdir(SHOTS, { recursive: true });
  await p.screenshot({ path: `${SHOTS}/${name}.png`, animations: "disabled" });
};
const PLAN = `<!doctype html><html><head><meta charset="utf-8">${META}<link rel="stylesheet" href="/_sdk/@speck/look@0.2.0/look.css"><title>Quarterly plan</title></head>
<body><header id="top"><h1>Quarterly plan</h1><p>What the next three months hold, and what they cost.</p></header>
<section id="costs"><h2>Costs</h2><p>Hosting stays under fifteen dollars a month. Nothing else is bought.</p><ul id="lines"><li>Domain</li><li>Storage</li><li>Workers</li></ul></section>
<section id="risks"><h2>Risks</h2><p id="one-person">One person runs all of it, so a bad week stops everything.</p></section></body></html>`;

describe("the page view", () => {
  it("fills the window under one toolbar, opens its comments on request, and shows a comment written on a part", async () => {
    await page.goto(`${stack.app}/`);
    await page.getByRole("link", { name: "Continue with GitHub" }).click();
    await page.waitForURL(`${stack.app}/pages`);
    const [{ id: accountId }] = await stack.query("SELECT id FROM accounts WHERE github_id = ?", who.id);
    const key = (await (await fetch(`${stack.api}/v1/accounts/${accountId}/keys`, { method: "POST", headers: bearer(FOUNDER_KEY), body: "{}" })).json()).key;
    const made = await (await fetch(`${stack.api}/v1/artifacts`, { method: "POST", headers: bearer(key), body: JSON.stringify({ title: "Quarterly plan", html: PLAN }) })).json();
    for (const [text, id, snapshot] of [["Say what each line costs.", "costs", "Costs Hosting stays under fifteen dollars"], ["Who covers a bad week?", "risks", "Risks One person runs all of it"]]) {
      const response = await fetch(`${stack.api}/v1/artifacts/${made.artifactId}/comments`, { method: "POST", headers: bearer(key), body: JSON.stringify({ version: 1, text, anchor: { tag: "section", id, snapshot, at: { fx: 0.5, fy: 0.5 } } }) });
      expect(response.status).toBe(201);
    }

    // Arrive: the app's own bar is gone, the frame is as wide as the window and ends at its bottom edge, the window does not scroll, and the comments are closed.
    await page.goto(`${stack.app}/pages/${made.artifactId}`);
    await see(frameOf(page).locator("h1"));
    await poll(() => bubbleNumbers(frameOf(page)), [1, 2]);
    expect(await geometry(page)).toEqual({ left: 0, width: 1280, bottom: 800, window: [1280, 800], scrolls: false });
    await see(page.getByRole("heading", { name: "Quarterly plan", level: 1 }));
    await count(page.locator("li[data-thread]"), 0);
    await see(page.getByRole("button", { name: "Comments (2)" }));
    await shot(page, "desktop-comments-closed");

    // Open them: a panel beside the page, which narrows to make room.
    await openComments(page);
    await count(page.locator("li[data-thread]"), 2);
    expect(await geometry(page)).toEqual({ left: 0, width: 1280 - 360, bottom: 800, window: [1280, 800], scrolls: false });
    await shot(page, "desktop-comments-open");

    // Comment on a part: the card is in the panel, and after Save the new thread is there with its bubble.
    await page.getByRole("button", { name: "Comment", exact: true }).click();
    await see(page.locator("[data-hint]"));
    await frameOf(page).locator("#lines li").first().click();
    await see(page.locator("[data-compose]"));
    await page.locator("#compose-note").fill("Add a line for the domain renewal.");
    await page.getByRole("button", { name: "Save" }).click();
    await see(page.locator('li[data-thread="3"]').getByText("Add a line for the domain renewal."));
    await poll(() => bubbleNumbers(frameOf(page)), [1, 2, 3]);
    await see(page.getByRole("button", { name: "Comments (3)" }));

    // T-0218: Copy link says so and the notice goes away by itself (a CSS animation, no timer), and shows again on a second copy.
    await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: new URL(stack.app).origin });
    await page.getByRole("button", { name: "Copy link" }).click();
    await see(page.locator("[data-link-notice]"));
    await count(page.locator("[data-link-notice]"), 0);
    await page.getByRole("button", { name: "Copy link" }).click();
    await see(page.locator("[data-link-notice]"));
    await count(page.locator("[data-link-notice]"), 0);

    // T-0218: where the Comment button does not fit (820 wide) the bar has the Comments tag and one row, and the menu's "Add a comment" starts a comment.
    await page.setViewportSize({ width: 820, height: 800 });
    await count(page.getByRole("button", { name: "Comment", exact: true }).filter({ visible: true }), 0);
    expect(await page.locator("[data-toolbar]").evaluate((bar) => bar.getBoundingClientRect().height)).toBeLessThan(60);
    await see(page.getByRole("button", { name: "Comments (3)" }));
    await pressMenu(page, "Add a comment");
    await see(page.locator("[data-hint]"));
    await page.keyboard.press("Escape");
    await page.setViewportSize({ width: 1280, height: 800 });

    if (SHOTS) {
      const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: "light" });
      const p = await phone.newPage();
      p.setDefaultTimeout(8_000);
      await p.goto(`${stack.app}/`);
      await p.getByRole("link", { name: "Continue with GitHub" }).click();
      await p.waitForURL(`${stack.app}/pages`);
      await p.goto(`${stack.app}/pages/${made.artifactId}`);
      await see(frameOf(p).locator("h1"));
      await poll(() => bubbleNumbers(frameOf(p)), [1, 2, 3]);
      await shot(p, "phone-comments-closed");
      await openComments(p);
      await see(p.locator("li[data-thread]"));
      await shot(p, "phone-comments-open");
      await phone.close();
    }
  });

  // T-0208: a restricted page's picture is put into the page, so the frame shows it and asks the viewer for no `/i/` address.
  it("shows a restricted page's picture in the frame without a request to the viewer's /i/", async () => {
    const [{ id: accountId }] = await stack.query("SELECT id FROM accounts WHERE github_id = ?", who.id);
    const key = (await (await fetch(`${stack.api}/v1/accounts/${accountId}/keys`, { method: "POST", headers: bearer(FOUNDER_KEY), body: "{}" })).json()).key;
    const made = await (await fetch(`${stack.api}/v1/artifacts`, { method: "POST", headers: bearer(key), body: JSON.stringify({ title: "With a picture", html: PLAN }) })).json();
    expect(made.visibility).toBe("restricted");
    const added = await fetch(`${stack.api}/v1/artifacts/${made.artifactId}/images`, { method: "POST", headers: bearer(key), body: JSON.stringify({ imageBase64: ONE_PIXEL }) });
    expect(added.status).toBe(201);
    const { imageUrl } = await added.json();
    const withPicture = PLAN.replace("<section id=\"risks\">", `<img id="logo" src="${imageUrl}" width="20" height="20" alt="logo"><section id="risks">`);
    const revised = await fetch(`${stack.api}/v1/artifacts/${made.artifactId}/versions`, { method: "POST", headers: bearer(key), body: JSON.stringify({ baseVersion: 1, html: withPicture }) });
    expect(revised.status).toBe(201);
    const asked = [];
    const watch = (request) => { if (new URL(request.url()).pathname.startsWith("/i/")) asked.push(request.url()); };
    context.on("request", watch);
    await page.goto(`${stack.app}/pages/${made.artifactId}`);
    const logo = frameOf(page).locator("#logo");
    await see(logo);
    await expect.poll(() => logo.evaluate((img) => img.complete && img.naturalWidth), { timeout: 8_000 }).toBe(1);
    expect(await logo.getAttribute("src")).toMatch(/^data:image\/png;base64,/);
    context.off("request", watch);
    expect(asked).toEqual([]);
  });
});

const ONE_PIXEL = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const poll = (fn, wanted) => expect.poll(fn, { timeout: 8_000 }).toEqual(wanted);
