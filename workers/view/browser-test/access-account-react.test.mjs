// T-0111: the React app's Access and Account screens and the search on Pages, in Chromium against both Workers under local
// 'npm run dev' (test/fixtures/react-access-api-entry.mjs). A person signs in (GitHub is a stand-in on another site),
// makes a key with the plain form and sees it shown once on today's page, revokes it (after asking) and sees it stop working, revokes
// an agent the same way, sets and clears a name, uses and removes a picture, adds a way (the plain form, which leaves for the
// provider) and removes one, searches their pages, and reaches all three screens from the phone menu. No screen or dialog breaks the
// Content-Security-Policy. Waits are on locators and events only (FDN-027).
import { mkdir } from "node:fs/promises";
import { createServer } from "node:http";
import { chromium } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { FOUNDER_KEY, startStack } from "./stack.mjs";

const SHOTS = process.env.T0111_SHOTS;
let stack, browser, context, page, github, google;
let who = { id: 73001, login: "access-person", avatar_url: "https://avatars.githubusercontent.com/u/73001?v=4" };
const tokens = new Map();
let codes = 0;
const violations = [];
const bodies = [];
const madeAnswers = [];

async function standIn() {
  const server = createServer(async (request, response) => {
    const url = new URL(request.url, "http://stand-in");
    let body = "";
    for await (const chunk of request) body += chunk;
    if (request.method === "GET" && url.pathname === "/login/oauth/authorize") {
      const code = `access-code-${++codes}`;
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

const watchPolicy = `
  window.__violations = [];
  document.addEventListener("securitypolicyviolation", (e) => window.__violations.push(e.violatedDirective + " " + e.blockedURI));
`;
const watch = (p) => {
  p.on("console", (m) => /content security policy|refused to/i.test(m.text()) && violations.push(m.text()));
  p.on("pageerror", (e) => violations.push(`pageerror ${e.message}`));
};
const noViolations = async (label, p = page) => {
  const seen = await p.evaluate(() => window.__violations ?? []);
  expect([...seen, ...violations], label).toEqual([]);
};

beforeAll(async () => {
  github = await standIn();
  // Google is only a place the browser is sent: its authorize address answers a page, so a test can see where "Add Google" leads.
  google = createServer((request, response) => response.writeHead(200, { "Content-Type": "text/html" }).end("<!doctype html><title>google stand-in</title><p>google</p>"));
  await new Promise((resolve) => google.listen(0, "127.0.0.1", resolve));
  stack = await startStack({
    github: `http://127.0.0.1:${github.address().port}`,
    google: `http://127.0.0.1:${google.address().port}`,
    entries: { api: "../test/fixtures/react-access-api-entry.mjs" },
  });
  browser = await chromium.launch();
  context = await browser.newContext({ viewport: { width: 1280, height: 800 }, colorScheme: "light", permissions: ["clipboard-read", "clipboard-write"] });
  await context.addInitScript(watchPolicy);
  context.on("response", async (r) => {
    // The one answer that holds a new key is the make route's (T-0219): it is kept apart, and the test below holds it to being the only one.
    if (r.url() === `${stack.app}/_api/keys/make`) madeAnswers.push(await r.text().catch(() => ""));
    else if (r.url().startsWith(`${stack.app}/_api/`) || r.url().startsWith(`${stack.app}/pages`) || r.url().startsWith(`${stack.app}/access`) || r.url().startsWith(`${stack.app}/account`)) bodies.push(await r.text().catch(() => ""));
  });
  page = await context.newPage();
  watch(page);
  page.setDefaultTimeout(8_000);
}, 180_000);

afterAll(async () => {
  await browser?.close();
  github?.close();
  google?.close();
  await stack?.stop();
});

async function signIn(s = stack, p = page) {
  await p.goto(`${s.app}/`);
  await p.getByRole("link", { name: "Continue with GitHub" }).click();
  await p.waitForURL(`${s.app}/pages`);
}
const bearer = (key) => ({ Authorization: `Bearer ${key}`, "Content-Type": "application/json" });
const publishAs = async (key, title) => {
  const response = await fetch(`${stack.api}/v1/artifacts`, {
    method: "POST",
    headers: bearer(key),
    body: JSON.stringify({ title, html: `<!doctype html><title>t</title><meta name="description" content="d"><meta property="og:title" content="t"><meta property="og:description" content="d"><p>${title}</p>` }),
  });
  expect(response.status).toBe(201);
  return response.json();
};
const keyStatus = async (key) =>
  (await fetch(`${stack.api}/v1/artifacts`, {
    method: "POST",
    headers: bearer(key),
    body: JSON.stringify({ title: "probe", html: `<!doctype html><title>t</title><meta name="description" content="d"><meta property="og:title" content="t"><meta property="og:description" content="d"><p>probe</p>` }),
  })).status;
const see = (locator) => locator.first().waitFor({ state: "visible" });
const count = (locator, n) => expect.poll(() => locator.count(), { timeout: 8_000 }).toBe(n);
const text = (locator, wanted) => expect.poll(() => locator.first().textContent(), { timeout: 8_000 }).toContain(wanted);
const shot = async (name, p = page) => {
  if (!SHOTS) return;
  await mkdir(SHOTS, { recursive: true });
  await p.screenshot({ path: `${SHOTS}/${name}.png`, animations: "disabled", fullPage: true });
};
const row2 = (p, title) => p.locator("li").filter({ has: p.getByText(title, { exact: true }) });
const row = (title) => row2(page, title);
let accountId, key, secondKey;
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

describe("Access", () => {
  it("opens from the top bar, says the lists are empty, and sends a visitor with no session home", async () => {
    const anon = await context.newPage();
    await anon.goto(`${stack.app}/access`);
    expect(anon.url()).toBe(`${stack.app}/`);
    await anon.close();
    await signIn();
    [{ id: accountId }] = await stack.query("SELECT id FROM accounts WHERE github_id = ?", who.id);
    await page.goto(`${stack.app}/pages`);
    const nav = page.getByRole("navigation", { name: "Main" });
    expect(await nav.getByRole("link", { name: "Access" }).getAttribute("href")).toBe("/access");
    await nav.getByRole("link", { name: "Access" }).click();
    await page.waitForURL(`${stack.app}/access`);
    await see(page.getByRole("heading", { name: "Access", exact: true }));
    await see(page.getByText("You have not made a key yet."));
    await see(page.getByText("You have not allowed an agent yet."));
    await noViolations("access, empty");
  });

  it("makes a key in a dialog: it shows the key once, Copy copies it, the app never keeps it, and the key publishes", async () => {
    await page.getByRole("button", { name: "Make a key" }).click();
    const dialog = page.getByRole("dialog");
    await see(dialog.getByRole("heading", { name: "Make a key" }));
    await shot("access-make-a-key-name");
    await dialog.getByLabel("Name").fill("laptop");
    const [answer] = await Promise.all([page.waitForResponse((r) => r.url() === `${stack.app}/_api/keys/make` && r.request().method() === "POST"), dialog.getByRole("button", { name: "Make a key" }).click()]);
    // One answer, no-store, with the app's JSON policy; no cookie, no redirect.
    expect(answer.status()).toBe(200);
    expect(answer.headers()["cache-control"]).toBe("no-store");
    expect(answer.headers()["set-cookie"]).toBeUndefined();
    await see(dialog.getByRole("heading", { name: "Your new key" }));
    await text(dialog, "cannot be shown again");
    key = (await dialog.locator("[data-key-text]").textContent()).trim();
    expect(key).toMatch(/^[a-z0-9]{52}$/);
    expect(JSON.parse(await answer.text())).toEqual({ key });
    expect(await keyStatus(key)).toBe(201);
    await shot("access-make-a-key-shown");
    await noViolations("the key dialog");
    // Copy puts the key on the clipboard, when the person presses it.
    await dialog.getByRole("button", { name: "Copy" }).click();
    await see(dialog.getByRole("button", { name: "Copied" }));
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(key);
    // Nowhere a later script could read it: not the address, not history state, not the browser's storage.
    expect(page.url()).not.toContain(key);
    expect(await page.evaluate(() => JSON.stringify([location.href, history.state, { ...localStorage }, { ...sessionStorage }, document.cookie]))).not.toContain(key);
    // Done closes it; the list has the row (name, state), never the key, and a reload or a new dialog shows no key.
    await dialog.getByRole("button", { name: "Done" }).click();
    await count(page.getByRole("dialog"), 0);
    await see(row("laptop").getByText("In use"));
    expect(await page.textContent("body")).not.toContain(key);
    await page.reload();
    await see(row("laptop").getByText("In use"));
    expect(await page.textContent("body")).not.toContain(key);
    await page.getByRole("button", { name: "Make a key" }).click();
    await see(page.getByRole("dialog").getByRole("heading", { name: "Make a key" }));
    expect(await page.textContent("body")).not.toContain(key);
    await page.getByRole("dialog").getByRole("button", { name: "Cancel" }).click();
    await count(page.getByRole("dialog"), 0);
    expect(await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }, document.cookie]))).not.toContain(key);
    await shot("access-desktop-light");
  });

  it("asks before revoking; Cancel changes nothing; Revoke ends the key at once and the row says Revoked", async () => {
    // T-0239: what the nightly check recorded is on the key's row, beside Revoke.
    const [{ id }] = await stack.query("SELECT id FROM account_keys WHERE name = 'laptop'");
    const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
    await stack.query("INSERT INTO abuse_notices (day, kind, subject, account, n) VALUES (?, 'limited', ?, ?, 412)", yesterday, `key:${id}`, accountId);
    await page.reload();
    await see(row("laptop").getByText("Limited 412 times yesterday. Not you? Revoke it."));
    await row("laptop").getByRole("button", { name: "Revoke" }).click();
    const dialog = page.getByRole("alertdialog");
    await see(dialog.getByRole("heading", { name: /Revoke the key/ }));
    await shot("access-revoke-confirm");
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await count(dialog, 0);
    expect(await keyStatus(key)).toBe(201);
    // Hold the keys' next read (T-0261): the key is revoked already, the row still says "In use", so the screen must not say it was revoked yet.
    const read = await holdRead("**/_api/keys");
    await row("laptop").getByRole("button", { name: "Revoke" }).click();
    await dialog.getByRole("button", { name: "Revoke" }).click();
    await read.asked;
    expect(await keyStatus(key)).toBe(401);
    await see(row("laptop").getByText("In use"));
    expect(await page.getByText("The key was revoked.").count()).toBe(0);
    read.release();
    await text(page.getByRole("status"), "The key was revoked.");
    await page.unroute("**/_api/keys");
    await see(row("laptop").getByText("Revoked"));
    await count(row("laptop").getByRole("button", { name: "Revoke" }), 0);
    expect(await keyStatus(key)).toBe(401);
    await noViolations("revoke key");
  });

  it("stops offering Make a key at five keys in use, and counts no revoked key", async () => {
    for (const name of ["one", "two", "three", "four", "five"]) {
      await page.goto(`${stack.app}/access`);
      await page.getByRole("button", { name: "Make a key" }).click();
      await page.getByRole("dialog").getByLabel("Name").fill(name);
      await page.getByRole("dialog").getByRole("button", { name: "Make a key" }).click();
      await see(page.getByRole("heading", { name: "Your new key" }));
      if (name === "one") secondKey = (await page.locator("[data-key-text]").textContent()).trim();
    }
    await page.goto(`${stack.app}/access`);
    await see(page.getByText("You have 5 keys in use, the most allowed."));
    await count(page.getByRole("button", { name: "Make a key" }), 0);
    await row("one").getByRole("button", { name: "Revoke" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Revoke" }).click();
    await see(page.getByRole("button", { name: "Make a key" }));
  });

  it("lists agents the person allowed, as text, and revokes one after asking: its token is refused at /mcp and the other still works", async () => {
    const allowed = async (clientName) => {
      const response = await fetch(`${stack.app}/__allow`, { method: "POST", body: JSON.stringify({ accountId, clientName }) });
      expect(response.status).toBe(200);
      return (await response.json()).accessToken;
    };
    const whoami = async (token) =>
      (await fetch(`${stack.app}/mcp`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "whoami", arguments: {} } }),
      })).status;
    const first = await allowed("Claude on my phone");
    const second = await allowed("<b>Other</b> agent");
    await page.goto(`${stack.app}/access`);
    await see(row("Claude on my phone").getByText("Allowed", { exact: true }));
    await see(row("<b>Other</b> agent"));
    expect(await page.locator("main b").count()).toBe(0);
    expect(await whoami(first)).toBe(200);
    await row("Claude on my phone").getByRole("button", { name: "Revoke" }).click();
    const dialog = page.getByRole("alertdialog");
    await dialog.getByRole("button", { name: "Cancel" }).click();
    expect(await whoami(first)).toBe(200);
    await row("Claude on my phone").getByRole("button", { name: "Revoke" }).click();
    await dialog.getByRole("button", { name: "Revoke" }).click();
    await text(page.getByRole("status"), "The agent was revoked.");
    await count(page.getByText("Claude on my phone", { exact: true }), 0);
    expect(await whoami(first)).toBe(401);
    expect(await whoami(second)).toBe(200);
    await shot("access-desktop-light-agents");
    await noViolations("revoke agent");
  });

  it("holds no publish key in anything the app was sent, except the one answer of the make route that made it", async () => {
    expect(bodies.length).toBeGreaterThan(5);
    // Six keys were made (laptop, and the five of the limit test): each key is in its own make answer and in no other.
    expect(madeAnswers.length).toBe(6);
    expect(madeAnswers.filter((a) => a.includes(key)).length).toBe(1);
    for (const body of bodies) {
      expect(body).not.toContain(key);
      expect(body).not.toContain(secondKey);
      expect(body).not.toMatch(/Bearer /);
    }
  });
});

