// T-0250, in Chromium against both Workers under local 'npm run dev' (the sign-in stand-in is as in visitors-react.test.mjs). The owner of a to-do list whose visitors
// setting is off ticks an item in the app's page view and it is saved. The same page on its own link is view only and offers "If you can edit this page, open it in Spectral Plane", which works from
// inside the viewer's sandbox: signed out, through sign-in to the page view; signed in, straight there. The documented example and the RSVP template offer the same.
// T-0252: a copy of the `list` template is ticked the same ways, its owner is told in the page view that guests cannot, and a site that opens the app cannot look in.
// The pages name https://app.speck.page, which this test answers with a refresh to the local app. Waits are on locators, addresses and polled values only (FDN-027).
import { createServer } from "node:http";
import { chromium } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { STATE_PAGE_EXAMPLE } from "../../../packages/core/src/state-example.ts";
import { FOUNDER_KEY, startStack } from "./stack.mjs";

let stack, browser, context, page, github, otherSite;
let who = { id: 75901, login: "signed-in-person" };
const tokens = new Map();
let codes = 0;

async function standIn() {
  const server = createServer(async (request, response) => {
    const url = new URL(request.url, "http://stand-in");
    let body = "";
    for await (const chunk of request) body += chunk;
    if (request.method === "GET" && url.pathname === "/login/oauth/authorize") {
      const code = `open-code-${++codes}`;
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


/** A browser of its own whose visits to the app's public name go on to the local app, as a link on another site does. */
async function newBrowser() {
  const made = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: "light", deviceScaleFactor: 2 });
  await made.route("https://app.speck.page/**", (route) =>
    route.fulfill({ contentType: "text/html", body: `<meta http-equiv="refresh" content="0;url=${stack.app}${new URL(route.request().url()).pathname}">` }));
  made.setDefaultTimeout(10_000);
  return made;
}

beforeAll(async () => {
  github = await standIn();
  stack = await startStack({ github: `http://127.0.0.1:${github.address().port}` });
  browser = await chromium.launch();
  // Another site (127.0.0.1; the app is at localhost) with one button that opens an address in a new window and keeps hold of it.
  otherSite = createServer((request, response) => response.writeHead(200, { "Content-Type": "text/html" }).end(
    `<!doctype html><button onclick="window.opened = window.open(new window.URL(window.location.href).searchParams.get('to'))">open</button>`));
  await new Promise((resolve) => otherSite.listen(0, "127.0.0.1", resolve));
  context = await newBrowser();
  page = await context.newPage();
}, 180_000);

afterAll(async () => {
  await browser?.close();
  github?.close();
  otherSite?.close();
  await stack?.stop();
});

const bearer = (key) => ({ Authorization: `Bearer ${key}`, "Content-Type": "application/json" });
const HEAD = '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>To do</title><meta name="description" content="d"><meta property="og:title" content="t"><meta property="og:description" content="d">';
// A to-do list as the tool text teaches an agent to write one: each item is a slot, the boxes work only where the view may save.
const TODO = `${HEAD}<link rel="stylesheet" href="/_sdk/@speck/look@0.2.0/look.css"><body><main><h1>To do</h1><ul id="list" style="list-style:none;padding:0"></ul><p id="view"></p><a id="signin" target="_top" hidden>If you can edit this page, open it in Spectral Plane</a></main>
<script>
const address = new URL("/s/" + location.pathname.split("/").pop(), location.href);
async function show() {
  const state = await (await fetch(address, { cache: "no-store" })).json();
  list.replaceChildren(...Object.keys(state.slots).sort().map((key) => {
    const slot = state.slots[key], li = document.createElement("li"), label = document.createElement("label"), box = document.createElement("input");
    box.type = "checkbox"; box.id = key; box.checked = slot.value.done; box.disabled = !state.visitorsCanChange;
    box.onchange = async () => { await fetch(address, { method: "POST", body: JSON.stringify({ key, value: { text: slot.value.text, done: box.checked }, baseSeq: slot.seq }) }); show(); };
    label.append(box, " " + slot.value.text); li.append(label); return li;
  }));
  view.textContent = state.visitorsCanChange ? "" : "View only";
  const [, a, linkId] = location.pathname.split("/");
  if (a === "a" && linkId) signin.href = "https://app.speck.page/open/" + linkId;
  signin.hidden = state.visitorsCanChange || !signin.href;
}
show();
</script></body>`;

const see = (locator) => locator.first().waitFor({ state: "visible" });
const frameOf = (p) => p.frameLocator('iframe[title="Your page"]');
const settle = (read) => expect.poll(read, { timeout: 10_000 });
const signInLink = (scope) => scope.getByRole("link", { name: "If you can edit this page, open it in Spectral Plane" });
const linkOf = async (id) => (await stack.query("SELECT link_id FROM links WHERE artifact_id = ?", id))[0].link_id;
/** A call of the app's own route from the signed-in app. */
const fromApp = (path, fields) => page.evaluate(async ([path, fields]) => {
  const { csrf } = await (await fetch("/_api/session")).json();
  const answer = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ csrf, ...fields }) });
  return { status: answer.status, body: await answer.json() };
}, [path, fields]);

