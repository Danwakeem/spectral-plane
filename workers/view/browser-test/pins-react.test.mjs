// T-0130, T-0131: pinned pages on the Pages screen, in Chromium against both Workers under local 'npm run dev' (the sign-in stand-in is as in folders-react.test.mjs).
// A person pins from a card's menu and from its pin button, sees the Pinned strip of tiles at the top (top level and, on a phone, inside a folder),
// with the card still below; opens a page from a tile and unpins from its button; the choice survives a reload and is the person's own.
// T-0154 (R-0023 C5): the wide folder, archived-page and failed-write tests were cut; workers/api/test/pins.test.ts has the archived and refusal cases. Waits are on locators and events only.
import { mkdir } from "node:fs/promises";
import { createServer } from "node:http";
import { chromium } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { FOUNDER_KEY, startStack } from "./stack.mjs";

const SHOTS = process.env.T0131_SHOTS;
let stack, browser, context, page, github, otherSite, otherUrl;
let who = { id: 73001, login: "pin-person", accountId: null };
const tokens = new Map();
let codes = 0;
const violations = [];
const bodies = [];

// T-0140: the Published / Archived tabs, then the folder path, then the Pinned strip, top to bottom.
async function pathUnderTabsAboveStrip(p = page) {
  await see(p.getByRole("navigation", { name: "Folder path" }));
  await see(p.getByRole("tab", { name: /^Published/ }));
  await see(section(p));
  const tabs = await p.getByRole("tab", { name: /^Published/ }).boundingBox();
  const path = await p.getByRole("navigation", { name: "Folder path" }).boundingBox();
  const strip = await section(p).boundingBox();
  expect(tabs.y + tabs.height).toBeLessThanOrEqual(path.y);
  expect(path.y + path.height).toBeLessThanOrEqual(strip.y);
}

// T-0145: the path is there at the top level too ("Home", the current step), and the strip under it is at the same height as inside a folder.
async function homeAlone(p = page) {
  const path = p.getByRole("navigation", { name: "Folder path" });
  await see(path);
  await count(path.getByRole("link"), 0);
  expect(await path.getByText("Home", { exact: true }).getAttribute("aria-current")).toBe("page");
  await pathUnderTabsAboveStrip(p);
}
const stripTop = (p = page) => section(p).evaluate((e) => e.getBoundingClientRect().top + scrollY); // from the top of the document, whatever the scroll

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
  context = await browser.newContext({ viewport: { width: 1280, height: 1200 }, colorScheme: "light" });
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
const card = (title) => page.locator("[data-page-card]").filter({ has: page.getByRole("heading").filter({ hasText: title }) });
const tile = (title, p = page) => p.locator("[data-pin-tile]").filter({ has: p.getByRole("heading").filter({ hasText: title }) });
const section = (p = page) => p.locator("[data-pinned-section]");
const see = (locator) => locator.first().waitFor({ state: "visible" });
const count = (locator, n) => expect.poll(() => locator.count(), { timeout: 8_000 }).toBe(n);
// A pin or an unpin shows at once and its write goes after; settled is until the write has been answered and the list read again, so that a test that goes on to
// reload, navigate or read the account from another context does not leave a write behind (a slow runner showed it: the pins left by one test were in the next).
const settled = async (p, act) => {
  const wrote = p.waitForResponse((r) => r.request().method() === "POST" && new URL(r.url()).pathname === "/_api/pages/pin");
  const read = p.waitForResponse((r) => r.request().method() === "GET" && /\/_api\/pages(\?|$)/.test(r.url()));
  await act();
  await Promise.all([wrote, read]);
};
const titles = async (locator) => (await locator.getByRole("heading", { level: 3 }).allTextContents()).map((t) => t.replace(" (opens in a new tab)", ""));
const shot = async (p, name) => {
  if (!SHOTS) return;
  await mkdir(SHOTS, { recursive: true });
  await p.screenshot({ path: `${SHOTS}/${name}.png`, animations: "disabled" });
};
const goTop = async (p = page) => {
  await p.goto(`${stack.app}/pages`);
  await see(p.getByRole("heading", { name: "Pages", exact: true }));
};
const menuPin = async (locator, name) => {
  await locator.getByRole("button", { name: /^Actions for/ }).click();
  await page.getByRole("menuitem", { name }).click();
};
const newFolder = async (name) => {
  await page.getByRole("button", { name: "New folder" }).click();
  const dialog = page.getByRole("alertdialog");
  await dialog.getByLabel("Folder name").fill(name);
  await dialog.getByRole("button", { name: "Create folder" }).click();
  await count(page.getByRole("alertdialog"), 0);
};