describe("Account", () => {
  it("opens from the avatar menu and shows the profile, the way to sign in and no Remove for the only one", async () => {
    await page.goto(`${stack.app}/pages`);
    await page.getByRole("button", { name: "Account menu" }).click();
    expect(await page.getByRole("menuitem", { name: "Account" }).getAttribute("href")).toBe("/account");
    await page.getByRole("menuitem", { name: "Account" }).click();
    await page.waitForURL(`${stack.app}/account`);
    await see(page.getByRole("heading", { name: "Account", exact: true }));
    await see(page.getByText("Your profile"));
    await see(row("GitHub").getByText("Made this account"));
    await see(page.getByText("You can’t remove your only way to sign in."));
    await count(page.getByRole("button", { name: /^Remove GitHub|^Remove$/ }), 0);
    expect(await page.getByLabel("Display name").inputValue()).toBe("access-person");
    await noViolations("account");
  });

  it("sets a name, shows it in the top bar, refuses one the core refuses with its words, and clears it", async () => {
    await page.getByLabel("Display name").fill("Dan <b>the</b> man");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await text(page.getByRole("status"), "Your name was saved.");
    expect(await page.locator("main b").count()).toBe(0);
    await page.getByRole("button", { name: "Account menu" }).click();
    await text(page.getByRole("menu"), "Dan <b>the</b> man");
    await page.keyboard.press("Escape");
    await page.reload();
    expect(await page.getByLabel("Display name").inputValue()).toBe("Dan <b>the</b> man");
    await page.getByLabel("Display name").fill("x".repeat(200));
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await text(page.getByRole("alert"), "the name is 200 characters");
    await page.getByLabel("Display name").fill("");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await text(page.getByRole("status"), "Your name was removed.");
    await expect.poll(() => page.getByLabel("Display name").inputValue(), { timeout: 8_000 }).toBe("access-person");
    await noViolations("name");
  });

  it("uses the provider's picture, which the browser really loads from our own address, and removes it", async () => {
    await page.getByRole("button", { name: "Use the picture from GitHub" }).click();
    await text(page.getByRole("status"), "Your picture was saved.");
    const picture = page.locator('main [data-slot="avatar-image"]');
    await see(picture);
    await page.waitForFunction(() => document.querySelector('main [data-slot="avatar-image"]')?.complete === true);
    expect(await picture.evaluate((img) => img.naturalWidth)).toBeGreaterThan(0);
    expect(await picture.getAttribute("src")).toMatch(/^\/account\/picture\/[0-9a-z]{26}$/);
    await shot("account-desktop-light");
    await noViolations("picture");
    await page.getByRole("button", { name: "Remove picture" }).click();
    await text(page.getByRole("status"), "Your picture was removed");
    await count(page.locator('main [data-slot="avatar-image"]'), 0);
    await count(page.getByRole("button", { name: "Remove picture" }), 0);
  });

  it("adds a way with a plain form post that leaves for the provider, then removes a way after asking", async () => {
    // "Add Google" is a form post to today's route: the answer is today's page, which sends the browser on to the provider.
    const form = page.locator('form[action="/account/add/google"]');
    await see(form);
    expect(await form.getAttribute("method")).toBe("post");
    await page.getByRole("button", { name: "Add Google" }).click();
    await page.waitForURL(new RegExp(`^http://127\\.0\\.0\\.1:${google.address().port}/o/oauth2/v2/auth`));
    // The way as a finished sign-in would leave it.
    await stack.query("INSERT INTO identities (provider, subject, account_id, display_name, created_at, added_how) VALUES ('google', 'g-1', ?, 'Googler', '2026-12-01T00:00:00.000Z', 'link')", accountId);
    await page.goto(`${stack.app}/account`);
    await see(row("Google").getByText("Added by you"));
    await see(page.getByText("Called Googler when you last signed in with it."));
    await shot("account-ways");
    await row("Google").getByRole("button", { name: "Remove" }).click();
    const dialog = page.getByRole("alertdialog");
    await see(dialog.getByRole("heading", { name: "Remove Google?" }));
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await see(row("Google"));
    await row("Google").getByRole("button", { name: "Remove" }).click();
    await dialog.getByRole("button", { name: "Remove" }).click();
    await text(page.getByRole("status"), "The way was removed.");
    await count(row("Google"), 0);
    await see(page.getByRole("button", { name: "Add Google" }));
    await see(page.getByText("You can’t remove your only way to sign in."));
    await noViolations("ways");
  });

  it("turns the matching switch off and on", async () => {
    await see(page.getByText("Off", { exact: true }).or(page.getByText("On", { exact: true })));
    await page.getByRole("button", { name: "Turn off" }).click();
    await text(page.getByRole("status"), "will not be added");
    await see(page.getByRole("button", { name: "Turn on" }));
    await page.getByRole("button", { name: "Turn on" }).click();
    await text(page.getByRole("status"), "will be added");
    await see(page.getByRole("button", { name: "Turn off" }));
  });

  it("ends a session that removes the way it came in by, and sends it to the home page", async () => {
    // Another person, in a context of their own: removing their GitHub way (the one they signed in by) ends their session.
    const mine = who;
    who = { id: 73002, login: "leaver", avatar_url: "https://avatars.githubusercontent.com/u/73002?v=4" };
    const apart = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    await apart.addInitScript(watchPolicy);
    const p = await apart.newPage();
    watch(p);
    p.setDefaultTimeout(8_000);
    await signIn(stack, p);
    const [{ id }] = await stack.query("SELECT id FROM accounts WHERE github_id = ?", who.id);
    await stack.query("INSERT INTO identities (provider, subject, account_id, display_name, created_at, added_how) VALUES ('google', 'g-2', ?, 'Googler', '2026-12-01T00:00:00.000Z', 'link')", id);
    who = mine;
    await p.goto(`${stack.app}/account`);
    await row2(p, "GitHub").getByRole("button", { name: "Remove" }).click();
    await p.getByRole("alertdialog").getByRole("button", { name: "Remove" }).click();
    await p.waitForURL(/\/\?signin=way-removed/);
    // The session is gone: the screen no longer opens.
    await p.goto(`${stack.app}/account`);
    expect(p.url()).toBe(`${stack.app}/`);
    await apart.close();
  });

  it("signs out from the Account screen with the plain form", async () => {
    await page.goto(`${stack.app}/account`);
    await page.getByRole("button", { name: "Sign out" }).last().click();
    await page.waitForURL(`${stack.app}/`);
    await signIn();
  });
});

