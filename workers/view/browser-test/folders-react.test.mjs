// T-0118: folders on the Pages screen at /pages, with the first lines from T-0107's test (sign-in stand-in, policy watch), in Chromium against both Workers under local 'npm run dev'. A person signs in (GitHub is a stand-in on another site, as in
// my-pages.test.mjs), sees their pages as cards, opens one, archives (after a confirmation) and restores one, uses the phone menu
// and the appearance menu; and no screen, menu or dialog breaks the Content-Security-Policy. Waits are on locators and events only.
import { mkdir } from "node:fs/promises";
import { createServer } from "node:http";
import { chromium } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { FOUNDER_KEY, startStack } from "./stack.mjs";

const SHOTS = process.env.T0118_SHOTS;
let stack, browser, context, page, github, otherSite, otherUrl;
let who = { id: 72001, login: "folder-person", accountId: null };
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
const folderCard = (name) => page.locator("[data-folder-card]").filter({ has: page.getByRole("heading").filter({ hasText: name }) });
// The places a picked-up card may go are measured a moment after the pick-up is announced, and a key pressed before that does nothing:
// press again until the announcement says the card is over a folder.
const arrowUntil = (key, wanted) =>
  expect.poll(async () => {
    await page.keyboard.press(key);
    return await live().first().textContent();
  }, { timeout: 8_000 }).toContain(wanted);
const live = () => page.locator('[id^="DndLiveRegion"]');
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


// A drag with the mouse, as a person does it: press, move a little (more than the sensor's distance), move over the target, release.
async function drag(from, to) {
  const a = await from.boundingBox();
  const b = await to.boundingBox();
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(a.x + a.width / 2 + 14, a.y + a.height / 2 + 14, { steps: 4 });
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 12 });
  await see(page.locator("[data-folder-card].ring-primary, li span.ring-primary"));
  await page.mouse.up();
}
const newFolder = async (name, expected) => {
  await page.getByRole("button", { name: "New folder" }).click();
  const dialog = page.getByRole("alertdialog");
  await dialog.getByLabel("Folder name").fill(name);
  await dialog.getByRole("button", { name: "Create folder" }).click();
  if (expected === "closed") await count(page.getByRole("alertdialog"), 0);
};
const openMenu = async (locator, name) => {
  await locator.getByRole("button", { name: /^Actions for/ }).click();
  await page.getByRole("menuitem", { name }).click();
};
const choose = async (name) => {
  const dialog = page.getByRole("alertdialog");
  await dialog.getByRole("button", { name: new RegExp(`^${name}`) }).click();
  await count(page.getByRole("alertdialog"), 0);
};
const goTop = async () => {
  await page.goto(`${stack.app}/pages`);
  await see(page.getByRole("heading", { name: "Pages", exact: true }));
};

let key, pages = {};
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
const opened = [];

