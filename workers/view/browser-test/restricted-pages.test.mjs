// T-0124 (R-0020 B1): restricted pages, in Chromium against both Workers under local 'npm run dev'. A person's agent publishes with the default and
// gets an app address; it opens in the app for them, also when the address is clicked on another site (the session cookie is SameSite=Strict) and after
// signing in from signed out; the public viewer answers it exactly as a link that never existed. Made public in the app, the link serves; made
// private again, it is unknown at once. Account -> New pages changes what the next page starts as. Waits are on locators and events only.
import { mkdir } from "node:fs/promises";
import { createServer } from "node:http";
import { chromium } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openMenu, pressMenu } from "./page-view.mjs";
import { FOUNDER_KEY, startStack } from "./stack.mjs";

const SHOTS = process.env.T0129_SHOTS;
const shot = async (p, name) => {
  if (!SHOTS) return;
  await mkdir(SHOTS, { recursive: true });
  await p.getByText("New pages", { exact: true }).locator("xpath=ancestor::*[@data-slot='card']").screenshot({ path: `${SHOTS}/${name}.png`, animations: "disabled" });
};
let stack, browser, context, page, github, otherSite, otherUrl;
const who = { id: 78101, login: "restricted-person" };
const tokens = new Map();
let codes = 0;
const violations = [];