let key, other;
describe("pinned pages", () => {
  it("shows no Pinned strip until a page is pinned; pins from the menu and from the button, newest pin first, with the card still below", async () => {
    await signIn();
    const accountId = (await stack.query("SELECT id FROM accounts WHERE github_id = ?", who.id))[0].id;
    await stack.query("UPDATE accounts SET new_pages = 'public' WHERE id = ?", accountId);
    key = (await (await fetch(`${stack.api}/v1/accounts/${accountId}/keys`, { method: "POST", headers: bearer(FOUNDER_KEY), body: "{}" })).json()).key;
    for (const title of ["Alpha", "Beta", "Gamma", "Delta"]) await publishAs(key, title);
    await goTop();
    await see(card("Delta"));
    await count(section(), 0);
    // From the menu.
    await settled(page, () => menuPin(card("Beta"), "Pin"));
    await see(section());
    await see(tile("Beta"));
    await see(card("Beta"));
    expect(await titles(section())).toEqual(["Beta"]);
    // From the button on the card: it is named for what it does and pressed once the page is pinned.
    const button = card("Alpha").getByRole("button", { name: "Pin Alpha", exact: true });
    expect(await button.getAttribute("aria-pressed")).toBe("false");
    await settled(page, () => button.click());
    await see(tile("Alpha"));
    expect(await titles(section())).toEqual(["Alpha", "Beta"]);
    expect(await card("Alpha").getByRole("button", { name: "Unpin Alpha" }).getAttribute("aria-pressed")).toBe("true");
    // The usual place keeps every page, pinned or not; the tile has the pin button, pressed.
    await count(page.locator("[data-page-card]"), 4);
    expect(await tile("Beta").getByRole("button", { name: "Unpin Beta" }).getAttribute("aria-pressed")).toBe("true");
    // The tile is small, in one row, and the page does not scroll sideways.
    const box = await tile("Alpha").boundingBox();
    expect(box.width).toBeLessThan(220);
    expect(box.y).toBeLessThan((await card("Alpha").boundingBox()).y);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.getByRole("status").filter({ hasText: "Pinned “Alpha”." }).waitFor();
    await shot(page, "pins-wide-light");
    await page.reload();
    await see(section());
    expect(await titles(section())).toEqual(["Alpha", "Beta"]);
  });

  it("is the person's own: another account sees no Pinned strip", async () => {
    const stranger = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const p = await stranger.newPage();
    p.setDefaultTimeout(8_000);
    who = { id: 73002, login: "other-pin-person" };
    await signIn(stack, p);
    await see(p.getByRole("heading", { name: "Pages", exact: true }));
    await count(section(p), 0);
    await stranger.close();
    who = { id: 73001, login: "pin-person" };
  });

  it("opens a page from its tile and unpins from the tile's button; the strip goes when none is left; the page stays where it was", async () => {
    await goTop();
    // A tile opens the page in the app's page view, as a card does, in this tab.
    const open = await tile("Alpha").getByRole("link").getAttribute("href");
    expect(open).toBe(await card("Alpha").getByRole("link").first().getAttribute("href"));
    expect(open).toMatch(/^\/pages\//);
    expect(await tile("Alpha").getByRole("link").getAttribute("target")).toBeNull();
    await settled(page, () => tile("Beta").getByRole("button", { name: "Unpin Beta" }).click());
    await count(tile("Beta"), 0);
    expect(await titles(section())).toEqual(["Alpha"]);
    await settled(page, () => card("Alpha").getByRole("button", { name: "Unpin Alpha" }).click());
    await count(section(), 0);
    await see(card("Alpha"));
    await see(card("Beta"));
    await page.reload();
    await see(card("Delta"));
    await count(section(), 0);
  });

  it("scrolls sideways inside the strip when many pages are pinned, without the page scrolling sideways", async () => {
    const many = [..."ABCDEFGHIJ"].map((c) => `Many pin ${c} with a longer title than fits`);
    for (const t of many) await publishAs(key, t);
    await goTop();
    await see(card(many[9]));
    for (const t of many) {
      // One pin at a time, settled: the write, then the list read again (what a person pinning ten pages one by one waits for).
      await settled(page, () => card(t).getByRole("button", { name: /^Pin Many/ }).click());
      await see(tile(t));
    }
    await count(page.locator("[data-pin-tile]"), 10);
    await expect.poll(async () => (await titles(section())).length).toBe(10);
    // The newest pin is first and in view: a pin added while the strip already overflows must not leave it scrolled away.
    expect(await page.locator("[data-pinned-strip]").evaluate((e) => e.scrollLeft)).toBe(0);
    const m = await page.locator("[data-pinned-strip]").evaluate((e) => ({ scrolls: e.scrollWidth > e.clientWidth, overflowX: getComputedStyle(e).overflowX }));
    expect(m).toEqual({ scrolls: true, overflowX: "auto" });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    // The last tile is reachable by keyboard focus.
    await tile(many[0]).getByRole("link").focus();
    await page.keyboard.press("Tab");
    await shot(page, "pins-many-wide-light");
    await page.locator("[data-pinned-strip]").evaluate((e) => e.scrollTo({ left: e.scrollWidth }));
    await tile(many[9]).getByRole("button").focus();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    for (const t of many) await settled(page, () => tile(t).getByRole("button", { name: /^Unpin/ }).click());
    await count(section(), 0);
  });

  it("keeps every tile and every new pin on screen while pins are still being saved, also when a folder is opened meanwhile (T-0193)", async () => {
    await goTop();
    await newFolder("Hold");
    const cards = await page.locator("[data-page-card]").count();
    // Records the fewest tiles and cards that were on screen since it was armed (a tile that blinks out for one frame counts), and every order the tiles were in.
    // Armed, it starts from what is on screen at that moment, so "fewest seen" is right also when no mutation fires.
    await page.evaluate(() => {
      const w = window;
      const now = () => ({ tiles: document.querySelectorAll("[data-pin-tile]").length, cards: document.querySelectorAll("[data-page-card]").length });
      const order = () => [...document.querySelectorAll("[data-pin-tile] h3 a")].map((a) => a.textContent.replace(" (opens in a new tab)", "")).join();
      w.__now = now;
      w.__order = order;
      w.__low = now();
      w.__orders = [];
      w.__watching = new MutationObserver(() => {
        const n = now();
        w.__low.tiles = Math.min(w.__low.tiles, n.tiles);
        w.__low.cards = Math.min(w.__low.cards, n.cards);
        if (!w.__orders.includes(order())) w.__orders.push(order());
      });
      w.__watching.observe(document.body, { childList: true, subtree: true });
    });
    const arm = (floor) => page.evaluate((f) => ((window.__orders = [window.__order()]), (window.__low = { ...window.__now(), tiles: f ?? window.__now().tiles })), floor);
    const low = () => page.evaluate(() => window.__low);
    // The pin requests are held until the test lets them go.
    const held = [];
    await page.route("**/_api/pages/pin", (route) => held.push(route));
    const release = async (route) => {
      const answered = page.waitForResponse((r) => r.request().method() === "POST" && new URL(r.url()).pathname === "/_api/pages/pin");
      await route.continue();
      await answered;
    };
    const read = () => page.waitForResponse((r) => r.request().method() === "GET" && /\/_api\/pages(\?|$)/.test(r.url()));
    // The newest of the held writes is let go first: the server dates a pin when its write arrives, so an app that sent them together would have them dated out of order (T-0253).
    const releaseNewest = async () => {
      await expect.poll(() => held.length).toBeGreaterThan(0);
      await release(held.pop());
    };
    // 1. Three pins with no pause between them: all three tiles are there at once, newest first, and stay so while they are saved one after the other.
    for (const t of ["Alpha", "Beta", "Gamma"]) await card(t).getByRole("button", { name: `Pin ${t}`, exact: true }).click();
    await count(page.locator("[data-pin-tile]"), 3);
    await arm(3);
    // The first save is read back while the other two are not saved yet.
    const firstRead = read();
    await releaseNewest();
    await firstRead;
    // The list reads that follow each later save are held, so that a save lands while the read after the one before is still on its way.
    const reads = [];
    await page.route(/\/_api\/pages(\?|$)/, (route) => (route.request().method() === "GET" ? reads.push(route) : route.fallback()));
    await releaseNewest();
    await releaseNewest();
    await expect.poll(() => reads.length).toBeGreaterThan(0);
    await page.unroute(/\/_api\/pages(\?|$)/);
    const lastRead = read();
    for (const r of reads.splice(0)) await r.continue();
    await lastRead;
    await count(page.locator("[data-pin-tile]"), 3);
    expect(await titles(section())).toEqual(["Gamma", "Beta", "Alpha"]);
    expect(await page.evaluate(() => window.__orders)).toEqual(["Gamma,Beta,Alpha"]);
    expect(await low()).toEqual({ tiles: 3, cards: cards });
    // What is stored says the same, so a reload would too.
    const stored = await stack.query("SELECT a.title FROM page_pins p JOIN artifacts a ON a.id = p.artifact_id ORDER BY p.pinned_at DESC");
    expect(stored.map((r) => r.title)).toEqual(["Gamma", "Beta", "Alpha"]);
    await page.unroute("**/_api/pages/pin");
    for (const t of ["Alpha", "Beta", "Gamma"]) await settled(page, () => tile(t).getByRole("button", { name: `Unpin ${t}` }).click());
    await count(section(), 0);
    // A bulk Unpin of a saved pin, while a pin made after it is still being saved, takes its tile off without a reload (T-0253).
    await page.route("**/_api/pages/pin", (route) => held.push(route));
    for (const t of ["Alpha", "Beta"]) await card(t).getByRole("button", { name: `Pin ${t}`, exact: true }).click();
    const alphaRead = read();
    await releaseNewest();
    await alphaRead;
    await expect.poll(() => held.length).toBe(1);
    await card("Alpha").getByLabel("Select the page Alpha").check();
    await page.getByRole("region", { name: "Selected items" }).getByRole("button", { name: /^More actions/ }).click();
    await page.getByRole("menuitem", { name: "Unpin" }).click();
    await page.getByRole("status").filter({ hasText: "1 page unpinned." }).waitFor();
    await count(tile("Alpha"), 0);
    await see(tile("Beta"));
    await releaseNewest();
    await page.unroute("**/_api/pages/pin");
    await settled(page, () => tile("Beta").getByRole("button", { name: "Unpin Beta" }).click());
    await count(section(), 0);
    // 2. A pin, then a folder is opened before the save lands: the strip has the new pin the whole time.
    await page.route("**/_api/pages/pin", (route) => held.push(route));
    await card("Alpha").getByRole("button", { name: "Pin Alpha", exact: true }).click();
    await see(tile("Alpha"));
    await expect.poll(() => held.length).toBe(1);
    await arm(1);
    await page.locator("[data-folder-card]").filter({ hasText: "Hold" }).getByRole("link").click();
    await page.waitForURL(/\?folder=/);
    await see(page.getByRole("navigation", { name: "Folder path" }).getByText("Hold", { exact: true }));
    await see(tile("Alpha"));
    expect((await low()).tiles).toBe(1);
    const afterRead = read();
    await release(held.shift());
    await afterRead;
    await see(tile("Alpha"));
    expect((await low()).tiles).toBe(1);
    // 3. A pin the server refuses goes back to unpinned, with the notice the screen already uses.
    await page.unroute("**/_api/pages/pin");
    await page.route("**/_api/pages/pin", (route) => route.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ error: { code: "not_found" } }) }));
    await goTop();
    await card("Beta").getByRole("button", { name: "Pin Beta", exact: true }).click();
    await page.getByText("Nothing was changed: that page is not among yours.").waitFor();
    await count(tile("Beta"), 0);
    await page.unroute("**/_api/pages/pin");
    await settled(page, () => tile("Alpha").getByRole("button", { name: "Unpin Alpha" }).click());
    await count(section(), 0);
  });

  it("works on a phone: the strip, the always-visible pin button and targets of at least 40 px", async () => {
    // Starts with nothing pinned, whatever an earlier test left (T-0253).
    await stack.query("DELETE FROM page_pins");
    // The folder the phone walk goes into (made here since the wide folder test was cut, T-0154).
    await goTop();
    await newFolder("Work");
    await see(page.locator("[data-folder-card]").filter({ hasText: "Work" }));
    const phone = await browser.newContext({ viewport: { width: 390, height: 800 }, isMobile: true, hasTouch: true, colorScheme: "light" });
    await phone.addInitScript(watchPolicy);
    const p = await phone.newPage();
    watch(p);
    p.setDefaultTimeout(8_000);
    await signIn(stack, p);
    await goTop(p);
    const phoneCard = (title) => p.locator("[data-page-card]").filter({ has: p.getByRole("heading").filter({ hasText: title }) });
    // On touch the pin button is there without a hover.
    expect(await phoneCard("Alpha").getByRole("button", { name: "Pin Alpha", exact: true }).evaluate((e) => getComputedStyle(e).opacity)).toBe("1");
    await settled(p, () => phoneCard("Alpha").getByRole("button", { name: "Pin Alpha", exact: true }).tap());
    await settled(p, () => phoneCard("Beta").getByRole("button", { name: "Pin Beta", exact: true }).tap());
    await see(section(p));
    await see(tile("Alpha", p));
    await see(tile("Beta", p));
    await count(p.locator("[data-pin-tile]"), 2);
    // T-0202: with no hover, a pinned card says "Pinned" in words and an unpinned one does not.
    await see(phoneCard("Alpha").getByText("Pinned", { exact: true }));
    await count(phoneCard("Gamma").getByText("Pinned", { exact: true }), 0);
    expect(await p.evaluate(() => [innerWidth, document.documentElement.scrollWidth])).toEqual([390, 390]);
    // Measured once the tiles have their layout: poll until no button of the strip is under 40 px.
    await expect
      .poll(async () => {
        const heights = await section(p).locator("button:visible").evaluateAll((els) => els.map((e) => [e.getAttribute("aria-label") || e.textContent.trim(), Math.round(e.getBoundingClientRect().height)]));
        return heights.filter(([, h]) => h < 40);
      }, { timeout: 8_000 })
      .toEqual([]);
    // Inside a folder at phone width: the tabs, the path, then the strip.
    await p.locator("[data-folder-card]").filter({ hasText: "Work" }).getByRole("link").tap();
    await p.waitForURL(/\?folder=/);
    await see(section(p));
    await pathUnderTabsAboveStrip(p);
    const insideTop = await stripTop(p);
    await shot(p, "pins-folder-phone-light");
    expect(await p.evaluate(() => [innerWidth, document.documentElement.scrollWidth])).toEqual([390, 390]);
    await goTop(p);
    await see(section(p));
    await homeAlone(p);
    expect(Math.abs((await stripTop(p)) - insideTop)).toBeLessThanOrEqual(1);
    await p.evaluate(() => scrollTo(0, 0));
    await shot(p, "pins-phone-light");
    // A tile of a private page shows the lock (made private from its card).
    await phoneCard("Beta").getByRole("button", { name: /^Actions for/ }).tap();
    await p.getByRole("menuitem", { name: /private/i }).tap();
    await p.getByRole("alertdialog").getByRole("button", { name: "Make private", exact: true }).tap();
    await tile("Beta", p).locator("svg.lucide-lock").waitFor();
    const seen = await p.evaluate(() => window.__violations ?? []);
    expect(seen).toEqual([]);
    await phone.close();
  });

  it("looks right wide in dark and breaks no policy", async () => {
    await page.emulateMedia({ colorScheme: "dark" });
    await goTop();
    await see(section());
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await shot(page, "pins-wide-dark");
    await noViolations("pins");
  });
});