describe("folders on the Pages screen", () => {
  it("makes a folder, opens it, nests one inside it, and draws names as text", async () => {
    await signIn();
    [{ id: who.accountId }] = [{ id: (await stack.query("SELECT id FROM accounts WHERE github_id = ?", who.id))[0].id }];
    await stack.query("UPDATE accounts SET new_pages = 'public' WHERE id = ?", who.accountId); // T-0124: this test is about public pages
    key = (await (await fetch(`${stack.api}/v1/accounts/${who.accountId}/keys`, { method: "POST", headers: bearer(FOUNDER_KEY), body: "{}" })).json()).key;
    for (const title of ["Alpha", "Beta", "Gamma", "Delta"]) pages[title] = await publishAs(key, title);
    context.on("page", (p) => opened.push(p));
    await goTop();
    await see(card("Delta"));
    await count(page.locator("[data-folder-card]"), 0);
    await newFolder("Work", "closed");
    await see(folderCard("Work"));
    await text(folderCard("Work"), "Empty");
    // Opening a folder puts it in the address: reload, Back and a pasted address bring the same place.
    await folderCard("Work").getByRole("link").click();
    await page.waitForURL(/\/pages\?folder=[0-9a-f-]{36}$/);
    await see(page.getByText("This folder is empty"));
    await see(page.getByRole("navigation", { name: "Folder path" }).getByText("Work"));
    await newFolder(`<img src=x onerror="window.pwned=1"> & "q"`, "closed");
    await see(folderCard("<img src=x"));
    expect(await page.evaluate(() => window.pwned)).toBeUndefined();
    expect(await page.locator("main img[src='x']").count()).toBe(0);
    await newFolder("Plans", "closed");
    await see(folderCard("Plans"));
    await page.reload();
    await see(folderCard("Plans"));
    await see(page.getByRole("navigation", { name: "Folder path" }).getByText("Work"));
    await shot("folders-desktop-light-inside");
    await page.goBack();
    await see(page.getByRole("heading", { name: "Pages", exact: true }));
    await see(folderCard("Work"));
    await noViolations("make and open");
    // T-0145: the brand in the bar goes to the top level of Pages, from inside a folder and from Access.
    const brand = page.getByRole("link", { name: "Spectral Plane, home", exact: true });
    await folderCard("Work").getByRole("link").click();
    await page.waitForURL(/\/pages\?folder=/);
    await brand.click();
    await page.waitForURL((u) => u.pathname === "/pages" && u.search === "");
    await see(folderCard("Work"));
    await page.goto(`${stack.app}/access`);
    await brand.click();
    await page.waitForURL((u) => u.pathname === "/pages" && u.search === "");
    await see(page.getByRole("navigation", { name: "Folder path" }).getByText("Home", { exact: true }));
  });

  it("refuses a second folder of the same name with words, and renames one", async () => {
    await page.getByRole("button", { name: "New folder" }).click();
    const dialog = page.getByRole("alertdialog");
    await dialog.getByLabel("Folder name").fill(" work ");
    await dialog.getByRole("button", { name: "Create folder" }).click();
    await see(dialog.getByRole("alert"));
    await text(dialog.getByRole("alert"), "a folder with that name is in that place already");
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await count(page.getByRole("alertdialog"), 0);
    await openMenu(folderCard("Work"), "Rename");
    await page.getByRole("alertdialog").getByLabel("Folder name").fill("Projects");
    await page.getByRole("alertdialog").getByRole("button", { name: "Save name" }).click();
    await see(folderCard("Projects"));
    await count(folderCard("Work"), 0);
    await openMenu(folderCard("Projects"), "Rename");
    await page.getByRole("alertdialog").getByLabel("Folder name").fill("Work");
    await page.getByRole("alertdialog").getByRole("button", { name: "Save name" }).click();
    await see(folderCard("Work"));
  });

  it("drags a page card onto a folder with the mouse, and the drag does not open the page", async () => {
    await shot("folders-desktop-light");
    await page.emulateMedia({ colorScheme: "dark" });
    await page.locator("html.dark").waitFor({ state: "attached" });
    await shot("folders-desktop-dark");
    await page.emulateMedia({ colorScheme: "light" });
    await count(page.locator("html.dark"), 0);
    // Hold the folders' next read (T-0261): the page is moved already, its card is still on the screen, so the screen must not say so yet.
    const read = await holdRead("**/_api/folders");
    await drag(card("Alpha"), folderCard("Work"));
    await read.asked;
    await see(card("Alpha"));
    expect(await page.getByText("Moved the page Alpha to Work.").count()).toBe(0);
    read.release();
    await count(card("Alpha"), 0);
    // Only now: unrouting while the held read is still going on would answer it twice.
    await page.unroute("**/_api/folders");
    await see(page.getByRole("status").filter({ hasText: "Moved the page Alpha to Work." }));
    await text(folderCard("Work"), "1 page");
    expect(opened.map((p) => p.url())).toEqual([]);
    await folderCard("Work").getByRole("link").click();
    await see(card("Alpha"));
    // The page is still live at its link, and its comments, version and state are as they were.
    expect(await status(pages.Alpha.viewUrl)).toBe(200);
    await see(card("Alpha").getByText("v1"));
    // A click on the card still opens the page, now in the app's page view in this tab (T-0188).
    const list = page.url();
    await card("Alpha").getByRole("link").click();
    await page.waitForURL(`**/pages/${pages.Alpha.artifactId}`);
    await page.goBack();
    await page.waitForURL(list);
    await see(card("Alpha"));
    expect(opened.map((p) => p.url())).toEqual([]);
    await noViolations("drag a page");
  });

  it("drags up onto a step of the path, and a folder onto a folder", async () => {
    await drag(card("Alpha"), page.getByRole("navigation", { name: "Folder path" }).getByRole("link", { name: "Home", exact: true }));
    await count(card("Alpha"), 0);
    await goTop();
    await see(card("Alpha"));
    await folderCard("Work").getByRole("link").click();
    await see(folderCard("Plans"));
    await goTop();
    await newFolder("Ideas", "closed");
    await drag(folderCard("Ideas"), folderCard("Work"));
    await count(folderCard("Ideas"), 0);
    await folderCard("Work").getByRole("link").click();
    await see(folderCard("Ideas"));
    await goTop();
    await noViolations("drag up and nest");
  });

  it("puts a card back and says why when the server refuses the drop", async () => {
    // "Plans" is in Work. A second "Plans" at the top may not go into Work, where one is already.
    await newFolder("Plans", "closed");
    await drag(folderCard("Plans"), folderCard("Work"));
    await see(page.getByRole("alert").filter({ hasText: "a folder with that name is in that place already" }));
    await see(folderCard("Plans"));
    await text(folderCard("Work"), "3 folders");
    await noViolations("refused drop");
    await openMenu(folderCard("Plans"), "Delete");
    await page.getByRole("alertdialog").getByRole("button", { name: "Delete folder" }).click();
    await count(folderCard("Plans"), 0);
  });

  it("moves a page by keyboard alone: pick up, arrow to a folder, drop, and screen-reader words say what happens", async () => {
    const handle = card("Beta").getByRole("button", { name: "Move the page Beta" });
    await handle.focus();
    await focused(handle);
    expect(await handle.getAttribute("aria-roledescription")).toBe("draggable");
    await page.keyboard.press("Space");
    await text(live(), "Picked up the page Beta.");
    await arrowUntil("ArrowUp", "over the folder");
    await page.keyboard.press("Space");
    await text(live(), "Dropped the page Beta on the folder");
    await count(card("Beta"), 0);
    await see(page.getByRole("status").filter({ hasText: /Moved the page Beta to / }));
    // Escape puts a picked-up card back.
    const gamma = card("Gamma").getByRole("button", { name: "Move the page Gamma" });
    await gamma.focus();
    await page.keyboard.press("Space");
    // The sensor listens for the arrow keys only once the pick-up is announced.
    await text(live(), "Picked up the page Gamma.");
    await arrowUntil("ArrowUp", "over the folder");
    await page.keyboard.press("Escape");
    await text(live(), "was cancelled");
    await see(card("Gamma"));
    await noViolations("keyboard");
  });

  it("ticks several pages and moves them at once with the bar, and dragging one ticked card moves them all", async () => {
    await goTop();
    await see(card("Gamma"));
    await count(page.getByRole("region", { name: "Selected items" }), 0);
    await card("Gamma").getByLabel("Select the page Gamma").check();
    await card("Delta").getByLabel("Select the page Delta").check();
    await card("Alpha").getByLabel("Select the page Alpha").check();
    const bar = page.getByRole("region", { name: "Selected items" });
    await text(bar, "3 selected");
    await shot("folders-desktop-light-selected");
    await bar.getByRole("button", { name: "Move to…" }).click();
    await shot("folders-desktop-light-move");
    await choose("Work");
    await count(card("Gamma"), 0);
    await count(card("Delta"), 0);
    await count(card("Alpha"), 0);
    await count(bar, 0);
    await folderCard("Work").getByRole("link").click();
    for (const t of ["Gamma", "Delta", "Alpha", "Beta"]) await see(card(t));
    // Drag one of two ticked cards onto the path: both go up, the third stays.
    await card("Gamma").getByLabel("Select the page Gamma").check();
    await card("Delta").getByLabel("Select the page Delta").check();
    await drag(card("Gamma"), page.getByRole("navigation", { name: "Folder path" }).getByRole("link", { name: "Home", exact: true }));
    await count(card("Gamma"), 0);
    await count(card("Delta"), 0);
    await see(card("Alpha"));
    await goTop();
    await see(card("Gamma"));
    await see(card("Delta"));
    await noViolations("bulk");
  });

  it("moves a page and a folder with Move to… from the card menu, and the picker never offers a folder's own inside", async () => {
    await openMenu(card("Gamma"), "Move to…");
    await see(page.getByRole("alertdialog").getByRole("button", { name: /^Work/ }));
    await choose("Work");
    await count(card("Gamma"), 0);
    await openMenu(folderCard("Work"), "Move to…");
    const dialog = page.getByRole("alertdialog");
    for (const name of ["Work", "Plans", "Ideas"]) expect(await dialog.getByRole("button", { name: new RegExp(`^${name}`) }).first().isDisabled(), name).toBe(true);
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await count(page.getByRole("alertdialog"), 0);
    await folderCard("Work").getByRole("link").click();
    await openMenu(card("Gamma"), "Move to…");
    await choose("Plans");
    await count(card("Gamma"), 0);
    await noViolations("move to");
  });

  it("finds a page inside a folder from the top and says where it is", async () => {
    await goTop();
    await page.getByLabel("Search your pages by title").fill("gamma");
    await page.getByRole("button", { name: "Search", exact: true }).click();
    await see(card("Gamma"));
    await see(page.getByText("Searching every folder."));
    await see(card("Gamma").getByRole("link", { name: "Work / Plans" }));
    await text(card("Gamma"), "In");
    await shot("folders-desktop-light-search");
    await card("Gamma").getByRole("link", { name: "Work / Plans" }).click();
    await page.waitForURL(/folder=/);
    await see(card("Gamma"));
    await see(page.getByRole("navigation", { name: "Folder path" }).getByText("Plans"));
  });

  it("deletes a folder: what is in it moves up, no page is deleted, and every page is still served at its link", async () => {
    await goTop();
    await folderCard("Work").getByRole("link").click();
    await see(folderCard("Plans"));
    await openMenu(folderCard("Plans"), "Delete");
    const dialog = page.getByRole("alertdialog");
    await text(dialog, "Nothing in it is deleted");
    await text(dialog, "move up to");
    await dialog.getByRole("button", { name: "Delete folder" }).click();
    await count(page.getByRole("alertdialog"), 0);
    await count(folderCard("Plans"), 0);
    await see(card("Gamma"));
    await goTop();
    await openMenu(folderCard("Work"), "Delete");
    await page.getByRole("alertdialog").getByRole("button", { name: "Delete folder" }).click();
    await count(folderCard("Work"), 0);
    for (const title of ["Alpha", "Beta", "Gamma", "Delta"]) {
      await see(card(title));
      expect(await status(pages[title].viewUrl), title).toBe(200);
    }
    await see(page.getByRole("tab", { name: /Published 4/ }));
    await noViolations("delete");
  });

  it("does not show a folder that is not the person's", async () => {
    await page.goto(`${stack.app}/pages?folder=${crypto.randomUUID()}`);
    await see(page.getByText("That folder is not among yours."));
    await see(card("Alpha"));
  });
});

