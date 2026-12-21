// T-0133: the app never scrolls sideways. In Chromium against both Workers under local 'npm run dev' (the sign-in stand-in is as in pins-react.test.mjs),
// a person with a page whose title is one long word, a folder whose name is one long word, and a pinned page, walks every screen of the app at 390, 820 and
// 1180 wide (the phone menu, a card's menu, dialogs, the bar of ticked items and a drag included) and on each: no element that is seen reaches past the
// viewport or sticks out of its own box, the document is not wider than the screen, and trying to pan it sideways leaves scrollX at 0.
// Waits are on locators and events only.
import { openComments } from "./page-view.mjs";
import { createServer } from "node:http";
import { chromium } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { FOUNDER_KEY, startStack } from "./stack.mjs";

const LONG_TITLE = "Supercalifragilisticexpialidocious_unbroken_title_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const LONG_FOLDER = "Longfoldername_without_spaces_zzzzzzzzzzzzzzzz";
let stack, browser, github, state, publishKey;
const who = { id: 74001, login: "sideways-person" };
const tokens = new Map();
let codes = 0;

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

const bearer = (key) => ({ Authorization: `Bearer ${key}`, "Content-Type": "application/json" });
const see = (locator) => locator.first().waitFor({ state: "visible" });
const count = (locator, n) => expect.poll(() => locator.count(), { timeout: 8_000 }).toBe(n);
/** Once animations that end have ended and two frames have passed, what the page has laid out is what is measured. */
const settled = (p) =>
  p.evaluate(async () => {
    // A sheet or a menu that slides in is measured once it has arrived (animations that end; the pulse of a skeleton does not).
    await Promise.all(document.getAnimations().filter((a) => a.effect.getComputedTiming().iterations !== Infinity).map((a) => a.finished.catch(() => {})));
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });

/** What in the page reaches past the screen, or sticks out of its own box. Run in the page. */
function overflowing() {
  const vw = document.documentElement.clientWidth;
  const found = [];
  const name = (e) => `${e.tagName.toLowerCase()}${e.getAttribute("data-slot") ? `[${e.getAttribute("data-slot")}]` : ""}.${String(e.className).trim().split(/\s+/).slice(0, 3).join(".")}`;
  // An ancestor that clips (overflow other than visible) and is itself on the screen hides what is outside it.
  const clipped = (e) => {
    for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) {
      if (getComputedStyle(p).overflowX !== "visible") {
        const r = p.getBoundingClientRect();
        if (r.left >= -0.5 && r.right <= vw + 0.5) return true;
      }
    }
    return false;
  };
  for (const e of document.querySelectorAll("body *")) {
    const style = getComputedStyle(e);
    if (style.display === "none" || style.visibility === "hidden" || style.display === "contents" || style.opacity === "0") continue;
    const r = e.getBoundingClientRect();
    // Visually hidden things (screen-reader text, live regions) are a pixel or nothing, and clipped away.
    if (r.width <= 1 || r.height <= 1) continue;
    if ((r.right > vw + 0.5 || r.left < -0.5) && !clipped(e)) found.push(`${name(e)} spans ${Math.round(r.left)} to ${Math.round(r.right)} of ${vw}`);
    else if (style.overflowX === "visible" && e.clientWidth > 0 && e.scrollWidth > e.clientWidth + 1 && style.display !== "inline") found.push(`${name(e)} has content wider than itself (${e.scrollWidth} in ${e.clientWidth})`);
  }
  return found;
}

/** The whole check on the screen as it is now; `label` names the screen in a failure. */
async function noSideways(p, label) {
  await settled(p);
  const width = await p.evaluate(() => document.documentElement.clientWidth);
  expect(await p.evaluate(overflowing), `${label} @${width}: elements past the screen`).toEqual([]);
  expect(await p.evaluate(() => document.documentElement.scrollWidth), `${label} @${width}: scrollWidth`).toBe(width);
}

/** Tries every way a person or a browser has of panning the document sideways, then reads where it is. */
async function cannotPan(p, label) {
  await p.evaluate(() => {
    const wide = document.createElement("div");
    wide.id = "wide-probe";
    wide.setAttribute("aria-hidden", "true");
    wide.style.width = "4000px"; // set from script: allowed by the policy, which blocks style attributes in markup
    wide.style.height = "1px";
    document.getElementById("root").append(wide);
  });
  await p.mouse.move(5, 300);
  await p.mouse.wheel(400, 0);
  await p.evaluate(() => {
    window.scrollTo(400, 0);
    document.documentElement.scrollLeft = 400;
    document.scrollingElement.scrollBy(400, 0);
  });
  await settled(p);
  expect(await p.evaluate(() => [window.scrollX, document.documentElement.scrollLeft, document.body.scrollLeft]), `${label}: scroll position after trying to pan`).toEqual([0, 0, 0]);
  await p.evaluate(() => document.getElementById("wide-probe").remove());
}

