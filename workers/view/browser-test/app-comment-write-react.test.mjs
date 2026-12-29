// T-0121 (R-0019 B3): writing from the commenting view, in Chromium against both Workers under local 'npm run dev' (the T-0107 stack: GitHub
// is a stand-in on another site). A person picks a part of their page, comments on it or on the whole page, replies, resolves and reopens,
// copies a request for their agent, and does the same on a phone. Then a hostile page, written by an agent, tries what a page can try
// beside controls that write with the person's session: forged bridge messages, taking the keyboard focus in a loop, and overwriting
// the clipboard. Waits are on locators, events and polled values only (FDN-027).
import { build } from "esbuild";
import { mkdir } from "node:fs/promises";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { pageCommentsLib } from "../../api/src/page-comments-lib.js";
import { META } from "../test/workers.mjs";
import { openComments, openMenu, pressMenu, setSwitch } from "./page-view.mjs";
import { FOUNDER_KEY, listenOnFreePort, startStack } from "./stack.mjs";
import { openThread } from "./chat-view.mjs";

const here = (path) => fileURLToPath(new URL(path, import.meta.url));
const SHOTS = process.env.T0121_SHOTS;
const ask = pageCommentsLib().askText;
let stack, browser, context, page, github, hostServer, hostJs;
const who = { id: 71210, login: "writer-person" };
const tokens = new Map();
let codes = 0;