describe("folders on a phone, in both modes and both themes", () => {
  it("shows folders, the bar and Move to… at phone width with every target at least 40 px, and moves a page by long-press", async () => {
    const phone = await browser.newContext({ viewport: { width: 390, height: 800 }, isMobile: true, hasTouch: true, colorScheme: "light" });
    await phone.addInitScript(watchPolicy);
    const p = await phone.newPage();
    watch(p);
    p.setDefaultTimeout(8_000);
    await signIn(stack, p);
    await p.goto(`${stack.app}/pages`);
    await see(p.getByRole("heading", { name: "Pages", exact: true }));
    await p.getByRole("button", { name: "New folder" }).click();
    await p.getByRole("alertdialog").getByLabel("Folder name").fill("Trips");
    await p.getByRole("alertdialog").getByRole("button", { name: "Create folder" }).click();
    const folder = p.locator("[data-folder-card]").filter({ hasText: "Trips" });
    await see(folder);
    const pageCard = p.locator("[data-page-card]").filter({ hasText: "Alpha" });
    await see(pageCard);
    await pageCard.getByLabel("Select the page Alpha").check();
    await see(p.getByRole("region", { name: "Selected items" }));
    // The layout viewport is the screen's width: a long folder name (in this account there is one with markup in it) does not widen the page.
    expect(await p.evaluate(() => [innerWidth, document.documentElement.scrollWidth])).toEqual([390, 390]);
    const heights = await p.locator("main button:visible, main input:visible, main a.inline-flex:visible").evaluateAll((els) => els.map((e) => [e.textContent.trim() || e.getAttribute("aria-label") || e.id, Math.round(e.getBoundingClientRect().height)]));
    expect(heights.filter(([, h]) => h < 40)).toEqual([]);
    // The mode and the theme through the appearance menu, as a person sets them (the app keeps them itself).
    const appearance = async (name) => {
      await p.getByRole("button", { name: "Appearance" }).click();
      await p.getByRole("menuitemradio", { name }).click();
      await count(p.getByRole("menuitemradio", { name }), 0);
    };
    const shotPhone = async (name, mode, theme) => {
      await appearance(mode);
      await appearance(theme);
      await p.locator(mode === "Dark" ? "html.dark" : "html:not(.dark)").waitFor({ state: "attached" });
      await p.locator(`html[data-theme="${theme.toLowerCase()}"]`).waitFor({ state: "attached" });
      // Two frames, so that styles and transitions have settled before the picture.
      await p.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      if (SHOTS) await p.screenshot({ path: `${SHOTS}/${name}.png`, animations: "disabled" });
    };
    await shotPhone("folders-phone-light", "Light", "Normal");
    await shotPhone("folders-phone-dark", "Dark", "Normal");
    await shotPhone("folders-phone-dark-arcade", "Dark", "Arcade");
    await shotPhone("folders-phone-light-arcade", "Light", "Arcade");
    await appearance("Light");
    await appearance("Normal");
    await p.getByRole("button", { name: "Clear" }).click();
    // Long-press: a finger that stays down for a moment picks the card up; then it moves over the folder and lets go.
    const cdp = await phone.newCDPSession(p);
    // The newest page (Delta) is the card nearest the folders, so both are on a phone's screen at once.
    const lifted = p.locator("[data-page-card]").filter({ hasText: "Delta" });
    await p.evaluate(() => window.scrollTo(0, 0));
    const whole = await lifted.boundingBox();
    const a = { ...whole, height: Math.min(whole.height, 100) }; // T-0145: the path pushes the card's lower half off a phone's screen; the finger takes its top part
    const b = await folder.boundingBox();
    const at = (box, dy = 0) => [{ x: box.x + box.width / 2, y: box.y + box.height / 2 + dy, id: 1 }];
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: at(a) });
    await p.waitForTimeout(400);
    for (let i = 1; i <= 8; i++) {
      const to = { x: a.x + a.width / 2 + ((b.x + b.width / 2 - a.x - a.width / 2) * i) / 8, y: a.y + a.height / 2 + ((b.y + b.height / 2 - a.y - a.height / 2) * i) / 8, id: 1 };
      await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [to] });
    }
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await count(lifted, 0);
    await see(p.getByRole("status").filter({ hasText: "Moved the page Delta to Trips." }));
    const seen = await p.evaluate(() => window.__violations ?? []);
    expect(seen).toEqual([]);
    await phone.close();
  });
});
