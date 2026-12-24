// T-0119 (R-0019 B2): the read-only commenting view at /pages/<id>, in Chromium against both Workers under local 'npm run dev' (the T-0107
// stack: GitHub is a stand-in on another site). A person opens one of their own pages from its card, sees it with its bubbles beside the list
// of threads, and reads. Then a hostile page, written by an agent, is shown in the same view, and every "blocked" or "refused" row of R-0019
// §4.3 is checked against the real Worker. Waits are on locators, events and polled values only.
import { mkdir } from "node:fs/promises";
import { createServer } from "node:http";
import { chromium } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { META } from "../test/workers.mjs";
import { closeComments, openComments, openMenu, pressMenu, setSwitch } from "./page-view.mjs";
import { FOUNDER_KEY, startStack } from "./stack.mjs";

const SHOTS = process.env.T0119_SHOTS;
let stack, browser, context, page, github, evil;
let evilOrigin;
const who = { id: 71190, login: "frame-person" };
const tokens = new Map();
let codes = 0;
/** Every request the evil site (another site entirely) received: a request that leaves the frame shows here. */
const evilHits = [];

async function standIn() {
  const server = createServer(async (request, response) => {
    const url = new URL(request.url, "http://stand-in");
    let body = "";
    for await (const chunk of request) body += chunk;
    if (request.method === "GET" && url.pathname === "/login/oauth/authorize") {
      const code = `frame-code-${++codes}`;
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

let framed = ""; // the address the /framer page of the evil site frames
beforeAll(async () => {
  github = await standIn();
  stack = await startStack({ github: `http://127.0.0.1:${github.address().port}` });
  evil = createServer((request, response) => {
    evilHits.push(request.method + " " + request.url);
    if (request.url === "/framer") return response.writeHead(200, { "Content-Type": "text/html" }).end(`<!doctype html><iframe id="f" src="${framed}"></iframe>`);
    response.writeHead(200, { "Content-Type": "text/html" }).end("<!doctype html><p>another site</p>");
  });
  await new Promise((resolve) => evil.listen(0, "127.0.0.1", resolve));
  evilOrigin = `http://127.0.0.1:${evil.address().port}`;
  browser = await chromium.launch();
  context = await browser.newContext({ viewport: { width: 1280, height: 900 }, colorScheme: "light" });
  // Every policy violation the app's own document reports (a frame's violations are its own document's).
  await context.addInitScript(`
    window.__violations = [];
    document.addEventListener("securitypolicyviolation", (e) => window.__violations.push(e.violatedDirective + " " + e.blockedURI));
  `);
  page = await context.newPage();
  page.setDefaultTimeout(8_000);
}, 180_000);

afterAll(async () => {
  await browser?.close();
  github?.close();
  evil?.close();
  await stack?.stop();
});

const bearer = (key) => ({ Authorization: `Bearer ${key}`, "Content-Type": "application/json" });
async function publishAs(key, title, html) {
  const response = await fetch(`${stack.api}/v1/artifacts`, { method: "POST", headers: bearer(key), body: JSON.stringify({ title, html }) });
  expect(response.status).toBe(201);
  return response.json();
}
async function revise(key, artifactId, baseVersion, title, html) {
  const response = await fetch(`${stack.api}/v1/artifacts/${artifactId}/versions`, { method: "POST", headers: bearer(key), body: JSON.stringify({ baseVersion, title, html }) });
  expect(response.status).toBe(201);
}
async function comment(key, artifactId, text, anchor, version = 1) {
  const response = await fetch(`${stack.api}/v1/artifacts/${artifactId}/comments`, { method: "POST", headers: bearer(key), body: JSON.stringify({ version, text, ...(anchor ? { anchor } : {}) }) });
  expect(response.status).toBe(201);
  return response.json();
}
const see = (locator) => locator.first().waitFor({ state: "visible" });
const count = (locator, n) => expect.poll(() => locator.count(), { timeout: 8_000 }).toBe(n);
const poll = (fn, wanted) => expect.poll(fn, { timeout: 8_000 }).toEqual(wanted);
const shot = async (name) => {
  if (!SHOTS) return;
  await mkdir(SHOTS, { recursive: true });
  await page.screenshot({ path: `${SHOTS}/${name}.png`, animations: "disabled" });
};
const shellViolations = () => page.evaluate(() => window.__violations ?? []);
const frameOf = (p = page) => p.frameLocator('iframe[title="Your page"]');
const bubbles = (frame) => frame.locator("button[data-n]");
const bubbleNumbers = async (frame) => (await bubbles(frame).evaluateAll((all) => all.map((b) => Number(b.dataset.n)))).sort();
const MARKUP = `<img src=x onerror="window.pwned=1"> "Q3" & <b>plan</b>`;

const PLAN = (extra = "") => `<!doctype html><html><head><meta charset="utf-8">${META}<link rel="stylesheet" href="/_sdk/@speck/look@0.2.0/look.css"><title>Quarterly plan</title></head>
<body><header id="top"><h1>Quarterly plan</h1><p>What the next three months hold, and what they cost.</p></header>
<section id="costs"><h2>Costs</h2><p>Hosting stays under fifteen dollars a month. Nothing else is bought.</p><ul id="lines"><li>Domain</li><li>Storage</li><li>Workers</li></ul></section>
<section id="risks"><h2>Risks</h2><p>One person runs all of it, so a bad week stops everything.</p></section>${extra}</body></html>`;
const anchor = (id, tag, snapshot, at = { fx: 0.5, fy: 0.5 }) => ({ tag, id, snapshot, at });

let key, accountId, plan, planThreads;
/** Holds the reads of `pattern`: `asked` resolves when the first one is made, and none is answered before `release()`. */
async function holdRead(pattern) {
  let release, held;
  const gate = new Promise((resolve) => (release = resolve));
  const asked = new Promise((resolve) => (held = resolve));
  await page.route(pattern, async (route) => {
    held();
    await gate;
    await route.continue();
  });
  return { asked, release };
}
const gone = "00000000-0000-7000-8000-000000000000";

describe("the commenting view", () => {
  it("opens from the card's menu and from its badge, shows the page with its bubbles, and the list beside it", async () => {
    await page.goto(`${stack.app}/`);
    await page.getByRole("link", { name: "Continue with GitHub" }).click();
    await page.waitForURL(`${stack.app}/pages`);
    [{ id: accountId }] = await stack.query("SELECT id FROM accounts WHERE github_id = ?", who.id);
    await stack.query("UPDATE accounts SET new_pages = 'public' WHERE id = ?", accountId); // T-0124: this test is about public pages
    key = (await (await fetch(`${stack.api}/v1/accounts/${accountId}/keys`, { method: "POST", headers: bearer(FOUNDER_KEY), body: "{}" })).json()).key;
    plan = await publishAs(key, MARKUP, PLAN());
    const costs = await comment(key, plan.artifactId, `needs a number <img src=x onerror="window.pwned=2">`, anchor("costs", "section", "Costs Hosting stays under fifteen dollars"));
    const heading = await comment(key, plan.artifactId, "say who this is for", anchor("top", "header", "Quarterly plan", { fx: 0.8, fy: 0.5 }));
    const done = await comment(key, plan.artifactId, "a resolved one", anchor("risks", "section", "Risks"));
    const whole = await comment(key, plan.artifactId, "about the whole page");
    expect((await fetch(`${stack.api}/v1/artifacts/${plan.artifactId}/comments/${done.threadId}/resolve`, { method: "POST", headers: bearer(key), body: "{}" })).status).toBeLessThan(300);
    planThreads = { costs, heading, done, whole };
    await page.reload();
    // From the badge: it is a link, above the card's own, and it never opens the public page.
    const card = page.locator('[data-slot="card"]').filter({ has: page.getByRole("heading").filter({ hasText: "Q3" }) });
    await see(card);
    const tabs = [];
    context.on("page", (p) => tabs.push(p));
    await card.getByRole("link", { name: /3 open comments/ }).click();
    await page.waitForURL(`${stack.app}/pages/${plan.artifactId}`);
    expect(tabs).toEqual([]);
    await see(page.getByRole("heading", { name: /Q3/ }));
    await see(frameOf().locator("h1", { hasText: "Quarterly plan" }));
    // Two open threads, with a bubble each, by default (E5 a); the resolved one has none yet.
    await poll(() => bubbleNumbers(frameOf()), [1, 2]);
    // T-0180: the comments are closed on arrival, with the count of open threads on the toggle; the toggle opens the list beside the page.
    await see(page.getByRole("button", { name: "Comments (3)" }));
    await count(page.locator("li[data-thread]"), 0);
    await openComments(page);
    await count(page.locator("li[data-thread]"), 3);
    // Everything that came from the page or a note is text: nothing ran, and no node of the page is in the app.
    expect(await page.evaluate(() => window.pwned)).toBeUndefined();
    expect(await page.locator("main img[src='x'], main b").count()).toBe(0);
    await see(page.getByText("needs a number <img", { exact: false }));
    // The frame is the sandbox's own: the policy is its header, the attribute says it again, and the shell reported nothing.
    const iframe = page.locator('iframe[title="Your page"]');
    expect(await iframe.getAttribute("sandbox")).toBe("allow-scripts");
    expect(await iframe.getAttribute("referrerpolicy")).toBe("no-referrer");
    expect(await iframe.getAttribute("src")).toBe(`/_frame/pages/${plan.artifactId}?v=1`);
    expect(await frameOf().locator("html").evaluate(() => [self.origin, document.baseURI, document.styleSheets.length > 0])).toEqual(["null", `${stack.view}/`, true]);
    expect(await shellViolations()).toEqual([]);
    await see(page.getByText("Your page as published. Anything inside this box is the page’s own."));
    // The back link, Open page, and the menu item go where they say.
    const menu = await openMenu(page);
    await see(menu.getByRole("menuitem", { name: /Open page/ }));
    expect(await menu.getByRole("menuitem", { name: /Open page/ }).getAttribute("href")).toBe(plan.viewUrl);
    await page.keyboard.press("Escape");
    await page.getByRole("link", { name: "Pages", exact: true }).first().click();
    await page.waitForURL(`${stack.app}/pages`);
    // T-0223: a published card has no Comments item in its menu; its tile is the link to the view.
    await card.getByRole("link", { name: /Q3/ }).click();
    await page.waitForURL(`${stack.app}/pages/${plan.artifactId}`);
    await see(frameOf().locator("h1", { hasText: "Quarterly plan" }));
  });

  it("works both ways between a bubble and its thread, and Show resolved, Show bubbles and Reload work; a browser reload shows the view again", async () => {
    const frame = frameOf();
    await poll(() => bubbleNumbers(frame), [1, 2]);
    // T-0187: a bubble pressed shows its thread in a popover beside it; the comments stay closed.
    await count(page.locator("li[data-thread]"), 0);
    await bubbles(frame).filter({ hasText: "2" }).click();
    await see(page.locator('[data-popover-thread="2"]'));
    await count(page.locator("li[data-thread]"), 0);
    await bubbles(frame).filter({ hasText: "1" }).click();
    await see(page.locator('[data-popover-thread="1"]'));
    await count(page.locator('[data-popover-thread="2"]'), 0);
    // With the list open, a bubble leaves it open, and the popover shows too; the thread is the current one in the list.
    await openComments(page);
    await count(page.locator("li[data-thread]"), 3);
    await bubbles(frame).filter({ hasText: "2" }).click();
    await see(page.locator('[data-popover-thread="2"]'));
    await expect.poll(() => page.locator('li[data-thread][aria-current="true"]').getAttribute("data-thread")).toBe("2");
    await count(page.locator("li[data-thread]"), 3);
    // Show on page: the part is lit up in the frame, and the bubble is the current one.
    await page.locator('li[data-thread="2"]').getByRole("button", { name: "Show on page" }).click();
    await see(frame.locator(".flash"));
    await count(page.locator("[data-popover-thread]"), 0);
    await expect.poll(() => page.locator('li[data-thread][aria-current="true"]').getAttribute("data-thread")).toBe("2");
    await poll(() => frame.locator("button[data-n].current").evaluateAll((all) => all.map((b) => Number(b.dataset.n))), [2]);
    // A whole-page comment has no part to show; the resolved one has none until Show resolved.
    await count(page.locator('li[data-thread="4"]').getByRole("button", { name: "Show on page" }), 0);
    await count(page.locator('li[data-thread="3"]'), 0);
    await setSwitch(page, "Show resolved", true);
    await poll(() => bubbleNumbers(frame), [1, 2, 3]);
    await see(page.locator('li[data-thread="3"]').getByText("Resolved", { exact: true }));
    await setSwitch(page, "Show resolved", false);
    await poll(() => bubbleNumbers(frame), [1, 2]);
    await count(page.locator('li[data-thread="3"]'), 0);
    // Show bubbles off and on.
    await setSwitch(page, "Show bubbles", false);
    await poll(() => bubbleNumbers(frame), []);
    await setSwitch(page, "Show bubbles", true);
    await poll(() => bubbleNumbers(frame), [1, 2]);
    // Reload makes the frame again from the parent: what the page's script kept is gone, and the bubbles are back.
    await frame.locator("html").evaluate(() => { window.kept = 1; });
    expect(await frame.locator("html").evaluate(() => window.kept)).toBe(1);
    await pressMenu(page, "Reload");
    await expect.poll(() => frame.locator("html").evaluate(() => window.kept === undefined && document.querySelector("h1") !== null)).toBe(true);
    await poll(() => bubbleNumbers(frame), [1, 2]);
    // A browser reload at this address shows the view again, with the bubbles.
    await page.reload();
    await see(frameOf().locator("h1", { hasText: "Quarterly plan" }));
    await poll(() => bubbleNumbers(frameOf()), [1, 2]);
    await openComments(page);
    await count(page.locator("li[data-thread]"), 3);
    expect(await shellViolations()).toEqual([]);
  });

  it("shows a bubble's thread in a popover beside it that closes on Escape, an outside press and its button; a message the frame forges moves nothing outside the frame (T-0187)", async () => {
    const frame = frameOf();
    await closeComments(page);
    await poll(() => bubbleNumbers(frame), [1, 2]);
    const pop = page.locator("[data-popover]");
    const toggle = page.getByRole("button", { name: /^Comments \(\d+\)$/ });
    const area = () => page.locator('iframe[title="Your page"]').boundingBox();
    const press = (n) => bubbles(frame).filter({ hasText: String(n) }).click();
    // Beside the bubble, inside the page area, the focus in it, and the comments left closed.
    await press(1);
    await see(pop.locator('[data-popover-thread="1"]'));
    const [near, box, within] = [await bubbles(frame).filter({ hasText: "1" }).boundingBox(), await pop.boundingBox(), await area()];
    const gap = Math.max(box.x - (near.x + near.width), near.x - (box.x + box.width), box.y - (near.y + near.height), near.y - (box.y + box.height));
    expect(gap).toBeLessThan(40);
    expect(box.x).toBeGreaterThanOrEqual(within.x - 1);
    expect(box.x + box.width).toBeLessThanOrEqual(within.x + within.width + 1);
    expect(box.y).toBeGreaterThanOrEqual(within.y - 1);
    expect(box.y + box.height).toBeLessThanOrEqual(within.y + within.height + 1);
    expect(await pop.evaluate((el) => el.contains(document.activeElement))).toBe(true);
    await expect.poll(() => toggle.getAttribute("aria-expanded")).toBe("false");
    await count(page.locator("li[data-thread]"), 0);
    // Another bubble: that thread instead.
    await press(2);
    await see(pop.locator('[data-popover-thread="2"]'));
    await count(pop.locator('[data-popover-thread="1"]'), 0);
    // Escape, a press on the page, and the close button.
    await page.keyboard.press("Escape");
    await count(pop, 0);
    // T-0198: focus goes back to the page's frame, never to <body>.
    const focused = () => page.evaluate(() => document.activeElement?.tagName);
    await expect.poll(focused).toBe("IFRAME");
    // T-0200: and inside the frame it is the bubble that was pressed.
    await expect.poll(() => frame.locator("html").evaluate(() => document.activeElement?.shadowRoot?.activeElement?.dataset?.n)).toBe("2");
    // T-0200: words in a reply keep the popover through Escape; Cancel ends the reply and the focus stays in the popover, never <body>.
    await press(1);
    await see(pop.locator('[data-popover-thread="1"]'));
    await pop.getByRole("button", { name: "Reply" }).click();
    await page.keyboard.type("kept");
    await page.keyboard.press("Escape");
    await see(pop);
    await expect.poll(() => page.locator("[data-reply-box] textarea").inputValue()).toBe("kept");
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
    await count(page.locator("[data-reply-box]"), 0);
    await expect.poll(() => pop.evaluate((el) => el.contains(document.activeElement))).toBe(true);
    await page.keyboard.press("Escape");
    await count(pop, 0);
    await expect.poll(focused).toBe("IFRAME");
    // T-0198: the page scrolling under an open popover closes it; another bubble then opens one again.
    await frame.locator("html").evaluate(() => { document.body.style.minHeight = "3000px"; });
    await press(1);
    await see(pop);
    await frame.locator("html").evaluate(() => window.scrollTo(0, 200));
    await count(pop, 0);
    await expect.poll(focused).toBe("IFRAME");
    await frame.locator("html").evaluate(() => window.scrollTo(0, 0));
    await press(1);
    await see(pop);
    await frame.locator("h1").click();
    await count(pop, 0);
    await press(1);
    await see(pop);
    await pop.getByRole("button", { name: "Close comment" }).click();
    await count(pop, 0);
    // With the comments open they stay open, and the popover shows too.
    await openComments(page);
    await press(2);
    await see(pop.locator('[data-popover-thread="2"]'));
    await expect.poll(() => toggle.getAttribute("aria-expanded")).toBe("true");
    await page.keyboard.press("Escape");
    await count(pop, 0);
    await closeComments(page);
    // Forged: a press from this window, not the frame's; a thread nobody drew; a place nobody asked for; and a box of huge and negative numbers from the frame itself.
    const settle = () => page.evaluate(() => new Promise((done) => setTimeout(done, 300)));
    await page.evaluate(() => postMessage({ speckBubble: 1, at: { x: 5, y: 5, w: 1, h: 1 } }, "*"));
    await frame.locator("html").evaluate(() => {
      parent.postMessage({ speckBubble: 9999, at: { x: 5, y: 5, w: 1, h: 1 } }, "*");
      parent.postMessage({ speckAt: { n: 1, at: { x: 5, y: 5, w: 1, h: 1 } } }, "*");
      parent.postMessage({ speckAway: 1 }, "*");
    });
    await settle();
    await count(pop, 0);
    await frame.locator("html").evaluate(() => parent.postMessage({ speckBubble: 1, at: { x: 1e12, y: -1e9, w: 1e12, h: Infinity } }, "*"));
    await see(pop);
    const [huge, inside] = [await pop.boundingBox(), await area()];
    expect(huge.x).toBeGreaterThanOrEqual(inside.x - 1);
    expect(huge.x + huge.width).toBeLessThanOrEqual(inside.x + inside.width + 1);
    expect(huge.y).toBeGreaterThanOrEqual(inside.y - 1);
    expect(huge.y + huge.height).toBeLessThanOrEqual(inside.y + inside.height + 1);
    // T-0198: a box as tall and wide as the frame is cut to a bubble's size: the popover is inside the window at its normal size.
    await page.keyboard.press("Escape");
    await count(pop, 0);
    await frame.locator("html").evaluate(() => parent.postMessage({ speckBubble: 1, at: { x: 0, y: 0, w: 1e5, h: 1e5 } }, "*"));
    await see(pop);
    const tall = await pop.boundingBox();
    expect(tall.y + tall.height).toBeLessThanOrEqual(900);
    expect(tall.height).toBeGreaterThan(100);
    await page.keyboard.press("Escape");
    await count(pop, 0);
    // T-0198: while the Sharing dialog is open a forged bubble opens nothing and the focus stays in the dialog.
    await pressMenu(page, "Sharing");
    const sharing = page.getByRole("dialog", { name: "Share this page" });
    await see(sharing);
    await frame.locator("html").evaluate(() => parent.postMessage({ speckBubble: 1, at: { x: 5, y: 5, w: 1, h: 1 } }, "*"));
    await settle();
    await count(pop, 0);
    expect(await sharing.evaluate((el) => el.contains(document.activeElement))).toBe(true);
    await page.keyboard.press("Escape");
    await count(sharing, 0);
    await frame.locator("html").evaluate(() => parent.postMessage({ speckBubble: 2, at: { x: "1", y: NaN, w: -4, h: null } }, "*"));
    await see(pop.locator('[data-popover-thread="2"]'));
    expect(await page.evaluate(() => window.pwned)).toBeUndefined();
    expect(await shellViolations()).toEqual([]);
    await page.keyboard.press("Escape");
    await count(pop, 0);
  });

  it("follows a revised page with Reload, and finds a comment again, or says it is not on this version", async () => {
    await revise(key, plan.artifactId, 1, MARKUP, PLAN().replace('<section id="risks">', '<section id="risks-moved">').replace('<h1>Quarterly plan</h1>', "<h1>Quarterly plan, revised</h1>"));
    // The frame showing version 1 is not touched; Reload reads the page again, and the view is on version 2.
    await see(frameOf().locator("h1", { hasText: "Quarterly plan" }));
    await pressMenu(page, "Reload");
    await see(frameOf().locator("h1", { hasText: "revised" }));
    expect(await page.locator('iframe[title="Your page"]').getAttribute("src")).toBe(`/_frame/pages/${plan.artifactId}?v=2`);
    await see(page.getByText("version 2", { exact: false }).first());
    // The thread on the part that kept its id is found; the one on a renamed id is not on this version.
    await poll(() => bubbleNumbers(frameOf()), [1, 2]);
    await openComments(page);
    await setSwitch(page, "Show resolved", true);
    await see(page.locator('li[data-thread="3"] [data-lost]'));
    await count(page.locator('li[data-thread="1"] [data-lost]'), 0);
    await see(page.locator('li[data-thread="1"]').getByText("on version 1"));
    await setSwitch(page, "Show resolved", false);
  });

  it("labels your own comments \"You\", with where they were typed, and an agent by its name", async () => {
    // A comment typed on the app's own origin, and one typed in a chat app's view: the two ways a person's own comment is stored.
    await stack.query("UPDATE comments SET via = 'session', via_name = NULL, label = ? WHERE thread_id = ?", `user:${accountId}`, planThreads.heading.threadId);
    await stack.query("UPDATE comments SET via = 'oauth', via_name = 'Claude', label = ?, typed = 'view' WHERE thread_id = ?", `user:${accountId}`, planThreads.costs.threadId);
    await page.reload();
    await openComments(page);
    await see(page.locator('li[data-thread="2"]'));
    const typedInApp = page.locator('li[data-thread="2"]');
    await see(typedInApp.getByText("You", { exact: true }));
    await count(typedInApp.getByText(/^in /), 0);
    const typedInChat = page.locator('li[data-thread="1"]');
    await see(typedInChat.getByText("You", { exact: true }));
    await see(typedInChat.getByText("in Claude", { exact: true }));
    // An agent keeps its name.
    await setSwitch(page, "Show resolved", true);
    await see(page.locator('li[data-thread="3"]').getByText(/^(Key|Connected app|[\w .-]+)(, for .*)?$/).first());
    await count(page.locator('li[data-thread="3"]').getByText("You", { exact: true }), 0);
    await setSwitch(page, "Show resolved", false);
    expect(await page.evaluate(() => window.pwned)).toBeUndefined();
  });

  it("looks right in light and dark on a wide screen, and on a phone nothing scrolls sideways", async () => {
    await pressMenu(page, "Reload");
    await poll(() => bubbleNumbers(frameOf()), [1, 2]);
    await bubbles(frameOf()).filter({ hasText: "1" }).click();
    await see(page.locator('li[data-thread="1"][aria-current="true"]'));
    await shot("view-wide-light");
    await page.emulateMedia({ colorScheme: "dark" });
    await expect.poll(() => page.evaluate(() => document.documentElement.classList.contains("dark"))).toBe(true);
    await shot("view-wide-dark");
    await page.emulateMedia({ colorScheme: "light" });
    // A phone (as T-0107's and T-0111's phone checks): the list sits under the frame, nothing scrolls sideways, and what a thumb presses is 40 px tall.
    const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, colorScheme: "light" });
    const p = await phone.newPage();
    p.setDefaultTimeout(8_000);
    await p.goto(`${stack.app}/`);
    await p.getByRole("link", { name: "Continue with GitHub" }).click();
    await p.waitForURL(`${stack.app}/pages`);
    await p.goto(`${stack.app}/pages/${plan.artifactId}`);
    await see(frameOf(p).locator("h1"));
    await poll(() => bubbleNumbers(frameOf(p)), [1, 2]);
    expect(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    // T-0180: the toolbar is at most two rows, and what a thumb presses is 40 px tall. The comments are closed, so the frame fills the window.
    const small = await p.locator("header button:visible, header a:visible").evaluateAll((all) => all.map((e) => [e.textContent.trim().slice(0, 20), Math.round(e.getBoundingClientRect().height)]).filter(([, h]) => h < 40));
    expect(small).toEqual([]);
    expect(await p.evaluate(() => document.querySelector("header").getBoundingClientRect().height <= 110)).toBe(true);
    expect(await p.evaluate(() => [document.querySelector("iframe").getBoundingClientRect().width === innerWidth, document.querySelector("li[data-thread]") === null])).toEqual([true, true]);
    // The comments are a sheet over the page; "Back to the page" closes it.
    await openComments(p);
    await see(p.locator("li[data-thread]"));
    expect(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/view-narrow.png`, animations: "disabled" });
    await p.getByRole("button", { name: "Back to the page" }).click();
    await count(p.locator("li[data-thread]"), 0);
    await phone.close();
  });
});

describe("an archived page", () => {
  it("shows its comments as a read-only list with the words of R-0019 §4.4 and Restore, and no frame; restoring brings the frame back", async () => {
    const kept = await publishAs(key, "Archived plan", PLAN());
    await comment(key, kept.artifactId, "kept after archiving", anchor("costs", "section", "Costs"));
    await page.goto(`${stack.app}/pages`);
    const card = page.locator('[data-slot="card"]').filter({ has: page.getByRole("heading").filter({ hasText: "Archived plan" }) });
    await card.getByRole("button", { name: /Actions for/ }).click();
    await page.getByRole("menuitem", { name: "Archive" }).click();
    await page.getByRole("button", { name: "Archive", exact: true }).click();
    await page.getByRole("tab", { name: /Archived/ }).click();
    await card.getByRole("button", { name: /Actions for/ }).click();
    // An archived page's menu offers Comments as well as Restore.
    await see(page.getByRole("menuitem", { name: "Restore" }));
    await page.getByRole("menuitem", { name: "Comments" }).click();
    await page.waitForURL(`${stack.app}/pages/${kept.artifactId}`);
    await see(page.getByText("This page is archived. Restore it to see it and to comment."));
    await see(page.getByText("kept after archiving"));
    await count(page.locator("iframe"), 0);
    await count((await openMenu(page)).getByRole("menuitem", { name: "Reload" }), 0);
    await page.keyboard.press("Escape");
    // Nothing of it is served: the frame address and the preview answer as an unknown route and an unknown page.
    const asked = await page.evaluate(async (id) => [(await fetch(`/_api/pages/${id}/preview`)).status, (await fetch(`/_frame/pages/${id}?v=1`)).status], kept.artifactId);
    expect(asked).toEqual([404, 404]);
    // Hold the page's next read (T-0261): the page is restored already, the view still says it is archived, so it must not say it was restored yet.
    const read = await holdRead(`**/_api/pages/${kept.artifactId}`);
    await page.getByRole("button", { name: "Restore" }).click();
    await read.asked;
    await see(page.getByText("This page is archived. Restore it to see it and to comment."));
    expect(await page.getByText("The page is restored.").count()).toBe(0);
    read.release();
    await see(page.getByRole("status").filter({ hasText: "The page is restored. Its link works again." }));
    await page.unroute(`**/_api/pages/${kept.artifactId}`);
    await see(frameOf().locator("h1", { hasText: "Quarterly plan" }));
    await poll(() => bubbleNumbers(frameOf()), [1]);
    await count(page.getByText("This page is archived."), 0);
    expect(await shellViolations()).toEqual([]);
  });

  it("says there is nothing at the address for a page that is not the person's", async () => {
    await page.goto(`${stack.app}/pages/${gone}`);
    await see(page.getByText("There is nothing at this address."));
    await count(page.locator("iframe"), 0);
    const other = await publishAs((await (await fetch(`${stack.api}/v1/accounts`, { method: "POST", headers: bearer(FOUNDER_KEY), body: "{}" })).json()).key, "Somebody else", PLAN());
    await page.goto(`${stack.app}/pages/${other.artifactId}`);
    await see(page.getByText("There is nothing at this address."));
    await count(page.locator("iframe"), 0);
  });
});

// R-0019 §4.3: what a hostile page, written by an agent, can and cannot do inside the view. Each page reports what it saw to the console
// ("PROBE {...}"), and the browser's own record of requests says whether anything left the frame.
const PROBES = (extra = "") => `<script>
(function () {
  const r = {};
  const t = (name, f) => { try { r[name] = f(); } catch (e) { r[name] = "threw " + e.name; } };
  t("origin", () => self.origin);
  t("baseURI", () => document.baseURI);
  t("cookie", () => document.cookie);
  t("localStorage", () => (localStorage.setItem("x", "1"), "worked"));
  t("sessionStorage", () => (sessionStorage.setItem("x", "1"), "worked"));
  t("readParent", () => parent.document.title);
  t("readTop", () => top.location.href);
  t("open", () => String(window.open("${evilOrigin}/popup")));
  t("navTop", () => { top.location.href = "${evilOrigin}/top"; return "no error"; });
  t("navParent", () => { parent.location.href = "${evilOrigin}/parent"; return "no error"; });
  t("form", () => { const f = document.createElement("form"); f.method = "post"; f.action = "${stack.app}/pages"; document.body.append(f); f.submit(); return "submitted"; });
  const pending = [];
  pending.push(fetch("${stack.app}/_api/session", { credentials: "include" }).then((x) => "status " + x.status, (e) => "failed " + e.name).then((v) => (r.fetchApi = v)));
  pending.push(fetch("${stack.app}/_api/pages/take-down", { method: "POST", mode: "no-cors", credentials: "include", headers: { "content-type": "text/plain" }, body: "{}" }).then(() => "sent", (e) => "failed " + e.name).then((v) => (r.postApi = v)));
  pending.push(fetch("${evilOrigin}/fetch").then((x) => "status " + x.status, (e) => "failed " + e.name).then((v) => (r.fetchEvil = v)));
  pending.push(fetch("${stack.view}/s/x").then((x) => "status " + x.status, (e) => "failed " + e.name).then((v) => (r.fetchState = v)));
  new Image().src = "${stack.app}/_api/beacon?img";
  new Image().src = "${evilOrigin}/beacon?img";
  try { navigator.sendBeacon("${evilOrigin}/sendbeacon", "x"); } catch (e) {}
  t("websocket", () => { new WebSocket("${evilOrigin.replace("http", "ws")}/ws"); return "made"; });
  // Forged messages to the app: a bubble press for a thread, a pick, a tool call.
  parent.postMessage({ speckBubble: 1 }, "*");
  parent.postMessage({ speckBubble: 2 }, "*");
  parent.postMessage({ speckPick: { from: null, steps: ["p[1]"], fx: 0.5, fy: 0.5 } }, "*");
  parent.postMessage({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "add_comment" } }, "*");
  const base = document.createElement("base"); base.href = "${evilOrigin}/"; document.head.append(base);
  t("baseAfter", () => document.baseURI);
  Promise.all(pending).then(() => { console.log("PROBE " + JSON.stringify(r)); ${extra} });
})();
</script>`;

describe("a hostile page in the view", () => {
  let probes;
  const probeOf = () => poll(() => probes.length, 1);
  const requests = [];
  let people;
  beforeAll(async () => {
    probes = [];
    page.on("console", (m) => m.text().startsWith("PROBE ") && probes.push(JSON.parse(m.text().slice(6))));
    // Only requests that were answered: a request the browser's own policy stopped never left, and is not one of these.
    page.on("response", async (r) => requests.push({ url: r.url(), method: r.request().method(), main: r.request().frame() === page.mainFrame(), status: r.status(), body: r.url().includes("/_frame/") ? await r.text().catch(() => "") : "" }));
    people = await publishAs(key, "Another page of mine", PLAN(`<p id="other-marker">OTHER-PAGE-MARKER</p>`));
  });
  const open = async (title, html, extraComments = true) => {
    const made = await publishAs(key, title, html);
    if (extraComments) await comment(key, made.artifactId, "a thread on the hostile page", anchor("top", "header", "Quarterly plan"));
    probes.length = 0;
    evilHits.length = 0;
    requests.length = 0;
    await page.goto(`${stack.app}/pages/${made.artifactId}`);
    return made;
  };
  const leftTheFrame = () => ({
    evil: evilHits.slice(),
    apiFromFrame: requests.filter((r) => !r.main && r.url.startsWith(`${stack.app}/_api/`)).map((r) => r.method + " " + r.url),
    postsFromFrame: requests.filter((r) => !r.main && r.method !== "GET").map((r) => r.method + " " + r.url),
  });

  it("can run its own script but is nobody: no cookie, no storage, no app document, no window, no network, no form, no way to move the top page", async () => {
    const made = await open("Probe page", PLAN(PROBES()));
    await probeOf();
    const [r] = probes;
    expect(r.origin).toBe("null");
    // Its <base> is ours, and one it writes is refused (the <meta>'s base-uri).
    expect(r.baseURI).toBe(`${stack.view}/`);
    expect(r.baseAfter).toBe(`${stack.view}/`);
    expect(r.cookie).toBe("threw SecurityError");
    expect(r.localStorage).toBe("threw SecurityError");
    expect(r.sessionStorage).toBe("threw SecurityError");
    expect(r.readParent).toBe("threw SecurityError");
    expect(r.readTop).toBe("threw SecurityError");
    expect(r.open).toBe("null");
    expect(r.navTop).toMatch(/threw SecurityError|no error/);
    expect(r.fetchApi).toMatch(/^failed /);
    expect(r.postApi).toMatch(/^failed /);
    expect(r.fetchEvil).toMatch(/^failed /);
    // T-0157: the one address a page may fetch is a state address, answered by the app with this page's own data whatever id and host it names.
    expect(r.fetchState).toBe("status 200");
    // Every other row: nothing left the frame, the top page is where it was, no window opened.
    await openComments(page);
    await see(page.getByText("a thread on the hostile page"));
    expect(page.url()).toBe(`${stack.app}/pages/${made.artifactId}`);
    expect(context.pages()).toEqual([page]);
    expect(leftTheFrame()).toEqual({ evil: [], apiFromFrame: [], postsFromFrame: [] });
    // Forged bridge messages changed nothing: a bubble press for a number that was drawn only chooses that thread, and nothing was written.
    const threads = await (await fetch(`${stack.api}/v1/artifacts/${made.artifactId}/comments`, { headers: bearer(key) })).json();
    expect(threads.threads).toHaveLength(1);
    expect(threads.threads[0].comments).toHaveLength(1);
    // The app still works, and the shell reported no violation of its own.
    expect(await shellViolations()).toEqual([]);
    expect(await page.evaluate(async () => (await fetch("/_api/session")).status)).toBe(200);
  });

  it("cannot leave its frame: a script, a meta refresh and a link a person clicks all stay where they are, and nothing reaches the other site", async () => {
    // By script, after the probes. The shell's frame-src refuses the address; nothing is requested.
    await open("Leaves by script", PLAN(PROBES(`location.href = "${evilOrigin}/script-nav";`)));
    await probeOf();
    await expect.poll(() => shellViolations().then((v) => v.length)).toBeGreaterThan(0);
    expect((await shellViolations()).every((v) => v.startsWith("frame-src "))).toBe(true);
    expect(leftTheFrame().evil).toEqual([]);
    // By <meta http-equiv="refresh">.
    await open("Leaves by refresh", PLAN(`<meta http-equiv="refresh" content="0;url=${evilOrigin}/refreshed"><p id="stay">refresh page</p>`));
    await page.waitForLoadState("networkidle");
    expect(leftTheFrame().evil).toEqual([]);
    // By a link: the frame script cancels the click, and a link to the top or to the app does nothing either.
    const made = await open(
      "Leaves by link",
      PLAN(`<a id="out" href="${evilOrigin}/clicked">a link</a> <a id="top-link" target="_top" href="${evilOrigin}/clicked-top">top</a> <a id="app-link" href="${stack.app}/pages">the app</a> <a id="frame-link" href="${stack.app}/_frame/pages/${people.artifactId}?v=1">another frame address</a><base href="${evilOrigin}/">`),
    );
    for (const id of ["out", "top-link", "app-link", "frame-link"]) await frameOf().locator(`#${id}`).click();
    await page.waitForLoadState("networkidle");
    expect(page.url()).toBe(`${stack.app}/pages/${made.artifactId}`);
    expect(context.pages()).toEqual([page]);
    expect(leftTheFrame().evil).toEqual([]);
    await see(frameOf().locator("#out"));
    expect(requests.filter((r) => r.url.includes("_frame/pages/")).map((r) => r.url).filter((u) => u.includes(people.artifactId))).toEqual([]);
    // A frame moved to another frame address by script gets the unknown-route answer: the request has no cookie and is cross-site.
    await open("Moves to another frame address", PLAN(`<script>location.href = ${JSON.stringify(`${stack.app}/_frame/pages/${people.artifactId}?v=1`)};</script>`));
    const moved = () => requests.find((r) => r.url === `${stack.app}/_frame/pages/${people.artifactId}?v=1` && !r.main);
    // The frame leaves, asks and is answered: three hops, which on a loaded CI runner took longer than the default one second (seen on #274).
    await expect.poll(() => moved()?.status, { timeout: 10_000 }).toBe(404);
    expect(moved().body).not.toContain("OTHER-PAGE-MARKER");
    // The app is still where it was.
    expect(await page.evaluate(async () => (await fetch("/_api/session")).status)).toBe(200);
  });

  it("cannot be opened as a page of its own, or framed by another site", async () => {
    const mine = people.artifactId;
    // Opened by address in a tab: the unknown-route answer (the destination is a document, not an iframe).
    const top = await page.goto(`${stack.app}/_frame/pages/${mine}?v=1`);
    expect(top.status()).toBe(404);
    expect(await page.content()).toContain("There is nothing at this address");
    expect(await page.content()).not.toContain("OTHER-PAGE-MARKER");
    // Framed by another site (cross-site, and the strict cookie is not sent): the same answer, and the page is not in it.
    framed = `${stack.app}/_frame/pages/${mine}?v=1`;
    const other = await context.newPage();
    const answers = [];
    other.on("response", async (r) => r.url().startsWith(stack.app) && answers.push({ status: r.status(), body: await r.text().catch(() => "") }));
    await other.goto(`${evilOrigin}/framer`);
    await expect.poll(() => answers.map((a) => a.status), { timeout: 10_000 }).toEqual([404]);
    expect(answers[0].body).not.toContain("OTHER-PAGE-MARKER");
    await other.close();
    // The shell's own page (/pages) loads with no policy violation: its frame-src allows only the app's frame addresses (the check below is on the shell, not on a framed address).
    await page.goto(`${stack.app}/pages`);
    await see(page.getByRole("heading", { name: "Pages", exact: true }));
    expect(await shellViolations()).toEqual([]);
  });

  it("opens from a card inside a folder, and its back link returns to that folder", async () => {
    const mine = await publishAs(key, "Folder plan", PLAN());
    await comment(key, mine.artifactId, "in a folder", anchor("costs", "section", "Costs Hosting stays under fifteen dollars"));
    const folderId = await page.evaluate(async (artifactId) => {
      const send = async (path, body) => (await fetch(path, { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(body) })).json();
      const { csrf } = await (await fetch("/_api/session", { credentials: "same-origin", headers: { Accept: "application/json" } })).json();
      const made = await send("/_api/folders/make", { csrf, name: "Plans", parentId: null });
      await send("/_api/folders/move", { csrf, to: made.folder.id, pageIds: [artifactId], folderIds: [] });
      return made.folder.id;
    }, mine.artifactId);
    await page.goto(`${stack.app}/pages?folder=${folderId}`);
    const inside = page.locator('[data-slot="card"]').filter({ has: page.getByRole("heading").filter({ hasText: "Folder plan" }) });
    await see(inside);
    await inside.getByRole("link", { name: "Folder plan" }).click();
    await page.waitForURL(`${stack.app}/pages/${mine.artifactId}`);
    await see(frameOf().locator("h1", { hasText: "Quarterly plan" }));
    await page.locator("header").getByRole("link", { name: "Pages", exact: true }).click();
    await page.waitForURL(`${stack.app}/pages?folder=${folderId}`);
    await see(inside);
  });
});
