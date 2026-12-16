// T-0123: staying signed in. A person who is signed in follows a link from another site (a chat, a mail, a page elsewhere) to a screen of the
// app. The session cookie is SameSite=Strict, so the first request arrives without it; the app answers the page that asks again for the same
// address (the planet), and the second request, begun by the app's own document, carries the cookie. Chromium against both Workers under local
// 'npm run dev'. "Another site" is a server on 127.0.0.1; the app is at localhost (the stack's own arrangement). Waits are on events and locators.
import { createServer } from "node:http";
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

  it("shows the planet while it waits, and no heading or button at first; the link shows itself later; reduced motion stills it; dark too", async () => {
    const held = await context.newPage();
    held.setDefaultTimeout(8_000);
    // The refresh of the page that waits is held (the real answer of the Worker, with only its refresh tag taken out), so that it can be looked at;
    // the refresh itself is what the first test follows.
    await held.route(`${stack.app}/pages?held=1`, async (route) => {
      // What the browser sends for a link followed from another site: no session cookie (Strict) and the three Sec-Fetch headers it adds itself.
      const real = await route.fetch({ headers: { "sec-fetch-site": "cross-site", "sec-fetch-mode": "navigate", "sec-fetch-dest": "document", cookie: "" } });
      const hop = await real.text();
      expect(hop).toContain('<div class="planet">');
      const body = hop.replace(/<meta http-equiv="refresh"[^>]*>/, "");
      expect(real.headers()["content-security-policy"]).toBe("default-src 'none'; style-src 'self'; img-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'");
      await route.fulfill({ response: real, body });
    });
    links.set("held", `${stack.app}/pages?held=1`);
    await held.goto(`${elsewhereOrigin}/held`);
    await held.click("#go", { noWaitAfter: true });
    const planet = held.locator("main.wait .planet");
    await see(planet);
    expect(await held.locator("h1, h2, button").count()).toBe(0);
    expect(await held.locator(".later").evaluate((e) => getComputedStyle(e).opacity)).toBe("0");
    expect(await planet.evaluate((e) => getComputedStyle(e).animationName)).toBe("planet-wobble");
    expect(await planet.locator("svg").evaluate((e) => getComputedStyle(e).animationName)).toBe("planet-spin");
    const shown = await planet.boundingBox();
    const view = held.viewportSize();
    expect(Math.abs(shown.x + shown.width / 2 - view.width / 2)).toBeLessThan(2);
    await expect.poll(() => held.locator(".later").evaluate((e) => getComputedStyle(e).opacity), { timeout: 8_000 }).toBe("1");
    await see(held.getByRole("link", { name: "Continue" }));

    await held.emulateMedia({ reducedMotion: "reduce" });
    expect(await planet.evaluate((e) => getComputedStyle(e).animationName)).toBe("none");
    expect(await planet.locator("svg").evaluate((e) => getComputedStyle(e).animationName)).toBe("none");
    await held.emulateMedia({ reducedMotion: "no-preference", colorScheme: "dark" });
    expect(await held.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe("rgb(10, 10, 10)");
    await see(planet);
    await held.close();
  });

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
