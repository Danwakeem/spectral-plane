// T-0130: pinned pages on the Pages screen, in Chromium against both Workers under local 'npm run dev' (the sign-in stand-in is as in folders-react.test.mjs).
// A person pins from a card's menu and from its pin button, sees the Pinned section at the top level only, with the card still below; the choice survives a reload
// and is the person's own; a failed write rolls back with words. Waits are on locators and events only.
import { mkdir } from "node:fs/promises";
import { createServer } from "node:http";
import { chromium } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { FOUNDER_KEY, startStack } from "./stack.mjs";

const SHOTS = process.env.T0130_SHOTS;
let stack, browser, context, page, github, otherSite, otherUrl;
let who = { id: 73001, login: "pin-person", accountId: null };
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
const pinnedCard = (title) => page.locator("[data-pinned-card]").filter({ has: page.getByRole("heading").filter({ hasText: title }) });
const section = (p = page) => p.locator("[data-pinned-section]");
const see = (locator) => locator.first().waitFor({ state: "visible" });
const count = (locator, n) => expect.poll(() => locator.count(), { timeout: 8_000 }).toBe(n);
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
  it("shows no Pinned section until a page is pinned; pins from the menu and from the button, newest pin first, with the card still below", async () => {
    await signIn();
    const accountId = (await stack.query("SELECT id FROM accounts WHERE github_id = ?", who.id))[0].id;
    await stack.query("UPDATE accounts SET new_pages = 'public' WHERE id = ?", accountId);
    key = (await (await fetch(`${stack.api}/v1/accounts/${accountId}/keys`, { method: "POST", headers: bearer(FOUNDER_KEY), body: "{}" })).json()).key;
    for (const title of ["Alpha", "Beta", "Gamma", "Delta"]) await publishAs(key, title);
    await goTop();
    await see(card("Delta"));
    await count(section(), 0);
    // From the menu.
    await menuPin(card("Beta"), "Pin");
    await see(section());
    await see(pinnedCard("Beta"));
    await see(card("Beta"));
    expect(await titles(section())).toEqual(["Beta"]);
    // From the button on the card: it is named for what it does and pressed once the page is pinned.
    const button = card("Alpha").getByRole("button", { name: "Pin Alpha", exact: true });
    expect(await button.getAttribute("aria-pressed")).toBe("false");
    await button.click();
    await see(pinnedCard("Alpha"));
    expect(await titles(section())).toEqual(["Alpha", "Beta"]);
    expect(await card("Alpha").getByRole("button", { name: "Unpin Alpha" }).getAttribute("aria-pressed")).toBe("true");
    // The usual place keeps every page, pinned or not; the pinned cards show the mark too.
    await count(page.locator("[data-page-card]"), 4);
    expect(await pinnedCard("Beta").getByRole("button", { name: "Unpin Beta" }).getAttribute("aria-pressed")).toBe("true");
    await page.getByRole("status").filter({ hasText: "Pinned “Alpha”." }).waitFor();
    await shot(page, "pins-wide-light");
    await page.reload();
    await see(section());
    expect(await titles(section())).toEqual(["Alpha", "Beta"]);
  });

  it("is the person's own: another account sees no Pinned section", async () => {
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

  it("unpins from the section's own card; the section goes when none is left; the page stays where it was", async () => {
    await goTop();
    await pinnedCard("Beta").getByRole("button", { name: "Unpin Beta" }).click();
    await count(pinnedCard("Beta"), 0);
    expect(await titles(section())).toEqual(["Alpha"]);
    await menuPin(pinnedCard("Alpha"), "Unpin");
    await count(section(), 0);
    await see(card("Alpha"));
    await see(card("Beta"));
    await page.reload();
    await see(card("Delta"));
    await count(section(), 0);
  });

  it("shows pages of folders in the section at the top level only, never inside a folder or in a search; ticking and dragging from it work as on the page's own card", async () => {
    await goTop();
    await newFolder("Work");
    await see(page.locator("[data-folder-card]").filter({ hasText: "Work" }));
    await menuPin(card("Gamma"), "Move to…");
    await page.getByRole("alertdialog").getByRole("button", { name: /^Work/ }).click();
    await count(page.getByRole("alertdialog"), 0);
    await count(card("Gamma"), 0);
    await page.locator("[data-folder-card]").filter({ hasText: "Work" }).getByRole("link").click();
    await page.waitForURL(/\?folder=/);
    await see(card("Gamma"));
    await card("Gamma").getByRole("button", { name: "Pin Gamma", exact: true }).click();
    await card("Gamma").getByRole("button", { name: "Unpin Gamma" }).waitFor();
    // Inside the folder: no section, the card shows its mark.
    await count(section(), 0);
    await goTop();
    await see(pinnedCard("Gamma"));
    await count(card("Gamma"), 0);
    // In a search: no section.
    await page.getByRole("searchbox").fill("Gamma");
    await page.getByRole("button", { name: "Search" }).click();
    await page.waitForURL(/q=Gamma/);
    await see(card("Gamma"));
    await count(section(), 0);
    expect(await card("Gamma").getByRole("button", { name: "Unpin Gamma" }).getAttribute("aria-pressed")).toBe("true");
    await goTop();
    // Ticking the pinned card ticks the page; the bar moves it.
    await pinnedCard("Gamma").getByLabel("Select the page Gamma").check();
    await see(page.getByRole("region", { name: "Selected items" }));
    await page.getByRole("region", { name: "Selected items" }).getByRole("button", { name: "Clear" }).click();
    // A drag from the Pinned section moves the page: Delta, pinned, to the folder.
    await menuPin(card("Delta"), "Pin");
    await see(pinnedCard("Delta"));
    const from = pinnedCard("Delta");
    const to = page.locator("[data-folder-card]").filter({ hasText: "Work" });
    const a = await from.boundingBox();
    const b = await to.boundingBox();
    await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
    await page.mouse.down();
    await page.mouse.move(a.x + a.width / 2 + 14, a.y + a.height / 2 + 14, { steps: 4 });
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 12 });
    await see(page.locator("[data-folder-card].ring-primary"));
    await page.mouse.up();
    await page.getByRole("status").filter({ hasText: "Moved the page Delta to Work." }).waitFor();
    // Moved from its place, still pinned: it stays in the section.
    await see(pinnedCard("Delta"));
    await count(card("Delta"), 0);
    await menuPin(pinnedCard("Delta"), "Unpin");
    await menuPin(pinnedCard("Gamma"), "Unpin");
    await count(section(), 0);
  });

  it("puts the pin back and says so when the write fails", async () => {
    await goTop();
    await page.route("**/_api/pages/pin", (route) => route.fulfill({ status: 503, contentType: "application/json", body: '{"error":{"code":"unavailable"}}' }));
    await card("Alpha").getByRole("button", { name: "Pin Alpha", exact: true }).click();
    await page.getByRole("alert").filter({ hasText: "Nothing was changed. Please try again." }).waitFor();
    await count(section(), 0);
    expect(await card("Alpha").getByRole("button", { name: /Pin Alpha/ }).getAttribute("aria-pressed")).toBe("false");
    await page.unroute("**/_api/pages/pin");
  });

  it("an archived page leaves the section and returns when restored", async () => {
    await goTop();
    await menuPin(card("Beta"), "Pin");
    await see(pinnedCard("Beta"));
    await menuPin(card("Beta"), "Archive");
    await page.getByRole("alertdialog").getByRole("button", { name: "Archive" }).click();
    await count(section(), 0);
    await page.getByRole("tab", { name: /Archived/ }).click();
    await see(card("Beta"));
    await menuPin(card("Beta"), "Restore");
    await page.getByRole("tab", { name: /Published/ }).click();
    await see(pinnedCard("Beta"));
    await menuPin(pinnedCard("Beta"), "Unpin");
    await count(section(), 0);
  });

  it("works on a phone: the section, the always-visible pin mark and targets of at least 40 px, in light and dark", async () => {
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
    await phoneCard("Alpha").getByRole("button", { name: "Pin Alpha", exact: true }).tap();
    await phoneCard("Beta").getByRole("button", { name: "Pin Beta", exact: true }).tap();
    await see(section(p));
    await see(p.locator("[data-pinned-card]").filter({ hasText: "Alpha" }));
    await see(p.locator("[data-pinned-card]").filter({ hasText: "Beta" }));
    await count(p.locator("[data-pinned-card]"), 2);
    expect(await p.evaluate(() => [innerWidth, document.documentElement.scrollWidth])).toEqual([390, 390]);
    // Measured once the cards have their layout: poll until no button of the section is under 40 px.
    await expect
      .poll(async () => {
        const heights = await section(p).locator("button:visible").evaluateAll((els) => els.map((e) => [e.getAttribute("aria-label") || e.textContent.trim(), Math.round(e.getBoundingClientRect().height)]));
        return heights.filter(([, h]) => h < 40);
      }, { timeout: 8_000 })
      .toEqual([]);
    await shot(p, "pins-phone-light");
    await p.getByRole("button", { name: "Appearance" }).click();
    await p.getByRole("menuitemradio", { name: "Dark" }).click();
    await p.locator("html.dark").waitFor({ state: "attached" });
    await p.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await shot(p, "pins-phone-dark");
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