const card = (p, title) => p.locator("[data-page-card]").filter({ has: p.getByRole("heading").filter({ hasText: title }) });
const goTop = async (p, stack) => {
  await p.goto(`${stack.app}/pages`);
  await see(p.getByRole("heading", { name: "Pages", exact: true }));
  await see(p.locator("[data-page-card]"));
};

beforeAll(async () => {
  github = await standIn();
  stack = await startStack({ github: `http://127.0.0.1:${github.address().port}` });
  browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1180, height: 900 } });
  const page = await context.newPage();
  page.setDefaultTimeout(8_000);
  await page.goto(`${stack.app}/`);
  await page.getByRole("link", { name: "Continue with GitHub" }).click();
  await page.waitForURL(`${stack.app}/pages`);
  const accountId = (await stack.query("SELECT id FROM accounts WHERE github_id = ?", who.id))[0].id;
  await stack.query("UPDATE accounts SET new_pages = 'public' WHERE id = ?", accountId);
  const key = (await (await fetch(`${stack.api}/v1/accounts/${accountId}/keys`, { method: "POST", headers: bearer(FOUNDER_KEY), body: "{}" })).json()).key;
  publishKey = key;
  for (const title of ["Alpha with a title of ordinary words that is long enough to run to a second line", "Beta", LONG_TITLE, "Delta"]) {
    const response = await fetch(`${stack.api}/v1/artifacts`, {
      method: "POST",
      headers: bearer(key),
      body: JSON.stringify({ title, html: `<!doctype html><title>t</title><meta name="description" content="d"><meta property="og:title" content="t"><meta property="og:description" content="d"><p id=hello>hello</p>` }),
    });
    expect(response.status).toBe(201);
  }
  await goTop(page, stack);
  await page.getByRole("button", { name: "New folder" }).click();
  const dialog = page.getByRole("alertdialog");
  await dialog.getByLabel("Folder name").fill(LONG_FOLDER);
  await dialog.getByRole("button", { name: "Create folder" }).click();
  await page.getByRole("alertdialog").waitFor({ state: "detached" });
  await see(page.locator("[data-folder-card]"));
  // A pinned page, and one with a folder to go to: the screens of the contract all have something on them.
  await card(page, "Beta").getByRole("button", { name: "Pin Beta", exact: true }).click();
  await see(page.locator("[data-pin-tile]"));
  // An archived page, so that Archived has a card on it.
  await card(page, "Delta").getByRole("button", { name: /^Actions for/ }).click();
  await page.getByRole("menuitem", { name: "Archive" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Archive" }).click();
  await page.getByRole("alertdialog").waitFor({ state: "detached" });
  state = await context.storageState();
  await context.close();
}, 180_000);

afterAll(async () => {
  await browser?.close();
  github?.close();
  await stack?.stop();
});

// T-0154: three combinations, not six (the test audit, R-0023 C2): the phone in the dark Arcade look, and the tablet and the laptop in the light Normal look.
const COMBOS = [
  { width: 390, scheme: "dark", theme: "arcade" },
  { width: 820, scheme: "light", theme: "normal" },
  { width: 1180, scheme: "light", theme: "normal" },
];