describe("search on Pages", () => {
  let token;
  it("finds pages by the words of a title, keeps the text in the address, and counts the tabs by the result", async () => {
    token = (await (await fetch(`${stack.api}/v1/accounts/${accountId}/keys`, { method: "POST", headers: bearer(FOUNDER_KEY), body: "{}" })).json()).key;
    await publishAs(token, "Back garden plan");
    await publishAs(token, "Lisbon in four days");
    await publishAs(token, "Garden notes");
    // (Two more pages are there from the key probes above: the totals count them.)
    await page.goto(`${stack.app}/pages`);
        await see(page.getByRole("tab", { name: /Published 5/ }));
    const search = page.getByRole("searchbox", { name: "Search your pages by title" });
    await search.fill("GARDEN");
    await search.press("Enter");
    await page.waitForURL(`${stack.app}/pages?q=GARDEN`);
    await see(page.getByRole("tab", { name: /Published 2/ }));
    await count(page.locator('[data-slot="card"] h3'), 2);
    await see(page.getByRole("heading", { name: "Garden notes" }));
    await count(page.getByRole("heading", { name: "Lisbon in four days" }), 0);
    await shot("pages-search");
    // Survives a reload, and Back.
    await page.reload();
    expect(await search.inputValue()).toBe("GARDEN");
    await see(page.getByRole("tab", { name: /Published 2/ }));
    await noViolations("search finds");
  });

  it("says so for a search with no match, and Clear returns the whole list; Back returns to the search", async () => {
    const search = page.getByRole("searchbox", { name: "Search your pages by title" });
    await search.fill("zzz nothing");
    await page.getByRole("button", { name: "Search", exact: true }).click();
    await page.waitForURL(/\?q=zzz\+nothing|\?q=zzz%20nothing/);
    await see(page.getByText("No pages match your search"));
    await see(page.getByRole("tab", { name: /Published 0/ }));
    await page.getByRole("link", { name: "Clear search" }).click();
    await page.waitForURL(`${stack.app}/pages`);
    await see(page.getByRole("tab", { name: /Published 5/ }));
    expect(await search.inputValue()).toBe("");
    await page.goBack();
    await see(page.getByText("No pages match your search"));
    expect(await search.inputValue()).toBe("zzz nothing");
    // The "Clear" beside the box does the same.
    await page.getByRole("link", { name: "Clear", exact: true }).click();
    await see(page.getByRole("tab", { name: /Published 5/ }));
    await noViolations("search misses");
  });

  it("shows a plain message for a text the server refuses, and an empty submit shows everything", async () => {
    const search = page.getByRole("searchbox", { name: "Search your pages by title" });
    const refused = page.getByRole("alert").filter({ hasText: "Search for 1 to 100 characters" });
    // Each submit is waited for in the address (it changes when the loader has answered), so the next one is typed into the new box.
    await search.fill("   ");
    await search.press("Enter");
    await page.waitForURL(/\?q=(\+|%20){3}$/);
    await see(refused);
    await search.fill("y".repeat(101));
    await search.press("Enter");
    await page.waitForURL(/\?q=y{101}$/);
    await see(refused);
    await see(page.getByRole("tab", { name: /Published 0/ }));
    await search.fill("");
    await search.press("Enter");
    await page.waitForURL(/\?q=$/);
    await see(page.getByRole("tab", { name: /Published 5/ }));
    await count(refused, 0);
  });

  it("archives a found page and the search still applies", async () => {
    const search = page.getByRole("searchbox", { name: "Search your pages by title" });
    await search.fill("garden");
    await search.press("Enter");
    await see(page.getByRole("tab", { name: /Published 2/ }));
    const card = page.locator('[data-slot="card"]').filter({ has: page.getByRole("heading", { name: "Garden notes" }) });
    await card.getByRole("button", { name: /Actions for/ }).click();
    await page.getByRole("menuitem", { name: "Archive" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Archive" }).click();
    await see(page.getByRole("tab", { name: /Published 1/ }));
    await see(page.getByRole("tab", { name: /Archived 1/ }));
    expect(page.url()).toContain("?q=garden");
  });
});

describe("a phone", () => {
  it("reaches Pages, Access and Account from the menu, in the same look", async () => {
    const phone = await browser.newContext({ viewport: { width: 390, height: 800 }, isMobile: true, hasTouch: true });
    await phone.addInitScript(watchPolicy);
    const p = await phone.newPage();
    watch(p);
    p.setDefaultTimeout(8_000);
    await signIn(stack, p);
    await p.goto(`${stack.app}/pages`);
    await see(p.getByRole("heading", { name: "Pages", exact: true }));
    const go = async (name, heading) => {
      await p.getByRole("button", { name: "Open menu" }).click();
      const sheet = p.getByRole("dialog");
      await sheet.getByRole("link", { name }).click();
      await count(sheet, 0);
      await see(p.getByRole("heading", { name: heading, exact: true }));
      expect(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name).toBe(true);
    };
    // Everything a thumb presses is at least 40 px tall (as T-0107's menu button, tabs and card menu are).
    const tall = async (label) => {
      const heights = await p.locator("main button:visible, main input:visible, main a.inline-flex:visible").evaluateAll((els) => els.map((e) => [e.textContent.trim() || e.getAttribute("name") || e.id, Math.round(e.getBoundingClientRect().height)]));
      expect(heights.length, label).toBeGreaterThan(0);
      expect(heights.filter(([, h]) => h < 40), label).toEqual([]);
    };
    await tall("pages and search");
    await go("Access", "Access");
    await p.waitForURL(`${stack.app}/access`);
    await tall("access");
    await shot("access-phone", p);
    await go("Account", "Account");
    await p.waitForURL(`${stack.app}/account`);
    await tall("account");
    await shot("account-phone", p);
    await go("Pages", "Pages");
    await p.waitForURL(`${stack.app}/pages`);
    await noViolations("phone", p);
    await phone.close();
  });
});

describe("both themes and modes", () => {
  it("draw Access and Account in Arcade and in dark with no policy violation", async () => {
    await page.goto(`${stack.app}/access`);
    await see(page.getByRole("heading", { name: "Access", exact: true }));
    await page.getByRole("button", { name: "Appearance" }).click();
    await page.getByRole("menuitemradio", { name: "Arcade" }).click();
    await shot("access-desktop-light-arcade");
    await page.emulateMedia({ colorScheme: "dark" });
    await page.getByRole("button", { name: "Appearance" }).click().catch(() => {});
    await page.keyboard.press("Escape");
    await page.goto(`${stack.app}/account`);
    await see(page.getByRole("heading", { name: "Account", exact: true }));
    await shot("account-desktop-dark-arcade");
    await noViolations("themes");
    await page.emulateMedia({ colorScheme: "light" });
  });
});

describe("Access: where a key publishes (T-0229)", () => {
  it("sets a key's default space from its row, and a publish with that key and no space lands in the space and says so", async () => {
    const spaceId = "01a29f00-0000-7000-8000-0000000000d1";
    await stack.query("INSERT INTO spaces (id, name, created_by, created_at) VALUES (?, 'Design <b>team</b>', ?, '2026-12-01T00:00:00.000Z')", spaceId, accountId);
    await stack.query("INSERT INTO space_members (space_id, account_id, role, added_at) VALUES (?, ?, 'admin', '2026-12-01T00:00:00.000Z')", spaceId, accountId);
    // Five keys are in use by now: one is ended, and a key is made for the account the way the founder makes one.
    await stack.query("UPDATE account_keys SET revoked_at = '2026-12-02T00:00:00.000Z' WHERE account_id = ? AND name = 'five'", accountId);
    const made = await fetch(`${stack.api}/v1/accounts/${accountId}/keys`, { method: "POST", headers: bearer(FOUNDER_KEY), body: JSON.stringify({ name: "space key" }) });
    expect(made.status).toBe(201);
    const spaceKey = (await made.json()).key;
    await page.goto(`${stack.app}/access`);
    const here = row("space key");
    await text(here.locator("[data-default-space]"), "Personal");
    expect((await (await publishAs(spaceKey, "before")).space)).toBeNull();
    await here.locator("[data-default-space]").click();
    await page.getByRole("menuitem", { name: "Design <b>team</b>" }).click();
    await text(page.getByRole("status"), "Done.");
    await text(here.locator("[data-default-space]"), "Design <b>team</b>");
    expect(await page.locator("main b").count()).toBe(0);
    expect((await publishAs(spaceKey, "after")).space).toEqual({ id: spaceId, name: "Design <b>team</b>" });
    await noViolations("default space");
  });
});
