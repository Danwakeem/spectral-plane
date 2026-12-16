// T-0123: staying signed in. A person who is signed in follows a link from another site (a chat, a mail, a page elsewhere) to a screen of the
// app. The session cookie is SameSite=Strict, so the first request arrives without it; the app answers the page that asks again for the same
// address (a skeleton of the app), and the second request, begun by the app's own document, carries the cookie. Chromium against both Workers under local
// 'npm run dev'. "Another site" is a server on 127.0.0.1; the app is at localhost (the stack's own arrangement). Waits are on events and locators.
import { mkdir } from "node:fs/promises";
import { createServer } from "node:http";
import { join } from "node:path";
import { chromium } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { META } from "../test/workers.mjs";
import { FOUNDER_KEY, startStack } from "./stack.mjs";

let stack, browser, context, page, github, elsewhere, elsewhereOrigin;
const who = { id: 71230, login: "stay-person" };
const tokens = new Map();
let codes = 0;
const links = new Map();

async function standIn() {
  const server = createServer(async (request, response) => {
    const url = new URL(request.url, "http://stand-in");
    let body = "";
    for await (const chunk of request) body += chunk;
    if (request.method === "GET" && url.pathname === "/login/oauth/authorize") {
      const code = `stay-code-${++codes}`;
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
  // Another site: a page with one link, set per test, into the app.
  elsewhere = createServer((request, response) => {
    const to = links.get(new URL(request.url, "http://x").pathname.slice(1)) ?? "/";
    response.writeHead(200, { "Content-Type": "text/html" }).end(`<!doctype html><a id="go" href="${to.replaceAll("&", "&amp;")}">a link in a chat</a>`);
  });
  await new Promise((resolve) => elsewhere.listen(0, "127.0.0.1", resolve));
  elsewhereOrigin = `http://127.0.0.1:${elsewhere.address().port}`;
  browser = await chromium.launch();
  context = await browser.newContext({ viewport: { width: 1000, height: 800 }, colorScheme: "light" });
  page = await context.newPage();
  page.setDefaultTimeout(8_000);
}, 180_000);

afterAll(async () => {
  await browser?.close();
  github?.close();
  elsewhere?.close();
  await stack?.stop();
});

const see = (locator) => locator.first().waitFor({ state: "visible" });
const bearer = (key) => ({ Authorization: `Bearer ${key}`, "Content-Type": "application/json" });
/** From a page of another site, click its link to `address` (on the app), and wait for the app's final address. */
async function arrive(p, name, address) {
  links.set(name, address);
  await p.goto(`${elsewhereOrigin}/${name}`);
  await p.click("#go");
  await p.waitForURL(address);
}

let pageId;
describe("a link from elsewhere", () => {
  it("lands signed in on the screen, with the path and query kept (Pages, a page's Comments view, Account)", async () => {
    await page.goto(`${stack.app}/`);
    await page.getByRole("link", { name: "Continue with GitHub" }).click();
    await page.waitForURL(`${stack.app}/pages`);
    const [{ id: accountId }] = await stack.query("SELECT id FROM accounts WHERE github_id = ?", who.id);
    const key = (await (await fetch(`${stack.api}/v1/accounts/${accountId}/keys`, { method: "POST", headers: bearer(FOUNDER_KEY), body: "{}" })).json()).key;
    const made = await fetch(`${stack.api}/v1/artifacts`, { method: "POST", headers: bearer(key), body: JSON.stringify({ title: "Plan", html: `<!doctype html>${META}<p>plan</p>` }) });
    expect(made.status).toBe(201);
    pageId = (await made.json()).artifactId;

    const other = await context.newPage();
    other.setDefaultTimeout(8_000);
    await arrive(other, "pages", `${stack.app}/pages?q=Plan`);
    await see(other.getByRole("heading", { name: "Pages", exact: true }));
    expect(new URL(other.url()).search).toBe("?q=Plan");

    await arrive(other, "comments", `${stack.app}/pages/${pageId}?thread=abc`);
    await see(other.locator('iframe[title="Your page"]'));
    expect(new URL(other.url()).search).toBe("?thread=abc");

    await arrive(other, "account", `${stack.app}/account?x=1`);
    await see(other.getByRole("heading", { name: "Account", exact: true }));
    expect(new URL(other.url()).search).toBe("?x=1");
    // The home address too: a signed-in person goes on to Pages.
    await arrive(other, "home", `${stack.app}/`);
    await other.waitForURL(`${stack.app}/pages`);
    await other.close();
  });

  /** The page that waits for `/pages` (or another address), as the Worker answers a link from elsewhere, with its refresh tag taken out so that it can be looked at. */
  async function hold(p, address, { dest = "document" } = {}) {
    await p.route(address, async (route) => {
      // What the browser sends for a link followed from another site: no session cookie (Strict) and the three Sec-Fetch headers it adds itself.
      const real = await route.fetch({ headers: { "sec-fetch-site": "cross-site", "sec-fetch-mode": "navigate", "sec-fetch-dest": dest, cookie: "" } });
      const hop = await real.text();
      expect(hop).toContain('<div class="sk sk-');
      expect(real.headers()["content-security-policy"]).toBe("default-src 'none'; style-src 'self'; img-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'");
      await route.fulfill({ response: real, body: hop.replace(/<meta http-equiv="refresh"[^>]*>/, "") });
    });
    links.set("held", address);
    await p.goto(`${elsewhereOrigin}/held`);
    await p.click("#go", { noWaitAfter: true });
    await see(p.locator("main.wait .sk-shell"));
    // The markup is there as soon as the document is; its sheet (the link in its head) is applied when the page has loaded. A person never sees it without (the sheet blocks painting), a measurement does.
    await p.waitForLoadState("load");
  }

  it("shows a skeleton of the app while it waits, and no heading or button at first; the link shows itself later; reduced motion stills it; dark follows the device", async () => {
    const held = await context.newPage();
    held.setDefaultTimeout(8_000);
    await hold(held, `${stack.app}/pages?held=1`);
    expect(await held.locator("h1, h2, button, canvas, script").count()).toBe(0);
    expect(await held.locator("main.wait").evaluate((e) => e.innerHTML.includes("planet"))).toBe(false);
    expect(await held.locator(".sk-card").count()).toBe(6);
    expect(await held.locator('[aria-busy="true"]').count()).toBe(1);
    expect(await held.getByText("Loading").evaluate((e) => getComputedStyle(e).position)).toBe("absolute");
    expect(await held.locator(".later").evaluate((e) => getComputedStyle(e).opacity)).toBe("0");
    expect(await held.locator(".sk-title").evaluate((e) => getComputedStyle(e).animationName)).toBe("sk-pulse");
    expect(await held.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe("rgb(250, 247, 255)");
    await expect.poll(() => held.locator(".later").evaluate((e) => getComputedStyle(e).opacity), { timeout: 8_000 }).toBe("1");
    await see(held.getByRole("link", { name: "Continue" }));
    expect(await held.locator(".later a").evaluate((e) => e.getAttribute("href"))).toBe("/pages?held=1");

    await held.emulateMedia({ reducedMotion: "reduce" });
    expect(await held.locator(".sk-title").evaluate((e) => getComputedStyle(e).animationName)).toBe("none");
    await held.emulateMedia({ reducedMotion: "no-preference", colorScheme: "dark" });
    expect(await held.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe("rgb(16, 15, 37)");
    await held.close();
  });

  it("gives another target the neutral skeleton, and the /authorize hop the shape of the Allow card", async () => {
    for (const [address, want] of [[`${stack.app}/access?held=2`, "sk-plain"], [`${stack.app}/pages/${pageId}?held=2`, "sk-plain"]]) {
      const held = await context.newPage();
      held.setDefaultTimeout(8_000);
      await hold(held, address);
      expect(await held.locator(".sk").getAttribute("class")).toContain(want);
      expect(await held.locator(".sk-card").count()).toBe(0);
      expect(await held.locator(".sk-slab").count()).toBe(3);
      await held.close();
    }
    const allow = await (await fetch(`${stack.app}/authorize?response_type=code`, { headers: { "sec-fetch-site": "cross-site", "sec-fetch-mode": "navigate", "sec-fetch-dest": "document" } })).text();
    expect(allow).toContain('class="sk sk-allow"');
    expect(allow).not.toContain("sk-top");
  });

  /** The box of an element: where it is and how big, rounded to a tenth of a pixel. */
  const box = async (locator) => {
    const b = await locator.first().boundingBox();
    return b === null ? null : { x: Math.round(b.x * 10) / 10, y: Math.round(b.y * 10) / 10, width: Math.round(b.width * 10) / 10, height: Math.round(b.height * 10) / 10 };
  };
  const scratch = join(process.env.TMPDIR ?? "/tmp", "spectral-plane", "T-0125");

  for (const [name, viewport] of [["wide", { width: 1280, height: 800 }], ["phone", { width: 390, height: 844 }]]) {
    for (const scheme of ["light", "dark"]) {
      it(`the app's nav bar is where the skeleton's was, at ${name} size in ${scheme}: the page that waits, the shell before its script, the app's own loading state, the app`, async () => {
        await mkdir(scratch, { recursive: true });
        const ctx = await browser.newContext({ viewport, colorScheme: scheme, storageState: await context.storageState() });
        // The pixel font arrives only after every measurement: where things are must not depend on when it does.
        let releaseFont;
        const fontHeld = new Promise((resolve) => (releaseFont = resolve));
        await ctx.route(/pixelify-sans[^/]*\.woff2?$/, async (route) => { await fontHeld; await route.continue().catch(() => {}); });
        const p = await ctx.newPage();
        p.setDefaultTimeout(8_000);
        // 1. The page that waits.
        await hold(p, `${stack.app}/pages?held=3`);
        const waiting = { bar: await box(p.locator(".sk-top")), field: await box(p.locator(".sk-field")), card: await box(p.locator(".sk-card")), title: await box(p.locator(".sk-title")), link: await box(p.locator(".sk-link")) };
        await p.close();
        // 2. The shell before its script has run (the script is held), 3. the app's loading state (the session is held), 4. the app.
        const q = await ctx.newPage();
        q.setDefaultTimeout(8_000);
        let releaseScript, releaseSession;
        const scriptHeld = new Promise((resolve) => (releaseScript = resolve));
        const sessionHeld = new Promise((resolve) => (releaseSession = resolve));
        await q.route(/\/_app\/assets\/index-.*\.js$/, async (route) => { await scriptHeld; await route.continue(); });
        await q.route(`${stack.app}/_api/session`, async (route) => { await sessionHeld; await route.continue(); });
        await q.goto(`${stack.app}/pages`, { waitUntil: "commit" });
        await see(q.locator(".sk-shell"));
        expect(await q.locator(".sk-shell").count()).toBe(1);
        const shell = { bar: await box(q.locator(".sk-top")), field: await box(q.locator(".sk-field")), card: await box(q.locator(".sk-card")), title: await box(q.locator(".sk-title")), link: await box(q.locator(".sk-link")) };
        releaseScript();
        await q.locator(".animate-pulse.flex-1").waitFor({ state: "visible" });
        expect(await q.locator(".sk-shell").count()).toBe(0);
        const loading = { bar: await box(q.locator("header")), field: await box(q.locator(".animate-pulse.flex-1")), card: await box(q.locator(".rounded-xl.border")), title: await box(q.locator(".animate-pulse.w-28")), link: await box(q.locator(".animate-pulse.w-\\[4\\.125rem\\]")) };
        releaseSession();
        await see(q.getByRole("heading", { name: "Pages", exact: true }));
        await q.locator(".animate-pulse").first().waitFor({ state: "detached" });
        const app = { bar: await box(q.locator("header")), field: await box(q.locator("#search")), card: await box(q.locator("[data-page-card]")), title: await box(q.getByRole("heading", { name: "Pages", exact: true })), link: await box(q.locator('header nav a[href="/pages"]')) };
        // The nav bar: exactly the same place and size, in every state.
        expect(shell.bar).toEqual(waiting.bar);
        expect(loading.bar).toEqual(waiting.bar);
        expect(app.bar).toEqual(waiting.bar);
        // The content below it: the same column and the same rows (the height of what the app shows depends on its data, not checked).
        for (const part of ["field", "card", "title"]) {
          for (const state of [shell, loading, app]) {
            expect(state[part].x, part).toBeCloseTo(waiting[part].x, 0);
            if (part !== "title") expect(state[part].width, part).toBeCloseTo(waiting[part].width, 0);
          }
        }
        // The nav items (wide only): the first starts where the app's Pages link does, whichever font the brand has.
        if (name === "wide") for (const state of [shell, loading]) expect(Math.abs(state.link.x - app.link.x)).toBeLessThanOrEqual(1);
        expect(app.field.y).toBeCloseTo(waiting.field.y, 0);
        expect(app.card.y).toBeCloseTo(waiting.card.y, 0);
        expect(Math.abs(app.title.y - waiting.title.y)).toBeLessThanOrEqual(4); // the heading's line is 36 px, the shape 28 px inside it
        expect(await q.evaluate(() => document.fonts.check("600 18px 'Pixelify Sans'"))).toBe(false); // still waiting: the measurements above were taken in the fallback
        releaseFont();
        await q.locator("header span.font-pixel").first().evaluate(async () => { await document.fonts.ready; });
        await q.screenshot({ path: join(scratch, `app-${name}-${scheme}.png`) }); // a screenshot waits for fonts, so it is taken once the font may arrive
        await ctx.close();
      });
    }
  }

  // T-0144: the brand's words take the same width in every font, so the nav links do not move when the pixel font arrives.
  for (const scheme of ["light", "dark"]) {
    for (const [fonts, abort] of [["blocked (the pixel font and the others never arrive, so the browser's own fallback draws the brand)", true], ["allowed", false]]) {
      it(`the first nav link is where the skeleton's was, at wide size in ${scheme}, with the fonts ${fonts}`, async () => {
        const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, colorScheme: scheme, storageState: await context.storageState() });
        if (abort) await ctx.route(/\.woff2?$/, (route) => route.abort());
        const h = await ctx.newPage();
        h.setDefaultTimeout(8_000);
        await hold(h, `${stack.app}/pages?held=4`);
        const skeleton = await box(h.locator(".sk-link"));
        const q = await ctx.newPage();
        q.setDefaultTimeout(8_000);
        await q.goto(`${stack.app}/pages`);
        await see(q.getByRole("heading", { name: "Pages", exact: true }));
        if (!abort) await q.evaluate(() => document.fonts.ready);
        expect(await q.evaluate(() => document.fonts.check("600 18px 'Pixelify Sans'"))).toBe(!abort);
        const app = await box(q.locator('header nav a[href="/pages"]'));
        expect(Math.abs(app.x - skeleton.x)).toBeLessThanOrEqual(1);
        // Whatever font draws the brand, even one much wider than the pixel font: the link does not move (a style set through the DOM, which the app's policy allows).
        if (abort) {
          await q.locator("header span.font-pixel").first().evaluate((e) => { e.style.fontFamily = "monospace"; e.style.fontSize = "20px"; });
          expect((await q.locator("header span.font-pixel").first().evaluate((e) => e.scrollWidth))).toBeGreaterThan(140);
          expect(Math.abs((await box(q.locator('header nav a[href="/pages"]'))).x - skeleton.x)).toBeLessThanOrEqual(1);
        }
        // The brand's words are never wrapped, whichever font draws them.
        expect(await q.locator("header span.font-pixel").first().evaluate((e) => e.getBoundingClientRect().height)).toBeLessThan(30);
        await ctx.close();
      });
    }
  }

  it("does not sign anyone in: signed out, the same links end on the home page as before", async () => {
    const out = await browser.newContext({ viewport: { width: 1000, height: 800 } });
    const p = await out.newPage();
    p.setDefaultTimeout(8_000);
    for (const [name, address] of [["pages", `${stack.app}/pages?q=Plan`], ["comments", `${stack.app}/pages/${pageId}?thread=abc`], ["account", `${stack.app}/account?x=1`]]) {
      links.set(name, address);
      await p.goto(`${elsewhereOrigin}/${name}`);
      await p.click("#go");
      await p.waitForURL(`${stack.app}/`);
      await see(p.getByRole("link", { name: "Continue with GitHub" }));
    }
    await out.close();
  });
});