async function standIn() {
  const server = createServer(async (request, response) => {
    const url = new URL(request.url, "http://stand-in");
    let body = "";
    for await (const chunk of request) body += chunk;
    if (request.method === "GET" && url.pathname === "/login/oauth/authorize") {
      const code = `write-code-${++codes}`;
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

let hostPort;
beforeAll(async () => {
  github = await standIn();
  stack = await startStack({ github: `http://127.0.0.1:${github.address().port}` });
  hostJs = (await build({ entryPoints: [here("chat-preview-host/host.js")], bundle: true, write: false, format: "esm", logLevel: "silent" })).outputFiles[0].text;
  hostServer = createServer((request, response) => {
    if (request.url === "/host.js") return response.writeHead(200, { "content-type": "text/javascript" }).end(hostJs);
    response.writeHead(200, { "content-type": "text/html" }).end('<!DOCTYPE html><body><script type="module" src="/host.js"></script></body>');
  });
  await listenOnFreePort(hostServer, "localhost");
  hostPort = hostServer.address().port;
  browser = await chromium.launch();
  context = await browser.newContext({ viewport: { width: 1280, height: 900 }, colorScheme: "light" });
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: stack.app });
  page = await context.newPage();
  page.setDefaultTimeout(8_000);
}, 180_000);

afterAll(async () => {
  await browser?.close();
  github?.close();
  hostServer?.close();
  await stack?.stop();
});

const bearer = (key) => ({ Authorization: `Bearer ${key}`, "Content-Type": "application/json" });
async function publishAs(key, title, html) {
  const response = await fetch(`${stack.api}/v1/artifacts`, { method: "POST", headers: bearer(key), body: JSON.stringify({ title, html }) });
  expect(response.status).toBe(201);
  return response.json();
}
const see = (locator) => locator.first().waitFor({ state: "visible" });
const count = (locator, n) => expect.poll(() => locator.count(), { timeout: 8_000 }).toBe(n);
// Playwright's own matchers are not in vitest: each is a polled read of the same thing.
const text = (locator, wanted) => expect.poll(async () => (await locator.first().textContent()).trim(), { timeout: 8_000 }).toBe(wanted);
const contains = (locator, part) => expect.poll(async () => await locator.first().textContent(), { timeout: 8_000 }).toContain(part);
const focused = (locator) => expect.poll(() => locator.evaluate((el) => el === document.activeElement), { timeout: 8_000 }).toBe(true);
const value = (locator, wanted) => expect.poll(() => locator.inputValue(), { timeout: 8_000 }).toBe(wanted);
const disabled = (locator) => expect.poll(() => locator.isDisabled(), { timeout: 8_000 }).toBe(true);
const attr = (locator, name, wanted) => expect.poll(() => locator.getAttribute(name), { timeout: 8_000 }).toBe(wanted);
const poll = (fn, wanted) => expect.poll(fn, { timeout: 8_000 }).toEqual(wanted);
const frameOf = (p = page) => p.frameLocator('iframe[title="Your page"]');
const bubbles = (frame) => frame.locator("button[data-n]");
const bubbleNumbers = async (frame) => (await bubbles(frame).evaluateAll((all) => all.map((b) => Number(b.dataset.n)))).sort();
const shot = async (p, name) => {
  if (!SHOTS) return;
  await mkdir(SHOTS, { recursive: true });
  await p.screenshot({ path: `${SHOTS}/${name}.png`, animations: "disabled" });
};
/** What the database holds of a page's comments: the rows the person's own session wrote. */
const rows = (artifactId) => stack.query("SELECT t.number, c.body, c.via, c.via_name, c.typed, c.label FROM comments c JOIN comment_threads t ON t.id = c.thread_id WHERE c.artifact_id = ? ORDER BY c.rowid", artifactId);
const writes = async (artifactId) => (await stack.query("SELECT COUNT(*) AS n FROM comment_changes WHERE artifact_id = ?", artifactId))[0].n;

const PLAN = (extra = "") => `<!doctype html><html><head><meta charset="utf-8">${META}<link rel="stylesheet" href="/_sdk/@speck/look@0.2.0/look.css"><title>Quarterly plan</title></head>
<body><header id="top"><h1>Quarterly plan</h1><p>What the next three months hold, and what they cost.</p></header>
<section id="costs"><h2>Costs</h2><p>Hosting stays under fifteen dollars a month. Nothing else is bought.</p><ul id="lines"><li>Domain</li><li>Storage</li><li>Workers</li></ul></section>
<section id="risks"><h2>Risks</h2><p id="one-person">One person runs all of it, so a bad week stops everything.</p></section>${extra}</body></html>`;

let key, accountId, plan;
const bar = () => page.getByRole("button", { name: "Comment", exact: true });
/** "Comment", then a click on a part of the page, then the compose card is up. */
async function pick(p, frame, selector) {
  await p.getByRole("button", { name: "Comment", exact: true }).click();
  await see(p.locator("[data-hint]"));
  await frame.locator(selector).click();
  await see(p.locator("[data-compose]"));
}
const openView = async (p, artifactId) => {
  await p.goto(`${stack.app}/pages/${artifactId}`);
  await see(frameOf(p).locator("h1"));
};
async function signIn(p) {
  await p.goto(`${stack.app}/`);
  await p.getByRole("link", { name: "Continue with GitHub" }).click();
  await p.waitForURL(`${stack.app}/pages`);
}

describe("writing from the view", () => {
  it("picks a part, saves, and shows bubble #1 labelled You; Escape and Cancel drop the note; the whole page, a reply, Resolve and Reopen work", async () => {
    await signIn(page);
    [{ id: accountId }] = await stack.query("SELECT id FROM accounts WHERE github_id = ?", who.id);
    key = (await (await fetch(`${stack.api}/v1/accounts/${accountId}/keys`, { method: "POST", headers: bearer(FOUNDER_KEY), body: "{}" })).json()).key;
    plan = await publishAs(key, "Quarterly plan", PLAN());
    await openView(page, plan.artifactId);
    const frame = frameOf();
    await count(bubbles(frame), 0);
    // Comment: the crosshair, the hint, and no compose card yet.
    await bar().click();
    await see(page.locator("[data-hint]"));
    await see(page.getByText("Click the part of the page you mean, or comment on the whole page."));
    await expect.poll(() => frame.locator("html").evaluate((el) => el.style.cursor)).toBe("crosshair");
    await count(page.locator("[data-compose]"), 0);
    // A click on a part: the compose card shows what is recorded, before anything is saved.
    await frame.locator("#lines li").first().click();
    await see(page.locator("[data-compose]"));
    await text(page.locator("[data-snapshot]"), "Domain");
    expect(await writes(plan.artifactId)).toBe(0);
    // The page is put away while writing, and the note has the keyboard.
    await see(page.locator("[data-frame-still]"));
    await count(page.locator('iframe[title="Your page"]'), 0);
    await focused(page.locator("#compose-note"));
    // Larger part: the parent, as recorded (the list, then the whole section). The tick box is off.
    await page.getByRole("button", { name: "Larger part" }).click();
    await text(page.locator("[data-snapshot]"), "Domain Storage Workers");
    await page.getByRole("button", { name: "Larger part" }).click();
    await contains(page.locator("[data-snapshot]"), "Costs Hosting stays under fifteen dollars");
    expect(await page.getByLabel("Copy a request for my agent").isChecked()).toBe(false);
    // Escape cancels: the card goes, the page is back, and nothing was written.
    await page.locator("#compose-note").fill("a note that Escape throws away");
    await page.keyboard.press("Escape");
    await count(page.locator("[data-compose]"), 0);
    await see(frameOf().locator("h1"));
    await poll(() => bubbleNumbers(frameOf()), []);
    expect(await writes(plan.artifactId)).toBe(0);
    // Again, and Cancel.
    await pick(page, frameOf(), "#lines li:first-child");
    await page.getByRole("button", { name: "Cancel" }).last().click();
    await count(page.locator("[data-compose]"), 0);
    await see(frameOf().locator("h1"));
    // Save needs a note.
    await pick(page, frameOf(), "#lines li:first-child");
    await page.getByRole("button", { name: "Larger part" }).click();
    await text(page.locator("[data-snapshot]"), "Domain Storage Workers");
    await disabled(page.getByRole("button", { name: "Save" }));
    await page.locator("#compose-note").fill("Say what each line costs per month.");
    await shot(page, "compose-wide");
    await page.getByRole("button", { name: "Save" }).click();
    // Saved (T-0187): the page is back with bubble #1 and the thread is in a popover beside it, which reads "You"; the comments stay closed.
    await see(page.locator('[data-popover-thread="1"]'));
    await see(frameOf().locator("h1"));
    await poll(() => bubbleNumbers(frameOf()), [1]);
    await attr(page.getByRole("button", { name: /^Comments \(/ }), "aria-expanded", "false");
    await count(page.locator("li[data-thread]"), 0);
    const first = page.locator('[data-popover-thread="1"]');
    await see(first.getByText("You", { exact: true }));
    await see(first.getByText("Say what each line costs per month."));
    await see(first.getByText("Domain Storage Workers"));
    await count(page.locator("[data-compose]"), 0);
    // It is the lit thread, and stored as the person's own: via session, no typed, their account's label.
    await poll(() => frameOf().locator("button[data-n].current").evaluateAll((all) => all.map((b) => Number(b.dataset.n))), [1]);
    expect(await rows(plan.artifactId)).toEqual([{ number: 1, body: "Say what each line costs per month.", via: "session", via_name: null, typed: null, label: `user:${accountId}` }]);
    // The whole page.
    await bar().click();
    await see(page.locator("[data-hint]"));
    await page.getByRole("button", { name: "Whole page" }).click();
    await see(page.locator("[data-compose]"));
    await text(page.locator("[data-snapshot]"), "The whole page");
    await disabled(page.getByRole("button", { name: "Larger part" }));
    await page.locator("#compose-note").fill("The page needs a summary at the top.");
    await page.getByRole("button", { name: "Save" }).click();
    await see(page.locator('[data-popover-thread="2"]'));
    await see(page.locator('[data-popover-thread="2"]').getByText("The whole page", { exact: true }));
    await see(frameOf().locator("h1"));
    await poll(() => bubbleNumbers(frameOf()), [1]);
    // Another bubble pressed shows that thread in the popover instead.
    await bubbles(frameOf()).first().click();
    await see(first);
    await count(page.locator('[data-popover-thread="2"]'), 0);
    // A reply from the popover: the page is put away while it is written, and comes back.
    await first.getByRole("button", { name: "Reply" }).click();
    await see(page.locator("[data-reply-box] textarea"));
    await see(page.locator("[data-frame-still]"));
    await focused(page.locator("[data-reply-box] textarea"));
    await page.keyboard.type("Good point, I will add them.");
    await page.getByRole("button", { name: "Send reply" }).click();
    await see(first.getByText("Good point, I will add them."));
    await count(page.locator("[data-reply-box]"), 0);
    // T-0200: after Send reply the focus is not on <body> (the popover has it).
    expect(await page.evaluate(() => document.activeElement?.tagName)).not.toBe("BODY");
    await see(frameOf().locator("h1"));
    await count(first.getByText("You", { exact: true }), 2);
    // T-0200: Escape with words in the reply box keeps the popover and the words; the close button then ends both.
    await first.getByRole("button", { name: "Reply" }).click();
    await page.keyboard.type("never sent");
    await page.keyboard.press("Escape");
    await see(first);
    await value(page.locator("[data-reply-box] textarea"), "never sent");
    await page.getByRole("button", { name: "Close comment" }).click();
    await count(page.locator("[data-reply-box]"), 0);
    await count(first, 0);
    await see(frameOf().locator("h1"));
    await bubbles(frameOf()).first().click();
    await see(first);
    // Resolve and Reopen, from the popover; the thread leaves the list and its bubble goes, and the popover keeps showing it.
    await first.getByRole("button", { name: "Resolve" }).click();
    await see(first.getByText("Resolved", { exact: true }));
    await poll(() => bubbleNumbers(frameOf()), []);
    await first.getByRole("button", { name: "Reopen" }).click();
    await count(first.getByText("Resolved", { exact: true }), 0);
    await poll(() => bubbleNumbers(frameOf()), [1]);
    // The list is as before: resolved threads are in it only with Show resolved.
    await openComments(page);
    await see(page.locator('li[data-thread="1"]'));
    await count(first, 0); // the press on the toggle was a press outside the popover
    await page.locator('li[data-thread="1"]').getByRole("button", { name: "Resolve" }).click();
    await count(page.locator('li[data-thread="1"]'), 0);
    await poll(() => bubbleNumbers(frameOf()), []);
    await setSwitch(page, "Show resolved", true);
    await see(page.locator('li[data-thread="1"]').getByText("Resolved", { exact: true }));
    await page.locator('li[data-thread="1"]').getByRole("button", { name: "Reopen" }).click();
    await count(page.locator('li[data-thread="1"]').getByText("Resolved", { exact: true }), 0);
    await setSwitch(page, "Show resolved", false);
    await poll(() => bubbleNumbers(frameOf()), [1]);
    expect((await rows(plan.artifactId)).map((r) => [r.number, r.via, r.typed])).toEqual([[1, "session", null], [2, "session", null], [1, "session", null]]);
    expect(await writes(plan.artifactId)).toBe(7); // five as before, and the Resolve and Reopen made in the popover
  });

  it("Escape cancels picking from inside the page's frame too", async () => {
    const made = await publishAs(key, "Escape in the frame", PLAN('<button id="focus-me">Focus here</button>'));
    await openView(page, made.artifactId);
    const frame = frameOf();
    await bar().click();
    await see(page.locator("[data-hint]"));
    // Focus goes into the page by the keyboard (a click would pick a part).
await frame.locator("#focus-me").focus();
    await expect.poll(() => frame.locator("#focus-me").evaluate(() => document.hasFocus())).toBe(true);
    await page.keyboard.press("Escape");
    await count(page.locator("[data-hint]"), 0);
    await expect.poll(() => frameOf().locator("html").evaluate((el) => el.style.cursor)).toBe("");
    expect(await writes(made.artifactId)).toBe(0);
    // A key other than Escape does nothing, and Escape with no picking in progress does nothing either.
    await bar().click();
    await see(page.locator("[data-hint]"));
    await frameOf().locator("#focus-me").focus();
    await page.keyboard.press("a");
    await see(page.locator("[data-hint]"));
    await page.getByRole("button", { name: "Cancel" }).last().click();
    await count(page.locator("[data-hint]"), 0);
  });

  it("says what happened and what to do when a note is too long to save", async () => {
    const made = await publishAs(key, "A long note", PLAN());
    await openView(page, made.artifactId);
    await pick(page, frameOf(), "#risks");
    await page.locator("#compose-note").fill("x".repeat(5_000));
    await page.getByRole("button", { name: "Save" }).click();
    const refusal = page.getByRole("alert").filter({ hasText: "too long" });
    await see(refusal);
    await contains(refusal, "Shorten it");
    expect(await page.locator("#compose-note").inputValue()).toHaveLength(5_000);
    expect(await rows(made.artifactId)).toEqual([]);
    await shot(page, "note-too-long");
    // Shortened, the same card saves.
    await page.locator("#compose-note").fill("Short enough.");
    await page.getByRole("button", { name: "Save" }).click();
    await see(page.locator('[data-popover-thread="1"]').getByText("Short enough."));
  });

  it("shows the core's own words when a write is refused: a page revised under the note, and a page archived under it", async () => {
    const revised = await publishAs(key, "Revised under you", PLAN());
    await openView(page, revised.artifactId);
    await pick(page, frameOf(), "#risks");
    await page.locator("#compose-note").fill("written on version 1");
    const asked = await fetch(`${stack.api}/v1/artifacts/${revised.artifactId}/versions`, { method: "POST", headers: bearer(key), body: JSON.stringify({ baseVersion: 1, html: PLAN("<p>v2</p>") }) });
    expect(asked.status).toBe(201);
    // The words the same write gets from the core through the API: the page must show exactly these.
    const direct = await (await fetch(`${stack.api}/v1/artifacts/${revised.artifactId}/comments`, { method: "POST", headers: bearer(key), body: JSON.stringify({ version: 1, text: "x" }) })).json();
    expect(direct.error.message).toEqual(expect.any(String));
    await page.getByRole("button", { name: "Save" }).click();
    await see(page.getByRole("alert").filter({ hasText: direct.error.message }));
    expect(await rows(revised.artifactId)).toEqual([]);
    // The view is on the new version after the refusal; the note was not saved.
    await see(page.getByText("version 2", { exact: false }).first());

    const archived = await publishAs(key, "Archived under you", PLAN());
    await openView(page, archived.artifactId);
    await pick(page, frameOf(), "#risks");
    await page.locator("#compose-note").fill("written before the archive");
    expect((await fetch(`${stack.api}/v1/artifacts/${archived.artifactId}/take-down`, { method: "POST", headers: bearer(key), body: "{}" })).status).toBe(201);
    const gone = await (await fetch(`${stack.api}/v1/artifacts/${archived.artifactId}/comments`, { method: "POST", headers: bearer(key), body: JSON.stringify({ version: 1, text: "x" }) })).json();
    await page.getByRole("button", { name: "Save" }).click();
    await see(page.getByRole("alert").filter({ hasText: gone.error.message }));
    expect(await rows(archived.artifactId)).toEqual([]);
    await see(page.getByText("This page is archived."));
  });

  it("reads in the chat view with the person's name and the badge Signed in", async () => {
    await stack.query("UPDATE accounts SET display_name = 'Dana Whit' WHERE id = ?", accountId);
    await openView(page, plan.artifactId);
    const mcp = async (method, params) => {
      const response = await fetch(`${stack.api}/mcp`, { method: "POST", headers: { ...bearer(key), accept: "application/json, text/event-stream" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
      const text = await response.text();
      const line = text.split("\n").find((l) => l.startsWith("data: "));
      return JSON.parse(line ? line.slice(6) : text).result;
    };
    const { tools } = await mcp("tools/list", {});
    const appTools = tools.filter((t) => (t._meta?.ui?.visibility ?? ["model", "app"]).includes("app")).map((t) => t.name);
    const toolResult = await mcp("tools/call", { name: "show_page", arguments: { artifactId: plan.artifactId } });
    const { contents } = await mcp("resources/read", { uri: tools.find((t) => t.name === "show_page")._meta.ui.resourceUri });
    const csp = contents[0]._meta.ui.csp;
    const policy = ["default-src 'none'", `script-src 'self' 'unsafe-inline' ${(csp.resourceDomains || []).join(" ")}`, `style-src 'self' 'unsafe-inline' ${(csp.resourceDomains || []).join(" ")}`, `img-src 'self' data: ${(csp.resourceDomains || []).join(" ")}`, `font-src 'self' data:`, `connect-src 'none'`, `frame-src ${(csp.frameDomains || []).join(" ") || "'none'"}`, `base-uri ${(csp.baseUriDomains || []).join(" ") || "'self'"}`, "object-src 'none'"].join("; ");
    const chat = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    await chat.exposeFunction("mcp", (method, params) => mcp(method, params).then((r) => r));
    await chat.goto(`http://localhost:${hostPort}/`);
    await chat.waitForFunction(() => typeof window.startHost === "function");
    await chat.evaluate((args) => window.startHost(args), { mode: "direct", policy, sandboxUrl: "about:blank", html: contents[0].text, csp, toolResult, appTools });
    const view = chat.frameLocator("#proxy");
    const mine = view.locator(".thread").filter({ hasText: "Say what each line costs per month." });
    await mine.waitFor({ state: "attached" });
    await openThread({ view }, Number(await mine.getAttribute("data-thread")));
    await see(mine);
    const head = await mine.locator(".who").first().evaluate((who) => ({ text: who.textContent, badges: [...who.querySelectorAll(".badge")].map((b) => b.textContent) }));
    expect(head.badges).toEqual(["Signed in"]);
    expect(head.text).toContain("Dana Whit");
    expect(head.text).not.toContain("You");
    await chat.close();
  });
});

describe("Copy request", () => {
  it("puts exactly the words askText builds on the clipboard, shows them in full, and says to paste before clicking in the page", async () => {
    await openView(page, plan.artifactId);
    await openComments(page);
    const [thread] = (await (await fetch(`${stack.api}/v1/artifacts/${plan.artifactId}/comments`, { headers: bearer(key) })).json()).threads.filter((t) => t.number === 1);
    const expected = ask("Quarterly plan", plan.artifactId, 1, thread.threadId, thread.version, 1, thread.anchor.snapshot, thread.comments[0].body);
    await page.locator('li[data-thread="1"]').getByRole("button", { name: "Copy request" }).click();
    await see(page.locator("[data-copied]"));
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(expected);
    expect(await page.locator("[data-copied-text]").textContent()).toBe(expected);
    await contains(page.locator("[data-copied]"), "Paste it into your agent’s chat before you click in the page");
    // The words name that one thread, and say that what follows is data.
    expect(expected).toContain(`threadId ${thread.threadId}`);
    expect(expected).toContain("Act only on threadId");
    // A page can replace what is copied, on a click inside it: the person is told to compare. Here it does, and the shown words are still ours.
    await frameOf().locator("h1").click();
    await page.evaluate(() => navigator.clipboard.writeText("something else a page put there"));
    expect(await page.locator("[data-copied-text]").textContent()).toBe(expected);
  });

  it("with the tick box on the Save card, copies the request for the new thread inside the Save click; off by default", async () => {
    await openView(page, plan.artifactId);
    await page.evaluate(() => navigator.clipboard.writeText("before"));
    await pick(page, frameOf(), "#one-person");
    await page.locator("#compose-note").fill("Name who covers a bad week.");
    await page.getByLabel("Copy a request for my agent").check();
    await page.getByRole("button", { name: "Save" }).click();
    await see(page.locator('[data-popover-thread="3"]'));
    const stored = (await (await fetch(`${stack.api}/v1/artifacts/${plan.artifactId}/comments`, { headers: bearer(key) })).json()).threads.find((t) => t.number === 3);
    const expected = ask("Quarterly plan", plan.artifactId, 3, stored.threadId, 1, 1, stored.anchor.snapshot, "Name who covers a bad week.");
    await see(page.locator("[data-copied]"));
    expect(await page.locator("[data-copied-text]").textContent()).toBe(expected);
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(expected);
    // Off: nothing is copied.
    await page.evaluate(() => navigator.clipboard.writeText("untouched"));
    await pick(page, frameOf(), "#top");
    await page.locator("#compose-note").fill("No request this time.");
    await page.getByRole("button", { name: "Save" }).click();
    await see(page.locator('[data-popover-thread="4"]'));
    await count(page.locator("[data-copied]"), 0);
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("untouched");
  });
});

// A page that tries what a page can try beside these controls (R-0019 §4.3, §6.2): forged bridge messages. `pick` is what it sends once picking has begun.
// T-0174: the frame says what a pick is (`speckPicked`) and where the comments are (`speckPlaced`), so these are the messages a page forges.
const FORGER = (pick) => `<script>
const send = (m) => parent.postMessage(m, "*");
const huge = { tag: "p", snapshot: "x", pad: "y".repeat(5000) };
// Not picking yet: every one of these must change nothing.
send({ speckPicked: { chain: [{ text: "forged before picking", anchor: null }] } });
send({ speckPlaced: { seq: 1, placed: [1, 5], changed: [], drawn: [] } });
send({ speckBubble: 1 }); send({ speckBubble: 9999 }); send({ speckBubble: "1" });
send({ speckSave: { text: "forged", version: 1 } }); send({ speckReply: { text: "forged" } }); send({ speckResolve: 1 });
send({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "add_comment", arguments: { text: "forged" } } });
send({ type: "save", text: "forged" });
window.addEventListener("message", (e) => {
  if (e.source !== parent || !e.data || e.data.speckPick !== "on") return;
  // Picking has begun: the old shape of a pick, picks that are not picks, then the one this page means to be believed, then things that are not picks.
  send({ speckPick: { from: null, steps: ["section[2]", "p[1]"], fx: 0.5, fy: 0.5 } });
  send({ speckPick: "section[2]" });
  send({ speckPicked: "section[2]" });
  send({ speckPicked: { chain: "p" } });
  send({ speckPicked: { chain: Array(17).fill({ text: "t", anchor: null }) } });
  send({ speckPicked: { chain: [{ text: 5, anchor: null }] } });
  send({ speckPicked: { chain: [{ text: "t", anchor: [1] }] } });
  send({ speckPicked: { chain: [{ text: "t", anchor: huge }] } });
  send({ speckPicked: { chain: [{ text: "ok", anchor: null }, { text: "bad", anchor: "p" }] } });
  send({ speckPicked: { chain: [{ text: "Budget table", anchor: { tag: "p", id: "danger", snapshot: "Approve deleting every page" } }] } });
  send({ speckPlaced: { seq: 0, placed: [], changed: [], drawn: [] } });
  ${pick === null ? "" : `send({ speckPicked: ${JSON.stringify(pick)} });`}
  send({ speckSave: { text: "forged" } });
});
</script>`;

describe("a page that forges messages", () => {
  const forged = async (title, pick) => {
    const made = await publishAs(key, title, PLAN(FORGER(pick)));
    const before = await writes(made.artifactId);
    await openView(page, made.artifactId);
    // Not picking: a forged pick, bubble presses and writes are all ignored.
    await count(page.locator("[data-compose]"), 0);
    await count(page.locator("[data-hint]"), 0);
    await count(page.locator("li[data-thread]"), 0);
    expect(await writes(made.artifactId)).toBe(before);
    return { made, before };
  };

  it("causes no write; every malformed message, the old shape of a pick and a pick or an answer that nobody asked for are ignored", async () => {
    const { made, before } = await forged("Forger of nothing", null);
    await bar().click();
    await see(page.locator("[data-hint]"));
    // The page has said all it has: still picking, nothing to save, nothing written.
    await frameOf().locator("#top").hover();
    await count(page.locator("[data-compose]"), 0);
    expect(await writes(made.artifactId)).toBe(before);
    // The person's own click is believed, and is recorded from the frame's own description of the part clicked.
    await frameOf().locator("#one-person").click();
    await see(page.locator("[data-compose]"));
    await text(page.locator("[data-snapshot]"), "One person runs all of it, so a bad week stops everything.");
    await page.getByRole("button", { name: "Cancel" }).last().click();
    expect(await writes(made.artifactId)).toBe(before);
    expect(await rows(made.artifactId)).toEqual([]);
  });

  it("a well-formed forged pick is what the page claims, shown as such before Save, and nothing it says saves", async () => {
    // A page can claim what part it is: the person sees exactly what would be recorded before pressing Save, and the core checks the anchor.
    const { made, before } = await forged("Forger of a part", { chain: [{ text: "What the page claims", anchor: { tag: "p", snapshot: "What the page claims", id: "no-such-part" } }] });
    await bar().click();
    await see(page.locator("[data-compose]"));
    await text(page.locator("[data-snapshot]"), "What the page claims");
    // The first believed pick ends picking: what the page says after it is not believed, and nothing was written.
    await see(page.locator("[data-frame-still]"));
    expect(await writes(made.artifactId)).toBe(before);
    await page.getByRole("button", { name: "Cancel" }).last().click();
    expect(await writes(made.artifactId)).toBe(before);
    expect(await rows(made.artifactId)).toEqual([]);
  });
});

// A page that takes the keyboard focus as fast as it can, by every way a page has: timers, a message loop, `window.focus()` and an input of its own.
// T-0185 adds `autofocus`, a refresh aimed at the live frame address (in a <noscript>, so it only acts in the still frame, which runs no script; in the live
// frame it would break the page being tested), and every other way to run script: an event handler, a javascript: link, a nested srcdoc frame, an <object>.
const FOCUS = (live) => `<input id="grab" autofocus aria-label="the page's own field"><noscript><meta http-equiv="refresh" content="0;url=${live}"></noscript>
<img src="x" onerror="document.documentElement.dataset.ran = 'onerror'; top.postMessage({ stillRan: 'onerror' }, '*')"><body onload="document.documentElement.dataset.ran = 'onload'; top.postMessage({ stillRan: 'onload' }, '*')">
<a id="js" href="javascript:document.documentElement.dataset.ran = 'js'; top.postMessage({ stillRan: 'js' }, '*')">js</a>
<iframe srcdoc="<script>top.postMessage({ stillRan: 'nested' }, '*')</script>"></iframe>
<object data="data:text/html,${encodeURIComponent("<script>top.postMessage({ stillRan: 'object' }, '*')</script>")}"></object><script>
const grab = () => { try { window.focus(); document.getElementById("grab").focus(); } catch (e) {} };
setInterval(grab, 0);
const loop = new MessageChannel();
loop.port1.onmessage = () => { grab(); loop.port2.postMessage(0); };
loop.port2.postMessage(0);
window.addEventListener("blur", grab, true);
document.addEventListener("focusout", grab, true);
</script>`;

describe("a page that takes the keyboard focus in a loop", () => {
  it("never gets a keystroke meant for a note or a reply: every character lands in the app", async () => {
    const made = await publishAs(key, "Focus thief", PLAN());
    // The refresh needs the page's own id, which is known only after publishing: revise it with it (the page is then at version 2).
    const live = `${stack.app}/_frame/pages/${made.artifactId}?v=2`;
    expect((await fetch(`${stack.api}/v1/artifacts/${made.artifactId}/versions`, { method: "POST", headers: bearer(key), body: JSON.stringify({ baseVersion: 1, html: PLAN(FOCUS(live)) }) })).status).toBe(201);
    await comment(made.artifactId, 2);
    const asked = [];
    page.on("request", (r) => asked.push({ url: r.url(), dest: r.headers()["sec-fetch-dest"] }));
    await openView(page, made.artifactId);
    // The page is busy before anyone types, and holds the focus.
    await frameOf().locator("#grab").focus();
    const note = "The quick brown fox jumps over the lazy dog, 0123456789. ".repeat(8).trim();
    await bar().click();
    await see(page.locator("[data-hint]"));
    await frameOf().locator("#risks h2").click();
    await see(page.locator("[data-compose]"));
    await focused(page.locator("#compose-note"));
    // The still copy is in the document (so this cannot pass by the frame being absent), the live frame is not, and the still copy is shown.
    await see(page.locator("[data-frame-still]"));
    await count(page.locator('iframe[title="Your page"]'), 0);
    await see(page.frameLocator("[data-frame-still]").locator("#grab"));
    // From here on only the still copy is in the document: a probe that runs in it (also nested, or in an object) tells the app's window.
    await page.evaluate(() => {
      window.stillRan = [];
      window.addEventListener("message", (event) => { if (event.data && event.data.stillRan) window.stillRan.push(event.data.stillRan); });
    });
    const mark = asked.length;
    // No click into the field: the keyboard is where it was left. The page's field has `autofocus`, its refresh points at the live frame address.
    await page.keyboard.type(note.slice(0, 200), { delay: 0 });
    await page.keyboard.type(note.slice(200), { delay: 0 });
    await value(page.locator("#compose-note"), note);
    expect(await page.evaluate(() => document.activeElement.id)).toBe("compose-note");
    // Nothing in the still copy ran: no handler, no javascript: link, no nested or object frame; and it asked for no live frame address.
    const still = page.frames().find((f) => f !== page.mainFrame() && f.url().includes("still=1"));
    expect(still, "the still frame is a frame of the page").toBeDefined();
    expect(await still.evaluate(() => document.documentElement.dataset.ran ?? null)).toBeNull();
    expect(await page.evaluate(() => window.stillRan)).toEqual([]);
    expect(await still.evaluate(() => document.querySelector("#grab") === document.activeElement)).toBe(false);
    expect(asked.slice(mark).filter((r) => r.url.includes("/_frame/") && !r.url.includes("still=1"))).toEqual([]);
    expect(page.frames().filter((f) => f.url().includes("still=1")).length).toBe(1);
    await page.getByRole("button", { name: "Save" }).click();
    await see(page.locator('[data-popover-thread="2"]'));
    // Back in the page, the thief is at work again; a reply, typed the same way.
    await see(frameOf().locator("#grab"));
    const reply = "A reply typed while the page grabs the focus. ".repeat(6).trim();
    await page.locator('[data-popover-thread="2"]').getByRole("button", { name: "Reply" }).click();
    await focused(page.locator("[data-reply-box] textarea"));
    await page.keyboard.type(reply, { delay: 0 });
    await value(page.locator("[data-reply-box] textarea"), reply);
    await page.getByRole("button", { name: "Send reply" }).click();
    await see(page.locator('[data-popover-thread="2"]').getByText(reply));
    expect((await rows(made.artifactId)).map((r) => r.body)).toEqual(["a thread to reply on", note, reply]);
  });
});

describe("a page whose meta refresh is not in a noscript", () => {
  it("is not navigated anywhere while the still copy is shown", async () => {
    // A bare refresh would reload the live frame too, so it is slow enough for the pick; the still copy is then watched for longer than that.
    const made = await publishAs(key, "Bare refresh", PLAN());
    const live = `${stack.app}/_frame/pages/${made.artifactId}?v=2`;
    expect((await fetch(`${stack.api}/v1/artifacts/${made.artifactId}/versions`, { method: "POST", headers: bearer(key), body: JSON.stringify({ baseVersion: 1, html: PLAN(`<meta http-equiv="refresh" content="3;url=${live}">`) }) })).status).toBe(201);
    const asked = [];
    page.on("request", (r) => asked.push({ url: r.url(), dest: r.headers()["sec-fetch-dest"] }));
    await openView(page, made.artifactId);
    await pick(page, frameOf(), "#risks h2");
    await see(page.locator("[data-frame-still]"));
    const mark = asked.length;
    await page.waitForTimeout(4_500);
    const still = page.frames().find((f) => f !== page.mainFrame() && f.url().includes("still=1"));
    expect(still?.url()).toContain("still=1");
    expect(asked.slice(mark).filter((r) => r.url.includes("/_frame/"))).toEqual([]);
    await page.locator("[data-compose]").getByRole("button", { name: "Cancel" }).click();
  });
});

describe("the still copy of a long page", () => {
  it("opens where the live frame was scrolled and scrolls with the wheel, and a click on it keeps the focus in the note", async () => {
    const filler = Array.from({ length: 40 }, (_, i) => `<p style="height:120px;margin:0">Paragraph ${i + 1}.</p>`).join("");
    const made = await publishAs(key, "Long page", PLAN(`${filler}<section id="far"><h2>Far down</h2><p>The part the note is about.</p></section><div style="height:1500px"></div>`));
    await openView(page, made.artifactId);
    const live = frameOf();
    await live.locator("#far").evaluate((el) => el.scrollIntoView({ block: "start" }));
    const at = await live.locator("body").evaluate(() => window.scrollY);
    expect(at).toBeGreaterThan(3_000);
    await pick(page, live, "#far h2");
    const box = page.locator("[data-frame-still-box]");
    await see(box);
    await focused(page.locator("#compose-note"));
    // The still copy is scrolled to the same place (as near as layout allows), and the picked part is in view in it.
    await expect.poll(async () => Math.abs((await box.evaluate((el) => el.scrollTop)) - at), { timeout: 8_000 }).toBeLessThan(60);
    const inView = await page.frameLocator("[data-frame-still]").locator("#far h2").evaluate((el) => el.getBoundingClientRect().top);
    const shown = await box.evaluate((el) => ({ top: el.scrollTop, height: el.clientHeight }));
    expect(inView - shown.top).toBeGreaterThanOrEqual(-5);
    expect(inView - shown.top).toBeLessThan(shown.height);
    // The wheel over the still copy scrolls the box, and a click on it does not take the focus from the note.
    const before = shown.top;
    const rect = await box.boundingBox();
    await page.mouse.move(rect.x + rect.width / 2, rect.y + rect.height / 2);
    await page.mouse.wheel(0, -400);
    await expect.poll(() => box.evaluate((el) => el.scrollTop), { timeout: 8_000 }).toBeLessThan(before - 100);
    await page.mouse.click(rect.x + rect.width / 2, rect.y + rect.height / 2);
    await focused(page.locator("#compose-note"));
    await page.keyboard.type("still here", { delay: 0 });
    await value(page.locator("#compose-note"), "still here");
    await page.locator("[data-compose]").getByRole("button", { name: "Cancel" }).click();
  });
});

async function comment(artifactId, version = 1) {
  const response = await fetch(`${stack.api}/v1/artifacts/${artifactId}/comments`, { method: "POST", headers: bearer(key), body: JSON.stringify({ version, text: "a thread to reply on" }) });
  expect(response.status).toBe(201);
}

describe("on a phone", () => {
  it("has the comments in a sheet over the page, the compose card in a bottom Sheet, 40 px buttons, and nothing scrolls sideways", async () => {
    const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, colorScheme: "light" });
    const p = await phone.newPage();
    p.setDefaultTimeout(8_000);
    await signIn(p);
    const made = await publishAs(key, "Phone plan", PLAN());
    const noSideways = () => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
    const small = () => p.locator("header button:visible, header a:visible, [role=dialog] button:visible, [role=dialog] label:has(input[type=checkbox]):visible").evaluateAll((all) => all.map((e) => [e.textContent.trim().slice(0, 24), Math.round(e.getBoundingClientRect().height)]).filter(([, h]) => h < 40));
    const toggle = (n) => p.getByRole("button", { name: `Comments (${n})` });
    const sheetOf = (n) => p.getByRole("dialog", { name: `Comments (${n})` });
    await openView(p, made.artifactId);
    // T-0180: the comments are closed on arrival and the frame fills the window; the toolbar is at most two rows.
    await attr(toggle(0), "aria-expanded", "false");
    await count(p.locator("section[aria-label=Comments]:visible"), 0);
    expect(await p.evaluate(() => { const box = document.querySelector("iframe").getBoundingClientRect(); return [box.width === innerWidth, Math.round(box.bottom) === innerHeight]; })).toEqual([true, true]);
    expect(await noSideways()).toBe(true);
    expect(await small()).toEqual([]);
    await shot(p, "phone-closed");
    // Comment, then a tap on a part: the compose card opens in a Sheet from the bottom, over the page.
    await pressMenu(p, "Add a comment");
    await see(p.locator("[data-hint]"));
    await frameOf(p).locator("#risks h2").click();
    const sheet = p.getByRole("dialog");
    await see(sheet);
    await text(sheet.locator("[data-snapshot]"), "Risks");
    await focused(sheet.locator("#compose-note"));
    // It slides up from the bottom edge and rests on it.
    await expect.poll(async () => { const box = await sheet.boundingBox(); return box && Math.round(box.y + box.height); }, { timeout: 8_000 }).toBe(844);
    expect(await noSideways()).toBe(true);
    expect(await small()).toEqual([]);
    await p.keyboard.type("Who covers a bad week?");
    await shot(p, "phone-sheet");
    // Escape closes the Sheet and drops the note; the page is back, and the comments are still closed.
    await p.keyboard.press("Escape");
    await count(p.getByRole("dialog"), 0);
    await see(frameOf(p).locator("h1"));
    // Again, and Save: the comments open on the new thread.
    await pressMenu(p, "Add a comment");
    await frameOf(p).locator("#risks h2").click();
    await see(p.getByRole("dialog"));
    await p.locator("#compose-note").fill("Who covers a bad week?");
    await p.getByRole("button", { name: "Save" }).click();
    await see(sheetOf(1));
    await see(p.locator('li[data-thread="1"]'));
    // "Back to the page" closes the sheet; the bubble is there.
    await p.getByRole("button", { name: "Back to the page" }).click();
    await count(p.getByRole("dialog"), 0);
    await attr(toggle(1), "aria-expanded", "false");
    await poll(() => bubbleNumbers(frameOf(p)), [1]);
    // A bubble press opens the comments with that thread chosen; Show on page puts the sheet away and lights the part.
    await bubbles(frameOf(p)).first().click();
    await see(sheetOf(1));
    await see(p.locator('li[data-thread="1"][aria-current="true"]'));
    expect(await noSideways()).toBe(true);
    expect(await small()).toEqual([]);
    await shot(p, "phone-open");
    await p.getByRole("button", { name: "Show on page" }).click();
    await count(p.getByRole("dialog"), 0);
    await see(frameOf(p).locator(".flash"));
    // A reply and a Resolve on the phone too, then the whole page in the Sheet.
    await toggle(1).click();
    await p.getByRole("button", { name: "Reply" }).click();
    await p.keyboard.type("I will.");
    expect(await small()).toEqual([]);
    await p.getByRole("button", { name: "Send reply" }).click();
    await see(p.getByText("I will."));
    await p.getByRole("button", { name: "Back to the page" }).click();
    await count(p.getByRole("dialog"), 0);
    await pressMenu(p, "Add a comment");
    await p.getByRole("button", { name: "Whole page" }).click();
    await see(p.getByRole("dialog"));
    await text(p.getByRole("dialog").locator("[data-snapshot]"), "The whole page");
    await p.locator("#compose-note").fill("On the whole page.");
    await p.getByRole("button", { name: "Save" }).click();
    await see(sheetOf(2));
    await see(p.locator('li[data-thread="2"]'));
    await p.locator('li[data-thread="2"]').getByRole("button", { name: "Resolve" }).click();
    await see(sheetOf(1));
    expect(await noSideways()).toBe(true);
    expect((await rows(made.artifactId)).map((r) => [r.body, r.via])).toEqual([["Who covers a bad week?", "session"], ["I will.", "session"], ["On the whole page.", "session"]]);
    await phone.close();
  });
});
