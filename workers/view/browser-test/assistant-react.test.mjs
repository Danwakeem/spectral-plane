// T-0264: the assistant's screen in Chromium against both Workers under local 'npm run dev', the model a stand-in. The operator taps a
// suggestion, sends it, opens the page the reply links, and a second window hears the next message over the chat's socket, under the
// app's content security policy. Another account has no tab. GitHub is a stand-in. Waits are on locators and events only.
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { chromium } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startStack } from "./stack.mjs";

/** The operator is the account of the house's GitHub number, as the API's config names it. */
const HOUSE = Number(JSON.parse(await readFile(new URL("../../api/wrangler.jsonc", import.meta.url), "utf8")).vars.HOUSE_GITHUB_ID);
let stack, browser, github;
let who = { id: HOUSE, login: "operator" };
const violations = [];

async function standIn() {
  const tokens = new Map();
  let codes = 0;
  const server = createServer(async (request, response) => {
    const url = new URL(request.url, "http://stand-in");
    let body = "";
    for await (const chunk of request) body += chunk;
    if (request.method === "GET" && url.pathname === "/login/oauth/authorize") {
      const code = `assistant-code-${++codes}`;
      tokens.set(`gho_${code}`, who);
      const back = new URL(url.searchParams.get("redirect_uri"));
      back.searchParams.set("code", code);
      back.searchParams.set("state", url.searchParams.get("state"));
      return response.writeHead(302, { Location: back.toString() }).end();
    }
    if (request.method === "POST" && url.pathname === "/login/oauth/access_token") {
      const form = new URLSearchParams(body);
      response.setHeader("Content-Type", "application/json");
      return response.end(JSON.stringify({ access_token: `gho_${form.get("code")}`, token_type: "bearer", scope: "" }));
    }
    if (request.method === "GET" && url.pathname === "/user") {
      response.setHeader("Content-Type", "application/json");
      return response.end(JSON.stringify(tokens.get(/^Bearer (.+)$/.exec(request.headers.authorization ?? "")?.[1])));
    }
    response.writeHead(404).end();
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return server;
}

beforeAll(async () => {
  github = await standIn();
  stack = await startStack({ github: `http://127.0.0.1:${github.address().port}`, entries: { api: "../test/fixtures/assistant-api-entry.mjs" } });
  browser = await chromium.launch();
}, 180_000);

afterAll(async () => {
  await browser?.close();
  github?.close();
  await stack?.stop();
});

/** A signed-in window of its own, on a phone or a laptop, that records every breach of the content security policy. */
async function signedIn(person, viewport) {
  who = person;
  const context = await browser.newContext({ viewport, colorScheme: "light" });
  await context.addInitScript(() => document.addEventListener("securitypolicyviolation", (e) => console.error(`content security policy: ${e.violatedDirective} ${e.blockedURI}`)));
  context.on("console", (m) => /content security policy|refused to/i.test(m.text()) && violations.push(m.text()));
  context.on("weberror", (e) => violations.push(`pageerror ${e.error().message}`));
  const page = await context.newPage();
  page.setDefaultTimeout(8_000);
  await page.goto(`${stack.app}/`);
  await page.getByRole("link", { name: "Continue with GitHub" }).click();
  await page.waitForURL(`${stack.app}/pages`);
  return { context, page };
}
const see = (locator) => locator.first().waitFor({ state: "visible" });
const gone = (locator) => locator.first().waitFor({ state: "detached" });

describe("the assistant's screen", () => {
  it("makes a page from a tapped suggestion, shows the next message on a second window over the socket, and deletes the chat but not the page", async () => {
    const { context, page } = await signedIn({ id: HOUSE, login: "operator" }, { width: 1280, height: 800 });
    await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Assistant" }).click();
    await see(page.getByText("The page is private until you share it."));
    await see(page.getByText("Your words are sent to a model run by Cloudflare."));
    const suggestions = page.getByRole("list", { name: "Suggestions" }).getByRole("button");
    expect(await suggestions.count()).toBeGreaterThanOrEqual(8);
    const words = "A packing list for a weekend camping trip";
    const box = page.getByLabel("Your message to the assistant");
    await suggestions.filter({ hasText: words }).click();
    expect(await box.inputValue()).toBe(words);

    await box.press("Enter");
    const log = page.getByRole("log", { name: "Messages" });
    await see(log.getByText("I made a private page from the “List” template."));
    await page.waitForURL(/\/assistant\/[0-9a-f-]{36}$/);

    // A second window of the same session, on a phone: its socket is open before the next message is sent, and it is never reloaded.
    const second = await context.newPage();
    second.setDefaultTimeout(8_000);
    await second.setViewportSize({ width: 390, height: 844 });
    const socket = second.waitForEvent("websocket").then((ws) => ws.waitForEvent("framereceived"));
    await second.goto(page.url());
    await socket;
    const theirs = second.getByRole("log", { name: "Messages" });
    await see(theirs.getByText(words));
    await box.fill("Add a torch");
    await page.getByRole("button", { name: "Send" }).click();
    await see(theirs.getByText("Add a torch"));
    await see(theirs.getByText("I changed what the page says."));
    await see(log.getByText("I changed what the page says."));
    await second.close();

    await log.getByRole("link", { name: "Open the page" }).first().click();
    await page.waitForURL(/\/pages\/[0-9a-f-]{36}$/);
    await see(page.getByText("Camping trip"));

    await page.goto(`${stack.app}/assistant`);
    const chats = page.getByRole("navigation", { name: "Chats" });
    await chats.getByRole("button", { name: `Delete the chat “${words}”` }).click();
    await see(page.getByRole("alertdialog").getByText("The page it made stays in your Pages."));
    await page.getByRole("alertdialog").getByRole("button", { name: "Delete chat" }).click();
    await gone(chats.getByRole("link", { name: words }));
    await see(chats.getByText("No chats yet."));
    await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Pages" }).click();
    await see(page.getByRole("heading", { name: "Camping trip" }));
    expect(violations).toEqual([]);
    await context.close();
  });

  it("keeps the keyboard in the box, draws the words once, and takes a lost answer that arrived as sent", async () => {
    const { context, page } = await signedIn({ id: HOUSE, login: "operator" }, { width: 1280, height: 800 });
    await page.goto(`${stack.app}/assistant/new`);
    const box = page.getByLabel("Your message to the assistant");
    const send = page.getByRole("button", { name: "Send" });
    const log = page.getByRole("log", { name: "Messages" });
    const replies = log.getByRole("listitem").filter({ hasText: /^Assistant/ });
    const posts = [];
    page.on("request", (r) => r.method() === "POST" && posts.push(r.url()));
    const over = () => page.locator("#assistant-words:not([readonly])").waitFor();
    const focused = () => box.evaluate((node) => node === document.activeElement);

    // An Enter that ends a composition, as most browsers report it and as Safari does, is left to the input method.
    await box.fill("A list of camping things");
    const taken = await box.evaluate((node) =>
      [{ isComposing: true }, { keyCode: 229 }].map((shape) => !node.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true, ...shape }))),
    );
    expect(taken).toEqual([false, false]);
    expect(await box.inputValue()).toBe("A list of camping things");
    expect(posts).toEqual([]);

    // A new chat, sent with the button: the box of the new chat has the keyboard, through the turn and after the reply.
    await send.click();
    await page.waitForURL(/\/assistant\/[0-9a-f-]{36}$/);
    await see(replies.nth(0));
    await over();
    expect(await focused()).toBe(true);

    // The answer is held back until the socket has shown the reply. Every change of the list is counted.
    const words = "Add a torch";
    await log.evaluate((node, mine) => {
      window.seen = [];
      new MutationObserver(() => window.seen.push([...node.querySelectorAll("li")].filter((li) => li.textContent === `You${mine}`).length))
        .observe(node, { subtree: true, childList: true, characterData: true });
    }, words);
    let release;
    const held = new Promise((resolve) => (release = resolve));
    await page.route(/\/messages$/, async (route) => {
      const response = await route.fetch();
      await held;
      await route.fulfill({ response });
    }, { times: 1 });
    await box.fill(words);
    await send.click();
    await see(replies.nth(1));
    expect(await focused()).toBe(true);
    expect(await box.getAttribute("readonly")).not.toBeNull();
    release();
    await over();
    expect(await focused()).toBe(true);
    expect([...new Set(await page.evaluate(() => window.seen))]).toEqual([1]);

    // The turn runs and its answer is lost: the reply is there, so nothing is put back or warned of.
    await page.route(/\/messages$/, async (route) => {
      await route.fetch();
      await route.abort();
    }, { times: 1 });
    await box.fill("And a map");
    await box.press("Enter");
    await see(replies.nth(2));
    await over();
    expect(await box.inputValue()).toBe("");
    expect(await page.getByRole("alert").count()).toBe(0);
    expect(await focused()).toBe(true);

    // Lost before the turn ran: the words are back in the box, with why.
    await page.route(/\/messages$/, (route) => route.abort(), { times: 1 });
    await box.fill("And a stove");
    await box.press("Enter");
    await see(page.getByRole("alert").filter({ hasText: "No answer came back." }));
    expect(await box.inputValue()).toBe("And a stove");

    // Another window of the chat still hears that it was deleted.
    const second = await context.newPage();
    second.setDefaultTimeout(8_000);
    const socket = second.waitForEvent("websocket").then((ws) => ws.waitForEvent("framereceived"));
    await second.goto(page.url());
    await socket;
    await page.getByRole("navigation", { name: "Chats" }).getByRole("button", { name: /^Delete the chat/ }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Delete chat" }).click();
    await see(second.getByText("This chat was deleted."));
    expect(violations).toEqual([]);
    await context.close();
  });

  it("on a phone, only the message list scrolls and the box stays on the screen (T-0267)", async () => {
    const { context, page } = await signedIn({ id: HOUSE, login: "operator" }, { width: 390, height: 844 });
    const id = await page.evaluate(async () => {
      const { csrf } = await (await fetch("/_api/session")).json();
      const post = async (path, body) => (await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ csrf, ...body }) })).json();
      const { chat } = await post("/_api/agent/chats", {});
      for (let n = 1; n <= 8; n++) await post(`/_api/agent/chats/${chat.id}/messages`, { words: `Add item ${n} to the list of things to bring` });
      return chat.id;
    });
    await page.goto(`${stack.app}/assistant/${id}`);
    const log = page.getByRole("log", { name: "Messages" });
    await see(log.getByText("Add item 8 to the list of things to bring"));
    expect(await log.getByRole("listitem").count()).toBe(16);
    const sizes = () =>
      page.evaluate(() => {
        const list = document.querySelector('[role="log"]').closest(".overflow-y-auto");
        const d = document.scrollingElement;
        return { page: d.scrollHeight - d.clientHeight, list: list.scrollHeight - list.clientHeight, below: document.getElementById("assistant-words").getBoundingClientRect().bottom - d.clientHeight };
      });
    const tall = await sizes();
    expect(tall.page).toBe(0);
    expect(tall.list).toBeGreaterThan(0);
    expect(tall.below).toBeLessThan(0);
    // A short screen (a phone on its side, or large text): the same.
    await page.setViewportSize({ width: 390, height: 400 });
    const short = await sizes();
    expect(short.page).toBe(0);
    expect(short.below).toBeLessThan(0);
    expect(violations).toEqual([]);
    await context.close();
  });

  it("is not there for another account", async () => {
    const { context, page } = await signedIn({ id: 71264, login: "someone-else" }, { width: 1280, height: 800 });
    const asked = [];
    page.on("request", (r) => new URL(r.url()).pathname.startsWith("/_api/agent/") && asked.push(r.url()));
    await see(page.getByRole("heading", { name: "Pages", exact: true }));
    expect(await page.getByRole("link", { name: "Assistant" }).count()).toBe(0);
    await page.goto(`${stack.app}/assistant`);
    await see(page.getByText("The assistant is not available yet."));
    expect(asked).toEqual([]);
    await context.close();
  });
});