for (const { width, scheme, theme } of COMBOS) {
  describe(`at ${width} wide, ${scheme}, ${theme}`, () => {
    let context, page;
    const here = (screen) => `${screen} (${width}, ${scheme}, ${theme})`;
    beforeAll(async () => {
      context = await browser.newContext({ viewport: { width, height: 900 }, storageState: state, colorScheme: scheme });
      await context.addInitScript((value) => localStorage.setItem("spectral-theme", value), theme);
      page = await context.newPage();
      page.setDefaultTimeout(8_000);
    });
    afterAll(async () => {
      await context?.close();
    });

    it("Pages with pages, a folder and a pinned page; a folder; search; Archived", async () => {
      await goTop(page, stack);
      await see(page.locator("[data-pinned-section]"));
      await noSideways(page, here("Pages"));
      await cannotPan(page, here("Pages"));
      await page.locator("[data-folder-card]").getByRole("link").click();
      await page.waitForURL(/\?folder=/);
      await see(page.getByText("This folder is empty"));
      await noSideways(page, here("inside a folder"));
      await goTop(page, stack);
      await page.getByRole("searchbox").fill("Supercali");
      await page.getByRole("button", { name: "Search" }).click();
      await page.waitForURL(/q=Supercali/);
      await see(card(page, "Supercali"));
      await noSideways(page, here("search results"));
      await goTop(page, stack);
      await page.getByRole("tab", { name: /Archived/ }).click();
      await see(card(page, "Delta"));
      await noSideways(page, here("Archived"));
    });

    it("Access and Account", async () => {
      for (const [path, heading] of [["/access", "Access"], ["/account", "Account"]]) {
        await page.goto(`${stack.app}${path}`);
        await see(page.getByRole("heading", { name: heading, exact: true }));
        await noSideways(page, here(heading));
        await cannotPan(page, here(heading));
      }
    });

    it("the menus: the phone menu, the appearance menu, the account menu and a card's menu", async () => {
      await goTop(page, stack);
      if (width < 768) {
        await page.getByRole("button", { name: "Open menu" }).click();
        await see(page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Account" }));
        await noSideways(page, here("the phone menu"));
        await page.keyboard.press("Escape");
      } else {
        await page.getByRole("button", { name: "Account menu" }).click();
        await see(page.getByRole("menuitem").first());
        await noSideways(page, here("the account menu"));
        await page.keyboard.press("Escape");
      }
      await page.getByRole("button", { name: "Appearance" }).click();
      await see(page.getByRole("menuitemradio").first());
      await noSideways(page, here("the appearance menu"));
      await page.keyboard.press("Escape");
      await card(page, "Supercali").first().getByRole("button", { name: /^Actions for/ }).click();
      await see(page.getByRole("menuitem", { name: "Archive" }));
      await noSideways(page, here("a card's menu"));
      await page.keyboard.press("Escape");
    });

    it("dialogs and the bar of ticked items, with the long title and the long folder name in their words", async () => {
      await goTop(page, stack);
      await card(page, "Supercali").first().getByRole("button", { name: /^Actions for/ }).click();
      await page.getByRole("menuitem", { name: "Archive" }).click();
      await see(page.getByRole("alertdialog"));
      await noSideways(page, here("the Archive dialog"));
      await page.keyboard.press("Escape");
      await count(page.getByRole("alertdialog"), 0);
      await page.getByRole("button", { name: "New folder" }).click();
      await see(page.getByRole("alertdialog"));
      await noSideways(page, here("the New folder dialog"));
      await page.keyboard.press("Escape");
      await count(page.getByRole("alertdialog"), 0);
      const folder = page.locator("[data-folder-card]");
      await folder.getByRole("button", { name: /^Actions for/ }).click();
      await page.getByRole("menuitem", { name: "Delete" }).click();
      await see(page.getByRole("alertdialog"));
      await noSideways(page, here("the Delete folder dialog"));
      await page.keyboard.press("Escape");
      await count(page.getByRole("alertdialog"), 0);
      // Ticked: the bar, and the Move dialog titled with the long title.
      await card(page, "Supercali").first().getByLabel(/^Select the page/).check();
      const bar = page.getByRole("region", { name: "Selected items" });
      await see(bar);
      await noSideways(page, here("the bar of ticked items"));
      // Below md the bar is one row and Move to… is the first item of its Actions menu; from md up it is a button (T-0141).
      const actions = bar.getByRole("button", { name: "Actions for the selected items" });
      if (await actions.isVisible()) {
        await actions.click();
        await see(page.getByRole("menuitem", { name: "Move to…" }));
        await noSideways(page, here("the Actions menu of the bar"));
        await page.getByRole("menuitem", { name: "Move to…" }).click();
      } else {
        await bar.getByRole("button", { name: "Move to…" }).click();
      }
      await see(page.getByRole("alertdialog"));
      await noSideways(page, here("the Move dialog"));
      await page.keyboard.press("Escape");
      await count(page.getByRole("alertdialog"), 0);
      await bar.getByRole("button", { name: "Clear" }).click();
    });

    it("what the screen says after a change, with the long title in it", async () => {
      await goTop(page, stack);
      await card(page, "Supercali").first().getByRole("button", { name: `Pin ${LONG_TITLE}`, exact: true }).click();
      await see(page.getByRole("status").filter({ hasText: "Pinned" }));
      await noSideways(page, here("the notice after pinning"));
      await page.getByRole("button", { name: `Unpin ${LONG_TITLE}`, exact: true }).first().click();
      await count(page.locator("[data-pin-tile]").filter({ hasText: "Supercali" }), 0);
    });

    it("during a drag, with the card taken to each edge of the screen", async () => {
      await goTop(page, stack);
      const from = card(page, "Supercali").first();
      await from.scrollIntoViewIfNeeded();
      const a = await from.boundingBox();
      await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
      await page.mouse.down();
      await page.mouse.move(a.x + a.width / 2 + 14, a.y + a.height / 2 + 14, { steps: 4 });
      for (const x of [width - 2, 2]) {
        await page.mouse.move(x, a.y + 30, { steps: 8 });
        await noSideways(page, here(`a drag to x=${x}`));
      }
      await page.mouse.up();
    });

    it("the commenting view", async () => {
      await goTop(page, stack);
      await card(page, "Supercali").first().getByRole("button", { name: /^Actions for/ }).click();
      await page.getByRole("menuitem", { name: "Comments" }).click();
      await page.waitForURL(/\/pages\/[0-9a-f-]{36}/);
      await see(page.getByRole("heading", { name: /Supercali/ }));
      await noSideways(page, here("the commenting view"));
      await cannotPan(page, here("the commenting view"));
      // T-0180: the comments are closed on arrival; open (a panel beside the page, a sheet over it on a phone), nothing scrolls sideways either.
      await openComments(page);
      await noSideways(page, here("the commenting view, comments open"));
    });
  });
}

// Many pins: more tiles than fit a phone's width. The strip scrolls inside itself; the page does not.
describe("many pinned pages at 390 wide", () => {
  const MANY = 8;
  let context, page;
  beforeAll(async () => {
    for (let n = 1; n <= MANY; n++) {
      const response = await fetch(`${stack.api}/v1/artifacts`, {
        method: "POST",
        headers: bearer(publishKey),
        body: JSON.stringify({ title: `Many pins ${n}`, html: `<!doctype html><title>t</title><meta name="description" content="d"><meta property="og:title" content="t"><meta property="og:description" content="d"><p>hello</p>` }),
      });
      expect(response.status).toBe(201);
    }
    context = await browser.newContext({ viewport: { width: 390, height: 844 }, storageState: state, colorScheme: "dark" });
    await context.addInitScript(() => localStorage.setItem("spectral-theme", "arcade"));
    page = await context.newPage();
    page.setDefaultTimeout(8_000);
  }, 60_000);
  afterAll(async () => {
    await context?.close();
  });

  it("the strip runs past the screen inside itself, and the page does not scroll sideways", async () => {
    await goTop(page, stack);
    for (let n = 1; n <= MANY; n++) {
      await card(page, `Many pins ${n}`).getByRole("button", { name: `Pin Many pins ${n}`, exact: true }).click();
      await count(page.locator("[data-pin-tile]"), n + 1);
    }
    const strip = page.locator("[data-pinned-strip]");
    expect(await strip.evaluate((e) => e.scrollWidth > e.clientWidth + 50), "the pins overflow the strip").toBe(true);
    await noSideways(page, "Pages with many pins (390, dark, arcade)");
    await cannotPan(page, "Pages with many pins (390, dark, arcade)");
  });
});

// Moved here from app-design.test.mjs (T-0154, R-0023 C4): the server-rendered pages of the app, which have no script, do not scroll sideways at 390:
// the home page, and the page that shows a new key once.
describe("the server-rendered pages at 390 wide", () => {
  let context, page;
  beforeAll(async () => {
    context = await browser.newContext({ viewport: { width: 390, height: 844 }, storageState: state });
    page = await context.newPage();
    page.setDefaultTimeout(8_000);
  });
  afterAll(async () => {
    await context?.close();
  });
  const sideways = () => page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);

  it("the home page has nothing scrolling sideways", async () => {
    await page.goto(`${stack.app}/`);
    expect(await sideways()).toBe(false);
  });

  it("the key shown once, in its dialog, fits the dialog, with no sideways scroll", async () => {
    await page.goto(`${stack.app}/access`);
    await page.getByRole("button", { name: "Make a key" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Name").fill("phone key");
    await dialog.getByRole("button", { name: "Make a key" }).click();
    await dialog.locator("[data-key-text]").waitFor();
    expect(await sideways()).toBe(false);
    // The long key wraps inside the dialog: its box is not wider than the dialog's.
    const fits = await dialog.evaluate((d) => d.querySelector("[data-key-text]").scrollWidth <= d.clientWidth && d.scrollWidth <= d.clientWidth);
    expect(fits).toBe(true);
    expect(await dialog.textContent()).toContain("cannot be shown again");
  });
});
