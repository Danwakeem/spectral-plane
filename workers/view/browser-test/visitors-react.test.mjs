// T-0148 (R-0022 §2.1): "Anyone with the link can change its data", in Chromium against both Workers under local 'npm run dev' (the sign-in stand-in is as in
// pins-react.test.mjs). A person makes a page public from its menu with the box unticked: a visitor with the link sees its state and the example's own button is
// hidden ("View only"); ticked, the button saves again. The menu of a public page lets them allow or stop it; making a page private clears it, and making it
// public again does not reopen it. Waits are on locators and events only.
import { createServer } from "node:http";
import { chromium } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { STATE_PAGE_EXAMPLE } from "../../../packages/core/src/state-example.ts";
import { FOUNDER_KEY, startStack } from "./stack.mjs";

let stack, browser, context, page, visitor, github;
const who = { id: 74001, login: "visitors-person" };
const tokens = new Map();
let codes = 0;
const violations = [];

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


beforeAll(async () => {
  github = await standIn();
  stack = await startStack({ github: `http://127.0.0.1:${github.address().port}` });
  browser = await chromium.launch();
  context = await browser.newContext({ viewport: { width: 1280, height: 1000 }, colorScheme: "light" });
  page = await context.newPage();
  page.on("pageerror", (e) => violations.push(`pageerror ${e.message}`));
  page.setDefaultTimeout(10_000);
  // A visitor: another browser context, with no cookie of the app.
  visitor = await (await browser.newContext()).newPage();
  visitor.setDefaultTimeout(10_000);
}, 180_000);

afterAll(async () => {
  await browser?.close();
  github?.close();
  await stack?.stop();
});

const bearer = (key) => ({ Authorization: `Bearer ${key}`, "Content-Type": "application/json" });
const META = '<title>t</title><meta name="description" content="d"><meta property="og:title" content="t"><meta property="og:description" content="d">';
async function publishAs(key, title) {
  const made = await fetch(`${stack.api}/v1/artifacts`, { method: "POST", headers: bearer(key), body: JSON.stringify({ title, html: `<!doctype html>${META}<body>${STATE_PAGE_EXAMPLE}` }) });
  expect(made.status).toBe(201);
  const { artifactId } = await made.json();
  const slot = await fetch(`${stack.api}/v1/artifacts/${artifactId}/state`, { method: "POST", headers: bearer(key), body: JSON.stringify({ key: "wish", value: { text: "free" }, baseSeq: 0 }) });
  expect(slot.status).toBe(200);
  return artifactId;
}
const card = (title) => page.locator("[data-page-card]").filter({ has: page.getByRole("heading").filter({ hasText: title }) });
const see = (locator) => locator.first().waitFor({ state: "visible" });
// Writes land after the screen answers, so every poll waits as long as the file's other waits (vitest's default of 1 s fails under load).
const settle = (read) => expect.poll(read, { timeout: 10_000 });
const count = (locator, n) => settle(() => locator.count()).toBe(n);
const openMenu = (title) => card(title).getByRole("button", { name: /^Actions for/ }).click();
const column = async (id) => (await stack.query("SELECT visitor_edits AS v FROM artifacts WHERE id = ?", id))[0].v;
const guestChanges = async (id) => (await stack.query("SELECT COUNT(*) AS n FROM state_changes WHERE artifact_id = ? AND created_by = 'guest'", id))[0].n;
const linkOf = async (id) => (await stack.query("SELECT link_id FROM links WHERE artifact_id = ?", id))[0].link_id;
const SENTENCE = "They can change what the page saves, such as ticks and votes, but not how it looks.";

/** The page as a visitor with the link sees it, read fresh. */
async function visit(id) {
  await visitor.goto(`${stack.view}/a/${await linkOf(id)}`);
  await visitor.waitForFunction(() => document.getElementById("out").textContent !== "loading");
}