async function standIn() {
  const server = createServer(async (request, response) => {
    const url = new URL(request.url, "http://stand-in");
    let body = "";
    for await (const chunk of request) body += chunk;
    if (request.method === "GET" && url.pathname === "/login/oauth/authorize") {
      const code = `restricted-code-${++codes}`;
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

const watch = (p) => {
  p.on("console", (m) => /content security policy|refused to/i.test(m.text()) && violations.push(m.text()));
  p.on("pageerror", (e) => violations.push(`pageerror ${e.message}`));
};

beforeAll(async () => {
  github = await standIn();
  stack = await startStack({ github: `http://127.0.0.1:${github.address().port}` });
  // Another site: a page with one link, to the address in `?to=`. A click on it is a cross-site navigation, which carries no SameSite=Strict cookie.
  otherSite = createServer((request, response) => {
    const to = new URL(request.url, "http://other").searchParams.get("to") ?? "";
    const escaped = to.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
    response.writeHead(200, { "Content-Type": "text/html" }).end(`<!doctype html><p>another site</p><a id="go" href="${escaped}">open the page</a>`);
  });
  await new Promise((resolve) => otherSite.listen(0, "127.0.0.1", resolve));
  otherUrl = `http://127.0.0.1:${otherSite.address().port}/`;
  browser = await chromium.launch();
  context = await browser.newContext({ viewport: { width: 1280, height: 800 }, colorScheme: "light" });
  page = await context.newPage();
  watch(page);
  page.setDefaultTimeout(10_000);
}, 180_000);

afterAll(async () => {
  await browser?.close();
  github?.close();
  otherSite?.close();
  await stack?.stop();
});

const bearer = (key) => ({ Authorization: `Bearer ${key}`, "Content-Type": "application/json" });
const HTML = (title) => `<!doctype html><title>t</title><meta name="description" content="d"><meta property="og:title" content="t"><meta property="og:description" content="d"><p id=hello>hello ${title}</p>`;
async function publish(key, title, extra = {}) {
  const response = await fetch(`${stack.api}/v1/artifacts`, { method: "POST", headers: bearer(key), body: JSON.stringify({ title, html: HTML(title), ...extra }) });
  expect(response.status).toBe(201);
  return response.json();
}
async function signIn(p = page) {
  await p.goto(`${stack.app}/`);
  await p.getByRole("link", { name: "Continue with GitHub" }).click();
}
const see = (locator) => locator.first().waitFor({ state: "visible" });
const count = (locator, n) => expect.poll(() => locator.count(), { timeout: 10_000 }).toBe(n);
/** What the viewer answers at an address: status, headers and body, to compare with a link that never existed. */
async function viewer(path) {
  const response = await fetch(`${stack.view}${path}`);
  return { status: response.status, headers: [...response.headers].sort(), body: await response.text() };
}
const NEVER = "0".repeat(26);
const linkOf = async (artifactId) => (await stack.query("SELECT link_id FROM links WHERE artifact_id = ?", artifactId))[0].link_id;

let key, accountId, restricted, link;

describe("a restricted page", () => {
  it("is published with the default, as an app address, and the public viewer answers its link as one that never existed", async () => {
    await signIn();
    await page.waitForURL(`${stack.app}/pages`);
    [{ id: accountId }] = await stack.query("SELECT id FROM accounts WHERE github_id = ?", who.id);
    key = (await (await fetch(`${stack.api}/v1/accounts/${accountId}/keys`, { method: "POST", headers: bearer(FOUNDER_KEY), body: "{}" })).json()).key;
    restricted = await publish(key, "Quiet plan");
    expect(restricted.visibility).toBe("restricted");
    expect(restricted.viewUrl).toBe(`${stack.app}/pages/${restricted.artifactId}`);
    link = await linkOf(restricted.artifactId);
    for (const [real, never] of [[`/a/${link}`, `/a/${NEVER}`], [`/a/${link}/preview.jpg`, `/a/${NEVER}/preview.jpg`], [`/s/${link}`, `/s/${NEVER}`]]) {
      const seen = await viewer(real);
      expect(seen.status, real).toBe(404);
      expect(seen, real).toEqual(await viewer(never));
      expect(seen.body).not.toContain("Quiet plan");
    }
    // A write to its state is the same unknown answer, with nothing stored.
    const wrote = await fetch(`${stack.view}/s/${link}`, { method: "POST", body: JSON.stringify({ key: "k", value: 1, baseSeq: 0 }) });
    const never = await fetch(`${stack.view}/s/${NEVER}`, { method: "POST", body: JSON.stringify({ key: "k", value: 1, baseSeq: 0 }) });
    expect([wrote.status, await wrote.text()]).toEqual([never.status, await never.text()]);
  });

  it("opens in the app for its owner, signed in, with the page in its frame and a Private badge", async () => {
    await page.goto(restricted.viewUrl);
    await see(page.getByRole("heading", { name: "Quiet plan" }));
    await see(page.locator('[data-visibility="restricted"]').getByText("Private"));
    await see(page.locator('iframe[src^="/_frame/pages/"]'));
    const frame = page.frameLocator('iframe[src^="/_frame/pages/"]');
    await see(frame.locator("#hello"));
    // A restricted page has no public address to open in a new tab.
    const menu = await openMenu(page);
    await count(menu.getByRole("menuitem", { name: /Open page/ }), 0);
    await see(menu.getByRole("menuitem", { name: "Make public…" }));
    await page.keyboard.press("Escape");
    expect(violations).toEqual([]);
  });

  it("opens in the app when its address is clicked on another site, where the session cookie is not sent", async () => {
    const tab = await context.newPage();
    watch(tab);
    await tab.goto(`${otherUrl}?to=${encodeURIComponent(restricted.viewUrl)}`);
    await tab.locator("#go").click();
    await tab.waitForURL(restricted.viewUrl);
    await see(tab.getByRole("heading", { name: "Quiet plan" }));
    await see(tab.locator('iframe[src^="/_frame/pages/"]'));
    await tab.close();
  });

  it("asks a signed-out visitor to sign in, then lands on the page", async () => {
    const fresh = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const tab = await fresh.newPage();
    watch(tab);
    await tab.goto(restricted.viewUrl);
    await tab.waitForURL(`${stack.app}/`);
    await see(tab.getByRole("link", { name: "Continue with GitHub" }));
    // Nothing of the page is said to a visitor.
    expect(await tab.content()).not.toContain("Quiet plan");
    await tab.getByRole("link", { name: "Continue with GitHub" }).click();
    await tab.waitForURL(restricted.viewUrl);
    await see(tab.getByRole("heading", { name: "Quiet plan" }));
    await fresh.close();
  });

  it("is not the same to another person: the unknown page, not the page", async () => {
    const other = await browser.newContext();
    const tab = await other.newPage();
    tab.setDefaultTimeout(10_000);
    who.id = 78102;
    who.login = "someone-else";
    await signIn(tab);
    await tab.waitForURL(`${stack.app}/pages`).catch((e) => { throw new Error(`${e.message} at ${tab.url()}: ${tab.url()}`); });
    await tab.goto(restricted.viewUrl);
    await see(tab.getByText("There is nothing at this address."));
    expect(await tab.content()).not.toContain("Quiet plan");
    await other.close();
    who.id = 78101;
    who.login = "restricted-person";
  });

  it("serves at its link once made public in the app, with the bytes of any page, and the link is unknown again the moment it is made private", async () => {
    await page.goto(restricted.viewUrl);
    await pressMenu(page, "Make public…");
    await see(page.getByRole("alertdialog").getByText("Anyone with the link will see it."));
    // Nobody else can edit a page yet, so the warning does not speak of editors.
    expect(await page.getByRole("alertdialog").textContent()).not.toContain("let edit");
    await page.getByRole("alertdialog").getByRole("button", { name: "Make public" }).click();
    await see(page.getByRole("status").filter({ hasText: "The page is public" }));
    await see(page.locator('[data-visibility="public"]').getByText("Public"));
    const open = (await openMenu(page)).getByRole("menuitem", { name: /Open page/ });
    await see(open);
    expect(await open.getAttribute("href")).toBe(`${stack.view}/a/${link}`);
    await page.keyboard.press("Escape");
    const served = await fetch(`${stack.view}/a/${link}`);
    expect(served.status).toBe(200);
    expect(await served.text()).toContain("hello Quiet plan");
    // Back from the Pages card: its menu offers the switch, and the link stops working at once.
    await page.goto(`${stack.app}/pages`);
    const card = page.locator('[data-slot="card"]').filter({ has: page.getByRole("heading").filter({ hasText: "Quiet plan" }) });
    await see(card.locator('[data-visibility="public"]'));
    await card.getByRole("button", { name: "Actions for Quiet plan" }).click();
    await page.getByRole("menuitem", { name: "Make private…" }).click();
    await see(page.getByRole("alertdialog").getByText("Its link stops working."));
    await page.getByRole("alertdialog").getByRole("button", { name: "Make private" }).click();
    await see(card.locator('[data-visibility="restricted"]'));
    expect(await viewer(`/a/${link}`)).toEqual(await viewer(`/a/${NEVER}`));
    expect(await viewer(`/a/${link}/preview.jpg`)).toEqual(await viewer(`/a/${NEVER}/preview.jpg`));
    // The card's title opens the app's view, in this tab: there is no public address for it.
    await card.getByRole("link", { name: /Quiet plan/ }).click();
    await page.waitForURL(restricted.viewUrl);
    expect(violations).toEqual([]);
  });

  it("starts as what Account -> New pages says, and the screen changes it", async () => {
    await page.goto(`${stack.app}/account`);
    await see(page.getByText("New pages", { exact: true }));
    // Two radios in one group: the current one is checked and the other is not, and neither looks unavailable.
    const group = page.getByRole("radiogroup", { name: "Who can see new pages" });
    const priv = group.getByRole("radio", { name: "Only people with access" });
    const pub = group.getByRole("radio", { name: "Anyone with the link" });
    expect(await priv.isChecked()).toBe(true);
    expect(await pub.isChecked()).toBe(false);
    expect(await priv.isDisabled()).toBe(false);
    await shot(page, "new-pages-wide");
    // Keyboard: focus the group, the arrow key moves the choice and writes it.
    await priv.focus();
    await page.keyboard.press("ArrowDown");
    await see(page.getByRole("status").filter({ hasText: "New pages will be public" }));
    await expect.poll(() => pub.isChecked()).toBe(true);
    expect(await priv.isChecked()).toBe(false);
    await page.keyboard.press("ArrowUp");
    await see(page.getByRole("status").filter({ hasText: "New pages will be private" }));
    await expect.poll(() => priv.isChecked()).toBe(true);
    await pub.click();
    await see(page.getByRole("status").filter({ hasText: "New pages will be public" }));
    const open = await publish(key, "Open plan");
    expect(open.visibility).toBe("public");
    expect(open.viewUrl).toMatch(new RegExp(`^${stack.view}/a/[0-9a-z]{26}$`));
    expect((await fetch(open.viewUrl)).status).toBe(200);
    // A key still cannot ask for public, whatever the setting.
    const asked = await fetch(`${stack.api}/v1/artifacts`, { method: "POST", headers: bearer(key), body: JSON.stringify({ title: "x", html: HTML("x"), visibility: "public" }) });
    expect(asked.status).toBe(400);
    await priv.click();
    await see(page.getByRole("status").filter({ hasText: "New pages will be private" }));
    expect((await publish(key, "Quiet again")).visibility).toBe("restricted");
    // On a phone the choices are 40 px high and nothing scrolls sideways.
    const small = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, colorScheme: "light" });
    await small.addCookies(await context.cookies());
    const phone = await small.newPage();
    phone.setDefaultTimeout(8_000);
    await phone.goto(`${stack.app}/account`);
    const choices = phone.getByRole("radiogroup", { name: "Who can see new pages" });
    await see(choices);
    const heights = await choices.locator("label").evaluateAll((all) => all.map((e) => Math.round(e.getBoundingClientRect().height)));
    expect(heights.every((h) => h >= 40)).toBe(true);
    expect(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await shot(phone, "new-pages-phone");
    await small.close();
    expect(violations).toEqual([]);
  });
});