let key, todo, linkId;
async function publish(title, html, slots) {
  const made = await fetch(`${stack.api}/v1/artifacts`, { method: "POST", headers: bearer(key), body: JSON.stringify({ title, html }) });
  expect(made.status).toBe(201);
  const { artifactId } = await made.json();
  for (const [slot, value] of Object.entries(slots)) {
    expect((await fetch(`${stack.api}/v1/artifacts/${artifactId}/state`, { method: "POST", headers: bearer(key), body: JSON.stringify({ key: slot, value, baseSeq: 0 }) })).status).toBe(200);
  }
  expect((await fromApp("/_api/pages/visibility", { artifactId, visibility: "public" })).status).toBe(200);
  return artifactId;
}

describe("a signed-in person changes a page without the visitors setting", () => {
  it("ticks an item in the app's page view, and it is there after a reload", async () => {
    await page.goto(`${stack.app}/`);
    await page.getByRole("link", { name: "Continue with GitHub" }).click();
    await page.waitForURL(`${stack.app}/pages`);
    const accountId = (await stack.query("SELECT id FROM accounts WHERE github_id = ?", who.id))[0].id;
    key = (await (await fetch(`${stack.api}/v1/accounts/${accountId}/keys`, { method: "POST", headers: bearer(FOUNDER_KEY), body: "{}" })).json()).key;
    todo = await publish("To do", TODO, { item1: { text: "Book the flights", done: false }, item2: { text: "Water the plants", done: false }, item3: { text: "Call the plumber", done: false } });
    linkId = await linkOf(todo);

    await page.goto(`${stack.app}/pages/${todo}`);
    const box = frameOf(page).locator("#item1");
    await see(box);
    expect(await box.isEnabled()).toBe(true);
    await box.check();
    await settle(async () => (await stack.query("SELECT value FROM state_slots WHERE artifact_id = ? AND key = 'item1'", todo))[0].value).toContain('"done":true');
    await page.reload();
    await settle(() => frameOf(page).locator("#item1").isChecked()).toBe(true);
    expect(await signInLink(frameOf(page)).count()).toBe(0);
    // The owner's setting is still off, and the app says so.
    expect((await stack.query("SELECT visitor_edits AS v FROM artifacts WHERE id = ?", todo))[0].v).toBeNull();
    expect(await page.evaluate(async (id) => (await (await fetch(`/_api/pages/${id}`)).json()).visitorsCanChange, todo)).toBe(false);
  });

  it("is view only on its own link, whose sign-in link opens the page view: signed in at once, signed out after sign-in", async () => {
    const stranger = await newBrowser();
    for (const [who, from] of [["signed in", context], ["signed out", stranger]]) {
      const visit = await from.newPage();
      await visit.goto(`${stack.view}/a/${linkId}`);
      await see(signInLink(visit));
      expect(await visit.locator("#view").textContent(), who).toBe("View only");
      expect(await visit.locator("#item2").isDisabled(), who).toBe(true);
      expect(await signInLink(visit).getAttribute("href")).toBe(`https://app.speck.page/open/${linkId}`);
      await signInLink(visit).click();
      if (who === "signed out") await visit.getByRole("link", { name: "Continue with GitHub" }).click();
      await visit.waitForURL(`${stack.app}/pages/${todo}`);
      await settle(() => frameOf(visit).locator("#item2").isEnabled()).toBe(true);
      await visit.close();
    }
    await stranger.close();
  });

  it("is offered the same way by the documented example and the RSVP template, on a link only", async () => {
    await page.goto(`${stack.app}/pages`);
    const example = await publish("Wish", `${HEAD}<body>${STATE_PAGE_EXAMPLE}`, { wish: { text: "free" } });
    const rsvp = (await fromApp("/_api/templates/copy", { templateId: "rsvp", visibility: "public" })).body.artifactId;
    for (const [id, ready] of [[example, "#take"], [rsvp, "#rsvp-form"]]) {
      await page.goto(`${stack.view}/a/${await linkOf(id)}`);
      await see(signInLink(page));
      expect(await page.locator(ready).isVisible()).toBe(false);
      expect(await signInLink(page).getAttribute("href")).toBe(`https://app.speck.page/open/${await linkOf(id)}`);
      await page.goto(`${stack.app}/pages/${id}`);
      await see(frameOf(page).locator(ready));
      expect(await signInLink(frameOf(page)).count()).toBe(0);
    }
  });

  it("ticks a copy of the list template in the app and, once its owner allows it from the page view's line, on its link (T-0252)", async () => {
    await page.goto(`${stack.app}/pages`);
    const list = (await fromApp("/_api/templates/copy", { templateId: "list", visibility: "public" })).body.artifactId;
    const link = `${stack.view}/a/${await linkOf(list)}`;
    const line = page.locator("[data-view-only-data]");
    const item = (scope) => scope.getByRole("checkbox", { name: "Coffee" });
    const stored = async () => (await stack.query("SELECT value FROM state_slots WHERE artifact_id = ? AND key = 'item-coffee'", list))[0].value;

    await page.goto(`${stack.app}/pages/${list}`);
    await see(item(frameOf(page)));
    await item(frameOf(page)).check();
    await settle(stored).toContain('"done":true');
    await page.reload();
    await settle(() => item(frameOf(page)).isChecked()).toBe(true);
    expect(await frameOf(page).locator("#list-count").textContent()).toBe("3 of 5 done");
    await see(line);
    await page.setViewportSize({ width: 1280, height: 800 });
    await see(line);
    await page.setViewportSize({ width: 390, height: 844 });

    // On its own link: view only, with the way into the app. The link's own click, from inside the viewer's sandbox, straight to an answer of the app.
    const visit = await context.newPage();
    await visit.goto(link);
    const into = signInLink(visit);
    await see(into);
    expect(await item(visit).isDisabled()).toBe(true);
    expect(await item(visit).isChecked()).toBe(true);
    await into.evaluate((a, app) => { a.href = app + new URL(a.href).pathname; }, stack.app);
    await into.click();
    await visit.waitForURL(`${stack.app}/pages/${list}`);
    await see(item(frameOf(visit)));
    await visit.close();

    // A person who may only view it is told nothing about the owner's setting.
    const other = await newBrowser();
    const viewer = await other.newPage();
    const owner = who;
    who = { id: 75902, login: "viewer-person" };
    await viewer.goto(`${stack.app}/`);
    await viewer.getByRole("link", { name: "Continue with GitHub" }).click();
    await viewer.waitForURL(`${stack.app}/pages`);
    who = owner;
    const [{ id: viewerId }] = await stack.query("SELECT id FROM accounts WHERE github_id = 75902");
    const [{ owner: ownerId }] = await stack.query("SELECT owner FROM artifacts WHERE id = ?", list);
    await stack.query("INSERT INTO page_grants (artifact_id, grantee_kind, grantee_id, role, granted_by, created_at) VALUES (?, 'account', ?, 'view', ?, ?)", list, viewerId, ownerId, new Date().toISOString());
    await viewer.goto(`${stack.app}/pages/${list}`);
    await see(item(frameOf(viewer)));
    expect(await item(frameOf(viewer)).isDisabled()).toBe(true);
    expect(await viewer.locator("[data-view-only-data]").count()).toBe(0);
    await other.close();

    await line.getByRole("button", { name: "Allow…" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Let visitors change data" }).click();
    await line.waitFor({ state: "detached" });
    const stranger = await newBrowser();
    const guest = await stranger.newPage();
    await guest.goto(link);
    await see(item(guest));
    await item(guest).uncheck();
    await settle(stored).toContain('"done":false');
    expect(await signInLink(guest).count()).toBe(0);
    await stranger.close();

    // With the setting on, after a fresh load too, there is no line; nor on a page with no saved data.
    await page.reload();
    await see(item(frameOf(page)));
    await settle(() => item(frameOf(page)).isChecked()).toBe(false);
    expect(await line.count()).toBe(0);
    const plain = await publish("Plain", `${HEAD}<body><p id="out">nothing to save</p><script>fetch("/s/" + location.pathname.split("/").pop()).then(() => { out.textContent = "read"; });</script>`, {});
    await page.goto(`${stack.app}/pages/${plain}`);
    await settle(() => frameOf(page).locator("#out").textContent()).toBe("read");
    expect(await line.count()).toBe(0);
  });

  it("gives another site that opens the app's address nothing to count (T-0252)", async () => {
    // The open address answers with the page view, which holds a frame, only to someone who may see the page: the count told a site which its visitor was.
    let to;
    const site = await context.newPage();
    const opened = async () => {
      await site.goto(`http://127.0.0.1:${otherSite.address().port}/?to=${encodeURIComponent(to)}`);
      const [window_] = await Promise.all([context.waitForEvent("page"), site.getByRole("button", { name: "open" }).click()]);
      await window_.waitForURL(`${stack.app}/pages/${todo}`);
      await see(frameOf(window_).locator("#item1"));
      const seen = await site.evaluate(() => ({ closed: window.opened.closed, frames: window.opened.length }));
      await window_.close();
      return seen;
    };
    const addresses = [`${stack.app}/open/${linkId}`, `${stack.app}/pages/${todo}`];
    for (to of addresses) expect(await opened(), to).toEqual({ closed: true, frames: 0 });
    // By way of an address with no opener policy, which the connect path has, and on from there: the first page with one still cuts the window off.
    await site.goto(`http://127.0.0.1:${otherSite.address().port}/?to=${encodeURIComponent(`${stack.app}/authorize?client_id=nobody`)}`);
    const [passing] = await Promise.all([context.waitForEvent("page"), site.getByRole("button", { name: "open" }).click()]);
    await see(passing.getByText("This cannot be allowed"));
    expect(await site.evaluate(() => window.opened.closed)).toBe(false);
    await site.evaluate((address) => void (window.opened.location = address), addresses[0]);
    await passing.waitForURL(`${stack.app}/pages/${todo}`);
    await see(frameOf(passing).locator("#item1"));
    expect(await site.evaluate(() => ({ closed: window.opened.closed, frames: window.opened.length }))).toEqual({ closed: true, frames: 0 });
    await passing.close();
    // The same site against the app's answers without the header, which is what it could do before.
    const strip = async (route) => {
      // The frame's address is left alone: it answers only a browser's own request for a frame, and no opener policy acts inside a frame.
      if (new URL(route.request().url()).pathname.startsWith("/_frame/")) return route.continue();
      const response = await route.fetch({ maxRedirects: 0 });
      const headers = response.headers();
      delete headers["cross-origin-opener-policy"];
      // A redirect's target would not come back through here, so it is followed by a page of its own.
      if (response.status() === 303) return route.fulfill({ contentType: "text/html", body: `<meta http-equiv="refresh" content="0;url=${headers.location}">` });
      await route.fulfill({ response, headers });
    };
    await context.route(`${stack.app}/**`, strip);
    try {
      for (to of addresses) expect(await opened(), to).toEqual({ closed: false, frames: 1 });
    } finally {
      await context.unroute(`${stack.app}/**`, strip);
    }
  });
});
