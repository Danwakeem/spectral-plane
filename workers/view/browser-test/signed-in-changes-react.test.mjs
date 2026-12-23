// T-0250, in Chromium against both Workers under local 'npm run dev' (the sign-in stand-in is as in visitors-react.test.mjs). The owner of a to-do list whose visitors
// setting is off ticks an item in the app's page view and it is saved. The same page on its own link is view only and offers "Sign in to change this", which works from
// inside the viewer's sandbox: signed out, through sign-in to the page view; signed in, straight there. The documented example and the RSVP template offer the same.
// The pages name https://app.speck.page, which this test answers with a refresh to the local app. Waits are on locators, addresses and polled values only (FDN-027).
import { createServer } from "node:http";
import { chromium } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { STATE_PAGE_EXAMPLE } from "../../../packages/core/src/state-example.ts";
import { FOUNDER_KEY, startStack } from "./stack.mjs";

let stack, browser, context, page, github;
const who = { id: 75901, login: "signed-in-person" };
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
  context = await newBrowser();
  page = await context.newPage();
}, 180_000);

afterAll(async () => {
  await browser?.close();
  github?.close();
  await stack?.stop();
});

const bearer = (key) => ({ Authorization: `Bearer ${key}`, "Content-Type": "application/json" });
const HEAD = '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>To do</title><meta name="description" content="d"><meta property="og:title" content="t"><meta property="og:description" content="d">';
// A to-do list as the tool text teaches an agent to write one: each item is a slot, the boxes work only where the view may save.
const TODO = `${HEAD}<link rel="stylesheet" href="/_sdk/@speck/look@0.2.0/look.css"><body><main><h1>To do</h1><ul id="list" style="list-style:none;padding:0"></ul><p id="view"></p><a id="signin" target="_top" hidden>Sign in to change this</a></main>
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
const signInLink = (scope) => scope.getByRole("link", { name: "Sign in to change this" });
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
});
