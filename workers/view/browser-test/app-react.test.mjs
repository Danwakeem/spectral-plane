// T-0107: the React app's Pages screen at /pages, in Chromium against both Workers under local 'npm run dev'. A person signs in (GitHub is a stand-in on another site, as in
// my-pages.test.mjs), sees their pages as cards, opens one, archives (after a confirmation) and restores one, uses the phone menu
// and the appearance menu; and no screen, menu or dialog breaks the Content-Security-Policy. Waits are on locators and events only.
import { mkdir } from "node:fs/promises";
import { createServer } from "node:http";
import { chromium } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { FOUNDER_KEY, startStack } from "./stack.mjs";

const SHOTS = process.env.T0107_SHOTS;
let stack, browser, context, page, github, otherSite, otherUrl;
let who = { id: 71001, login: "react-person" };
const tokens = new Map();
let codes = 0;
const violations = [];
const bodies = [];

async function standIn() {
  const server = createServer(async (request, response) => {
    const url = new URL(request.url, "http://stand-in");
    let body = "";
    for await (const chunk of request) body += chunk;
    if (request.method === "GET" && url.pathname === "/login/oauth/authorize") {
      const code = `react-code-${++codes}`;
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

// Every policy violation of every page of the context, from the browser's own event and its console.
const watchPolicy = `
  window.__violations = [];
  document.addEventListener("securitypolicyviolation", (e) => window.__violations.push(e.violatedDirective + " " + e.blockedURI));
`;
const watch = (p) => {
  p.on("console", (m) => /content security policy|refused to/i.test(m.text()) && violations.push(m.text()));
  p.on("pageerror", (e) => violations.push(`pageerror ${e.message}`));
};
const noViolations = async (label) => {
  const seen = await page.evaluate(() => window.__violations ?? []);
  expect([...seen, ...violations], label).toEqual([]);
};

beforeAll(async () => {
  github = await standIn();
  stack = await startStack({
    github: `http://127.0.0.1:${github.address().port}`,
  });
  otherSite = createServer((request, response) => {
    response.writeHead(200, { "Content-Type": "text/html" }).end("<!doctype html><p>another site</p>");
  });
  await new Promise((resolve) => otherSite.listen(0, "127.0.0.1", resolve));
  otherUrl = `http://127.0.0.1:${otherSite.address().port}/`;
  browser = await chromium.launch();
  context = await browser.newContext({ viewport: { width: 1280, height: 800 }, colorScheme: "light" });
  await context.addInitScript(watchPolicy);
  context.on("response", async (r) => {
    if (r.url().startsWith(stack.app)) bodies.push(await r.text().catch(() => ""));
  });
  page = await context.newPage();
  watch(page);
  page.setDefaultTimeout(8_000);
}, 180_000);

afterAll(async () => {
  await browser?.close();
  github?.close();
  otherSite?.close();
  await stack?.stop();
});

async function signIn(s = stack, p = page) {
  await p.goto(`${s.app}/`);
  await p.getByRole("link", { name: "Continue with GitHub" }).click();
  await p.waitForURL(`${s.app}/pages`);
}
const bearer = (key) => ({ Authorization: `Bearer ${key}`, "Content-Type": "application/json" });
async function publishAs(key, title) {
  const response = await fetch(`${stack.api}/v1/artifacts`, {
    method: "POST",
    headers: bearer(key),
    body: JSON.stringify({
      title,
      html: `<!doctype html><title>t</title><meta name="description" content="d"><meta property="og:title" content="t"><meta property="og:description" content="d"><p id=hello>hello ${title.length}</p>`,
    }),
  });
  expect(response.status).toBe(201);
  return response.json();
}
const card = (title) => page.locator('[data-slot="card"]').filter({ has: page.getByRole("heading").filter({ hasText: title }) });
// Playwright's own `expect` is not here: waits are on the locator's state, or poll a value until it is as wanted.
const see = (locator) => locator.first().waitFor({ state: "visible" });
const count = (locator, n) => expect.poll(() => locator.count(), { timeout: 8_000 }).toBe(n);
const text = (locator, wanted) => expect.poll(() => locator.first().textContent(), { timeout: 8_000 }).toContain(wanted);
const focused = (locator) => expect.poll(() => locator.evaluate((e) => e === document.activeElement), { timeout: 8_000 }).toBe(true);
const attribute = (locator, name, wanted) => expect.poll(() => locator.getAttribute(name), { timeout: 8_000 }).toBe(wanted);
const status = async (viewUrl) => (await fetch(viewUrl)).status;
const shot = async (name) => {
  if (!SHOTS) return;
  await mkdir(SHOTS, { recursive: true });
  await page.screenshot({ path: `${SHOTS}/${name}.png`, animations: "disabled" });
};

const MARKUP = `<img src=x onerror="window.pwned=1"> "Q3" & <b>plan</b>`;
let key, accountId, plain, marked, third;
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

describe("the Pages screen", () => {
  it("shows an empty state to a new person, and sends a visitor with no session home", async () => {
    const anon = await context.newPage();
    await anon.goto(`${stack.app}/pages`);
    expect(anon.url()).toBe(`${stack.app}/`);
    await anon.close();
    await signIn();
    await page.goto(`${stack.app}/pages`);
    await see(page.getByRole("heading", { name: "Pages", exact: true }));
    await see(page.getByText("Everything your agents have published as you."));
    await see(page.getByText("No pages yet"));
    await see(page.getByRole("tab", { name: /Published 0/ }));
    await see(page.getByRole("tab", { name: /Archived 0/ }));
    await page.getByRole("tab", { name: /Archived/ }).click();
    await see(page.getByText("Nothing archived"));
    await noViolations("empty");
  });

  it("shows the person's pages as cards: placeholder, title as text, version, time, and the open-comments badge", async () => {
    [{ id: accountId }] = await stack.query("SELECT id FROM accounts WHERE github_id = ?", who.id);
    await stack.query("UPDATE accounts SET new_pages = 'public' WHERE id = ?", accountId); // T-0124: this test is about public pages
    key = (await (await fetch(`${stack.api}/v1/accounts/${accountId}/keys`, { method: "POST", headers: bearer(FOUNDER_KEY), body: "{}" })).json()).key;
    plain = await publishAs(key, "Back garden plan");
    marked = await publishAs(key, MARKUP);
    third = await publishAs(key, "Lisbon in four days");
    const thread = await fetch(`${stack.api}/v1/artifacts/${plain.artifactId}/comments`, { method: "POST", headers: bearer(key), body: JSON.stringify({ version: 1, text: "needs water" }) });
    expect(thread.status).toBe(201);
    // Another person's page, and a house page, are not here.
    await stack.publish("<!doctype html><p>house</p>");
    await page.goto(`${stack.app}/pages`);
    await see(page.getByRole("tab", { name: /Published 3/ }));
    await count(page.locator('[data-slot="card"]'), 3);
    // Newest first; the title with markup in it is text and nothing ran.
    await text(page.locator('[data-slot="card"] h3').first(), "Lisbon in four days");
    await count(card(MARKUP), 1);
    expect(await page.locator("main img[src='x'], main b").count()).toBe(0);
    expect(await page.evaluate(() => window.pwned)).toBeUndefined();
    const garden = card("Back garden plan");
    await see(garden.getByText("Preview not ready yet"));
    await see(garden.getByText("v1"));
    await see(garden.getByText(/Published just now|Published \d+ min ago/));
    await see(garden.getByText("1 open"));
    await count(card("Lisbon").getByText(/open$/), 0);
    // No Open button: the card is the link.
    await count(page.getByRole("button", { name: "Open", exact: true }), 0);
    await noViolations("cards");
    await shot("pages-desktop-light-normal");
  });

  it("opens the public page in the app's page view, in the same tab, when the card is clicked anywhere on it, and by keyboard; Copy link puts its public address on the clipboard", async () => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: new URL(stack.app).origin });
    const list = page.url();
    const link = card("Back garden plan").getByRole("link", { name: /Back garden plan/ });
    expect(await link.getAttribute("href")).toBe(`/pages/${plain.artifactId}`);
    expect(await link.getAttribute("target")).toBeNull();
    // The picture area, not the title.
    await card("Back garden plan").locator("div.aspect-\\[1200\\/630\\]").click({ force: true });
    await page.waitForURL(`**/pages/${plain.artifactId}`);
    await see(page.frameLocator('iframe[title="Your page"]').locator("#hello"));
    // Copy link on the page view: the public address, said so.
    await page.getByRole("button", { name: "Copy link" }).click();
    await text(page.locator("[data-link-notice]"), "Public link copied. Anyone with it can open the page.");
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(plain.viewUrl);
    await page.goBack();
    await page.waitForURL(list);
    // The tile's menu has it too, without leaving the list.
    await card("Back garden plan").getByRole("button", { name: "Actions for Back garden plan" }).click();
    await page.getByRole("menuitem", { name: "Copy link" }).click();
    await text(page.getByRole("status"), "Public link copied. Anyone with it can open the page.");
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(plain.viewUrl);
    expect(page.url()).toBe(list);
    // The menu button is not the link: it opens a menu and no tab.
    const opened = [];
    const record = (p) => opened.push(p);
    context.on("page", record);
    // Everything a person can press shows the pointer: the card's link, the menu button, and a menu item.
    const cursorOf = (locator) => locator.evaluate((el) => getComputedStyle(el).cursor);
    expect(await cursorOf(card("Back garden plan").getByRole("link", { name: /Back garden plan/ }))).toBe("pointer");
    expect(await cursorOf(card("Back garden plan").getByRole("button", { name: "Actions for Back garden plan" }))).toBe("pointer");
    await card("Back garden plan").getByRole("button", { name: "Actions for Back garden plan" }).click();
    await see(page.getByRole("menuitem", { name: "Archive" }));
    expect(await cursorOf(page.getByRole("menuitem", { name: "Archive" }))).toBe("pointer");
    await shot("card-menu");
    await page.keyboard.press("Escape");
    await count(page.getByRole("menuitem", { name: "Archive" }), 0);
    await focused(card("Back garden plan").getByRole("button", { name: "Actions for Back garden plan" }));
    context.off("page", record);
    expect(opened.map((p) => p.url())).toEqual([]);
    // Keyboard: Tab reaches the title link; Enter opens the page view in this tab.
    await link.focus();
    await focused(link);
    await page.keyboard.press("Enter");
    await page.waitForURL(`**/pages/${plain.artifactId}`);
    await page.goBack();
    await page.waitForURL(list);
    await noViolations("open");
  });

  it("asks before archiving, archives without a reload, and the public page answers as a taken-down page does; Restore brings it back at once", async () => {
    await page.evaluate(() => (window.__marker = "same page"));
    expect(await status(third.viewUrl)).toBe(200);
    await card("Lisbon").getByRole("button", { name: /Actions for/ }).click();
    await page.getByRole("menuitem", { name: "Archive" }).click();
    const dialog = page.getByRole("alertdialog");
    await see(dialog.getByRole("heading", { name: "Archive this page?" }));
    await shot("archive-confirm");
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await count(dialog, 0);
    expect(await status(third.viewUrl)).toBe(200);
    await see(page.getByRole("tab", { name: /Published 3/ }));
    // Confirmed.
    await card("Lisbon").getByRole("button", { name: /Actions for/ }).click();
    await page.getByRole("menuitem", { name: "Archive" }).click();
    // Hold the list's next read (T-0261): the page is archived already, its card is still listed, so the screen must not say so yet.
    const list = /\/_api\/pages(\?[^/]*)?$/;
    const read = await holdRead(list);
    await page.getByRole("alertdialog").getByRole("button", { name: "Archive" }).click();
    await read.asked;
    expect(await status(third.viewUrl)).toBe(404);
    await see(page.getByRole("tab", { name: /Published 3/ }));
    expect(await page.getByText("The page is archived.").count()).toBe(0);
    read.release();
    await text(page.getByRole("status"), "The page is archived. Its link now answers as an unknown link.");
    await page.unroute(list);
    await see(page.getByRole("tab", { name: /Published 2/ }));
    await see(page.getByRole("tab", { name: /Archived 1/ }));
    expect(await status(third.viewUrl)).toBe(404);
    expect(await page.evaluate(() => window.__marker)).toBe("same page");
    await page.getByRole("tab", { name: /Archived/ }).click();
    const archived = card("Lisbon");
    await see(archived.getByText("Archived", { exact: true }));
    // An archived card is not a link.
    await count(archived.getByRole("link"), 0);
    await shot("archived-tab");
    await archived.getByRole("button", { name: /Actions for/ }).click();
    await page.getByRole("menuitem", { name: "Restore" }).click();
    await count(page.getByRole("alertdialog"), 0);
    await text(page.getByRole("status"), "The page is restored. Its link works again.");
    await see(page.getByRole("tab", { name: /Archived 0/ }));
    await page.getByRole("tab", { name: /Published/ }).click();
    await count(card("Lisbon").getByRole("link"), 1);
    expect(await status(third.viewUrl)).toBe(200);
    await noViolations("archive and restore");
  });

  it("shows a page removed by the founder key as removed, with no Archive and no Restore (T-0118: only Move to…, which changes nothing about it)", async () => {
    const down = await fetch(`${stack.api}/v1/artifacts/${marked.artifactId}/take-down`, { method: "POST", headers: bearer(FOUNDER_KEY), body: "{}" });
    expect(down.status).toBe(201);
    await page.reload();
    await page.getByRole("tab", { name: /Archived 1/ }).click();
    const removed = card(MARKUP);
    await see(removed.getByText("Removed by Spectral Plane"));
    await count(removed.getByRole("link"), 0);
    await removed.getByRole("button", { name: /^Actions for/ }).click();
    await see(page.getByRole("menuitem", { name: "Move to…" }));
    await count(page.getByRole("menuitem", { name: "Restore" }), 0);
    await count(page.getByRole("menuitem", { name: "Archive" }), 0);
    await page.keyboard.press("Escape");
  });

  it("changes nothing when another site asks for a take-down with the person's cookie", async () => {
    const attacker = await context.newPage();
    await attacker.goto(otherUrl);
    const result = await attacker.evaluate(async ([app, id]) => {
      const tries = [];
      for (const init of [
        { headers: { "Content-Type": "application/json" } },
        { headers: { "Content-Type": "text/plain" }, mode: "no-cors" },
      ]) {
        try {
          const r = await fetch(`${app}/_api/pages/take-down`, { method: "POST", credentials: "include", body: JSON.stringify({ artifactId: id }), ...init });
          tries.push(r.type === "opaque" ? "opaque" : r.status);
        } catch {
          tries.push("blocked");
        }
      }
      return tries;
    }, [stack.app, plain.artifactId]);
    expect(result[0]).toBe("blocked");
    await attacker.close();
    expect(await status(plain.viewUrl)).toBe(200);
  });

  it("keeps a newer action's refusal when an earlier move's list is read late (T-0261)", async () => {
    await page.goto(`${stack.app}/pages`);
    await page.getByRole("button", { name: "New folder" }).click();
    await page.getByRole("alertdialog").getByLabel("Folder name").fill("Plans");
    await page.getByRole("alertdialog").getByRole("button", { name: "Create folder" }).click();
    await count(page.getByRole("alertdialog"), 0);
    const folder = page.locator("[data-folder-card]").filter({ hasText: "Plans" });
    const from = await card("Back garden plan").boundingBox();
    const to = await folder.boundingBox();
    const read = await holdRead("**/_api/folders");
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(from.x + from.width / 2 + 14, from.y + from.height / 2 + 14, { steps: 4 });
    await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 12 });
    await see(page.locator("[data-folder-card].ring-primary"));
    await page.mouse.up();
    await read.asked;
    // While the list is still being read, an archive is refused.
    await page.route("**/_api/pages/take-down", (route) => route.fulfill({ status: 503, contentType: "application/json", body: "{}" }));
    await card("Lisbon").getByRole("button", { name: /Actions for/ }).click();
    await page.getByRole("menuitem", { name: "Archive" }).click();
    await Promise.all([page.waitForResponse("**/_api/pages/take-down"), page.getByRole("alertdialog").getByRole("button", { name: "Archive" }).click()]);
    read.release();
    await count(card("Back garden plan"), 0);
    await see(page.getByRole("alert").filter({ hasText: "Nothing was changed. Please try again." }));
    expect(await page.getByText(/^Moved the page/).count()).toBe(0);
    await page.unroute("**/_api/folders");
    await page.unroute("**/_api/pages/take-down");
    // Back as it was: deleting the folder moves the page up.
    await folder.getByRole("button", { name: /^Actions for/ }).click();
    await page.getByRole("menuitem", { name: "Delete" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Delete folder" }).click();
    await count(page.getByRole("alertdialog"), 0);
    await count(card("Back garden plan"), 1);
  });

  it("holds no publish key in anything the app sent", async () => {
    expect(bodies.length).toBeGreaterThan(5);
    for (const body of bodies) expect(body).not.toContain(key);
    for (const body of bodies) expect(body).not.toMatch(/Bearer /);
  });
});

describe("appearance", () => {
  it("follows the device in System, and keeps Light, Dark and Arcade across a reload", async () => {
    await page.goto(`${stack.app}/pages`);
    const dark = () => page.evaluate(() => document.documentElement.classList.contains("dark"));
    const menu = async () => {
      await page.getByRole("button", { name: "Appearance" }).click();
    };
    await menu();
    await attribute(page.getByRole("menuitemradio", { name: "System" }), "aria-checked", "true");
    await attribute(page.getByRole("menuitemradio", { name: "Normal" }), "aria-checked", "true");
    await page.keyboard.press("Escape");
    expect(await dark()).toBe(false);
    // System follows an emulated device change, live.
    await page.emulateMedia({ colorScheme: "dark" });
    await expect.poll(dark).toBe(true);
    await noViolations("dark, system");
    await shot("pages-desktop-dark-normal");
    await page.emulateMedia({ colorScheme: "light" });
    await expect.poll(dark).toBe(false);
    // Dark by choice: the device no longer matters, and the choice is kept.
    await menu();
    await page.getByRole("menuitemradio", { name: "Dark" }).click();
    expect(await dark()).toBe(true);
    await page.reload();
    expect(await dark()).toBe(true);
    // The look cookie lets the server paint it: the document itself, before any script, already says dark.
    expect(await (await page.request.get(`${stack.app}/pages`)).text()).toMatch(/<html lang="en" class="dark" data-mode="dark" data-theme="normal">/);
    await page.emulateMedia({ colorScheme: "dark" });
    await menu();
    await page.getByRole("menuitemradio", { name: "Light" }).click();
    expect(await dark()).toBe(false);
    await page.reload();
    expect(await dark()).toBe(false);
    await menu();
    await page.getByRole("menuitemradio", { name: "System" }).click();
    expect(await dark()).toBe(true);
    await page.emulateMedia({ colorScheme: "light" });
    await expect.poll(dark).toBe(false);
    // Arcade: square corners, an outline and a hard shadow on the cards, and the same gap between cards.
    const gap = async () => {
      const [a, b] = await page.locator('[data-slot="card"]').evaluateAll((els) => els.slice(0, 2).map((e) => e.getBoundingClientRect()));
      return Math.round(b.left - a.right);
    };
    const normalGap = await gap();
    const normalRadius = await page.locator('[data-slot="card"]').first().evaluate((e) => getComputedStyle(e).borderTopLeftRadius);
    await menu();
    await page.getByRole("menuitemradio", { name: "Arcade" }).click();
    expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe("arcade");
    const first = page.locator('[data-slot="card"]').first();
    // (The shadow eases in over a moment: wait for the value, not for the time.)
    await expect.poll(() => first.evaluate((e) => getComputedStyle(e).boxShadow), { timeout: 8_000 }).toMatch(/ 4px 4px 0px 2px/);
    expect(await first.evaluate((e) => getComputedStyle(e).borderTopLeftRadius)).not.toBe(normalRadius);
    expect(await gap()).toBe(normalGap);
    await page.reload();
    expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe("arcade");
    await noViolations("arcade");
    await shot("pages-desktop-light-arcade");
    await page.emulateMedia({ colorScheme: "dark" });
    await shot("pages-desktop-dark-arcade");
    await page.getByRole("tab", { name: /Archived/ }).click();
    await see(page.getByText("Removed by Spectral Plane"));
    await shot("archived-arcade-dark");
    await page.emulateMedia({ colorScheme: "light" });
    await menu();
    await page.getByRole("menuitemradio", { name: "Normal" }).click();
    expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe("normal");
    await noViolations("appearance");
  });

  it("still works when the browser refuses its storage", async () => {
    const refusing = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    await refusing.addInitScript(() => {
      Object.defineProperty(window, "localStorage", { get() { throw new DOMException("refused", "SecurityError"); } });
    });
    await refusing.addInitScript(watchPolicy);
    const p = await refusing.newPage();
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    await signIn(stack, p);
    await p.goto(`${stack.app}/pages`);
    await see(p.getByRole("heading", { name: "Pages", exact: true }));
    await p.getByRole("button", { name: "Appearance" }).click();
    await p.getByRole("menuitemradio", { name: "Dark" }).click();
    expect(await p.evaluate(() => document.documentElement.classList.contains("dark"))).toBe(true);
    expect(errors).toEqual([]);
    await refusing.close();
  });
});

describe("a phone", () => {
  it("opens the menu from a hamburger on the left, with every place, the name and Sign out, and does not scroll sideways", async () => {
    const phone = await browser.newContext({ viewport: { width: 390, height: 800 }, isMobile: true, hasTouch: true });
    await phone.addInitScript(watchPolicy);
    const p = await phone.newPage();
    watch(p);
    const keep = page;
    page = p;
    await signIn(stack, p);
    await p.goto(`${stack.app}/pages`);
    await see(p.getByRole("heading", { name: "Pages", exact: true }));
    expect(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const burger = p.getByRole("button", { name: "Open menu" });
    const box = await burger.boundingBox();
    expect(box.x).toBeLessThan(40);
    expect(box.height).toBeGreaterThanOrEqual(40);
    // The card's menu button and the tabs are big enough to press, too.
    expect((await p.getByRole("button", { name: /Actions for/ }).first().boundingBox()).height).toBeGreaterThanOrEqual(40);
    expect((await p.getByRole("tab", { name: /Published/ }).boundingBox()).height).toBeGreaterThanOrEqual(36);
    await shot("pages-phone");
    await burger.click();
    const sheet = p.getByRole("dialog");
    await see(sheet.getByRole("link", { name: "Pages" }));
    expect(await sheet.getByRole("link", { name: "Access" }).getAttribute("href")).toBe("/access");
    expect(await sheet.getByRole("link", { name: "Account" }).getAttribute("href")).toBe("/account");
    await see(sheet.getByText("react-person"));
    await see(sheet.getByRole("button", { name: "Sign out" }));
    await shot("phone-menu");
    await noViolations("phone menu");
    await p.keyboard.press("Escape");
    await count(sheet, 0);
    await burger.click();
    await sheet.getByRole("button", { name: "Sign out" }).click();
    await p.waitForURL(`${stack.app}/`);
    // Signed out: the screen no longer opens.
    await p.goto(`${stack.app}/pages`);
    expect(p.url()).toBe(`${stack.app}/`);
    page = keep;
    await phone.close();
  });
});

describe("the cut-over (T-0113)", () => {
  it("sends the old addresses to the main ones and keeps the search, and shows the planet as the icon on a screen and on a server page", async () => {
    await page.goto(`${stack.app}/next/pages?q=plan`);
    await page.waitForURL(`${stack.app}/pages?q=plan`);
    await page.goto(`${stack.app}/keys`);
    await page.waitForURL(`${stack.app}/access`);
    await page.goto(`${stack.app}/next/account`);
    await page.waitForURL(`${stack.app}/account`);
    const linked = (p) => p.locator('link[rel="icon"]').evaluateAll((links) => links.map((l) => l.getAttribute("href")));
    expect(await linked(page)).toEqual(["/favicon.svg", "/favicon.ico"]);
    for (const [href, type] of [["/favicon.svg", "image/svg+xml"], ["/favicon.ico", "image/x-icon"]]) {
      const answer = await page.request.get(`${stack.app}${href}`);
      expect(answer.status()).toBe(200);
      expect(answer.headers()["content-type"]).toBe(type);
      expect(answer.headers()["content-security-policy"]).toBe("default-src 'none'");
    }
    // The browser itself loads the SVG for the tab: it decodes as an image, under the page's own policy.
    expect(await page.evaluate(async () => {
      const image = new Image();
      image.src = "/favicon.svg";
      await image.decode();
      return image.naturalWidth > 0;
    })).toBe(true);
    await noViolations("the icon on the Account screen");
    // A server-rendered page (a visitor's home) links the same two files.
    const home = await (await fetch(`${stack.app}/`)).text();
    expect([...home.matchAll(/<link rel="icon" href="([^"]+)"/g)].map((m) => m[1])).toEqual(["/favicon.svg", "/favicon.ico"]);
    // And in a browser with no session, that page loads its icon and its sheet under its own policy with no violation.
    const visitor = await browser.newContext();
    await visitor.addInitScript(watchPolicy);
    const home2 = await visitor.newPage();
    const before = violations.length;
    watch(home2);
    await home2.goto(`${stack.app}/`);
    await home2.getByRole("link", { name: "Continue with GitHub" }).waitFor();
    await home2.evaluate(async () => {
      const image = new Image();
      image.src = "/favicon.svg";
      await image.decode();
    });
    expect([...(await home2.evaluate(() => window.__violations)), ...violations.slice(before)], "the home page").toEqual([]);
    await visitor.close();
  });
});

describe("the top bar and its menus on a laptop", () => {
  it("has Pages and Access, no divider, an avatar menu with Account and Sign out, and signing out works", async () => {
    await page.goto(`${stack.app}/pages`);
    const nav = page.getByRole("navigation", { name: "Main" });
    await attribute(nav.getByRole("link", { name: "Pages" }), "aria-current", "page");
    expect(await nav.getByRole("link", { name: "Access" }).getAttribute("href")).toBe("/access");
    expect(await page.locator("header").evaluate((e) => getComputedStyle(e).borderBottomWidth)).toBe("0px");
    await page.getByRole("button", { name: "Account menu" }).click();
    expect(await page.getByRole("menuitem", { name: "Account" }).getAttribute("href")).toBe("/account");
    await shot("avatar-menu");
    await noViolations("avatar menu");
    await page.getByRole("menuitem", { name: "Sign out" }).click();
    await page.waitForURL(`${stack.app}/`);
    await page.goto(`${stack.app}/pages`);
    expect(page.url()).toBe(`${stack.app}/`);
  });
});