let accountId, key;
describe("anyone with the link can change its data", () => {
  it("is off when a page is made public with the box unticked: the visitor sees it, the button is hidden, the menu offers to allow it", async () => {
    await page.goto(`${stack.app}/`);
    await page.getByRole("link", { name: "Continue with GitHub" }).click();
    await page.waitForURL(`${stack.app}/pages`);
    accountId = (await stack.query("SELECT id FROM accounts WHERE github_id = ?", who.id))[0].id;
    key = (await (await fetch(`${stack.api}/v1/accounts/${accountId}/keys`, { method: "POST", headers: bearer(FOUNDER_KEY), body: "{}" })).json()).key;
    const id = await publishAs(key, "Votes");
    await page.goto(`${stack.app}/pages`);
    await see(card("Votes"));
    // Private: no menu item about visitors.
    await openMenu("Votes");
    await count(page.getByRole("menuitem", { name: /visitors/i }), 0);
    await page.getByRole("menuitem", { name: "Make public…" }).click();
    const dialog = page.getByRole("alertdialog");
    const box = dialog.getByRole("checkbox", { name: "Anyone with the link can change its data" });
    await see(box);
    expect(await box.isChecked()).toBe(false);
    await see(dialog.getByText(SENTENCE));
    await dialog.getByRole("button", { name: "Make public" }).click();
    await see(card("Votes").locator('[data-visibility="public"]'));
    expect(await column(id)).toBeNull();
    await visit(id);
    expect(await visitor.textContent("#out")).toBe("free");
    expect(await visitor.textContent("#view")).toBe("View only");
    expect(await visitor.locator("#take").isVisible()).toBe(false);
    expect(await guestChanges(id)).toBe(0);
  });

  it("is turned on from the menu with a confirmation, and the page's own button saves again", async () => {
    const [{ id }] = await stack.query("SELECT id FROM artifacts WHERE owner = ?", accountId);
    // The card's mark says view only (T-0153); a private page has none (checked at the end).
    const mark = card("Votes").locator("[data-visitors-mark]");
    expect(await mark.getAttribute("data-visitors-mark")).toBe("off");
    expect(await mark.getAttribute("aria-label")).toBe("Visitors can only view Votes's data. Let them change it…");
    expect(await mark.getAttribute("aria-pressed")).toBe("false");
    await openMenu("Votes");
    await page.getByRole("menuitem", { name: "Let visitors change data…" }).click();
    const dialog = page.getByRole("alertdialog");
    await see(dialog.getByText(SENTENCE));
    // Cancel changes nothing.
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await count(page.getByRole("alertdialog"), 0);
    expect(await column(id)).toBeNull();
    await openMenu("Votes");
    await page.getByRole("menuitem", { name: "Let visitors change data…" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Let visitors change data" }).click();
    await count(page.getByRole("alertdialog"), 0);
    await settle(() => column(id)).toBe("on");
    await visit(id);
    expect(await visitor.textContent("#view")).toBe("");
    await visitor.locator("#take").click();
    await visitor.waitForFunction(() => document.getElementById("out").textContent === "taken");
    expect(await guestChanges(id)).toBe(1);
    // The mark now says visitors can change data, and pressing it stops it at once, as the menu item does.
    await settle(() => mark.getAttribute("data-visitors-mark")).toBe("on");
    expect(await mark.getAttribute("aria-pressed")).toBe("true");
    expect(await mark.getAttribute("aria-label")).toBe("Visitors can change Votes's data. Stop them…");
    await mark.click();
    await settle(() => column(id)).toBeNull();
    await settle(() => mark.getAttribute("data-visitors-mark")).toBe("off");
    // Back on for the next test, through the mark: pressing it while off asks first, as the menu item does.
    await mark.click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Let visitors change data" }).click();
    await settle(() => column(id)).toBe("on");
  });

  it("is stopped from the menu at once; making the page private clears it, and making it public again does not reopen it", async () => {
    const [{ id }] = await stack.query("SELECT id FROM artifacts WHERE owner = ?", accountId);
    await openMenu("Votes");
    await page.getByRole("menuitem", { name: "Stop visitors changing data" }).click();
    await settle(() => column(id)).toBeNull();
    await visit(id);
    expect(await visitor.textContent("#view")).toBe("View only");
    expect(await visitor.locator("#take").isVisible()).toBe(false);
    // On again, then private: the column is cleared at once.
    await openMenu("Votes");
    await page.getByRole("menuitem", { name: "Let visitors change data…" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Let visitors change data" }).click();
    await settle(() => column(id)).toBe("on");
    await openMenu("Votes");
    await page.getByRole("menuitem", { name: "Make private…" }).click();
    // Switching to private shows no box.
    await count(page.getByRole("alertdialog").getByRole("checkbox"), 0);
    await page.getByRole("alertdialog").getByRole("button", { name: "Make private" }).click();
    await see(card("Votes").locator('[data-visibility="restricted"]'));
    await count(card("Votes").locator("[data-visitors-mark]"), 0);
    expect(await column(id)).toBeNull();
    await openMenu("Votes");
    await page.getByRole("menuitem", { name: "Make public…" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Make public" }).click();
    await see(card("Votes").locator('[data-visibility="public"]'));
    expect(await column(id)).toBeNull();
  });

  it("is turned on in one step by ticking the box in Make public…", async () => {
    const id = await publishAs(key, "Ticked");
    await page.goto(`${stack.app}/pages`);
    await openMenu("Ticked");
    await page.getByRole("menuitem", { name: "Make public…" }).click();
    const dialog = page.getByRole("alertdialog");
    await dialog.getByRole("checkbox", { name: "Anyone with the link can change its data" }).click();
    await dialog.getByRole("button", { name: "Make public" }).click();
    await see(card("Ticked").locator('[data-visibility="public"]'));
    await settle(() => column(id)).toBe("on");
    await visit(id);
    await visitor.locator("#take").click();
    await visitor.waitForFunction(() => document.getElementById("out").textContent === "taken");
    expect(await guestChanges(id)).toBe(1);
    // The menu now offers to stop it.
    await openMenu("Ticked");
    await see(page.getByRole("menuitem", { name: "Stop visitors changing data" }));
    expect(violations).toEqual([]);
  });
});
