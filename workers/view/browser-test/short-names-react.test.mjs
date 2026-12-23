// T-0246: a page's short name in Chromium against both Workers under local 'npm run dev' (the sign-in stand-in is as in pins-react.test.mjs).
// The person names a page from its card's menu and sees the short address; the viewer answers it for a request that carries the domain's Host; and a board copied
// from the template, opened at its short address, reads its cards and saves a change at /s/<name>. The domain's live row is written by hand: nothing connects one yet.
// The browser opens https://pages.example.test: each request is intercepted and sent to the local viewer with that Host, so nothing leaves the machine.
// The naming rules are in workers/api/test/short-names.test.ts. Waits are on locators and events only.
import { mkdir } from "node:fs/promises";
import { createServer, request as httpRequest } from "node:http";
import { chromium } from "playwright";
import { afterAll, beforeAll, expect, it } from "vitest";
import { META } from "../test/workers.mjs";
import { FOUNDER_KEY, startStack } from "./stack.mjs";

const HOST = "pages.example.test";
const SHOTS = process.env.T0246_SHOTS;
let stack, browser, context, page, github;
const person = { id: 73046, login: "name-person" };

async function standIn() {
  const server = createServer(async (request, response) => {
    const url = new URL(request.url, "http://stand-in");
    for await (const chunk of request) void chunk;
    if (url.pathname === "/login/oauth/authorize") {
      const back = new URL(url.searchParams.get("redirect_uri"));
      back.searchParams.set("code", "names-code");
      back.searchParams.set("state", url.searchParams.get("state"));
      return response.writeHead(302, { Location: back.toString() }).end();
    }
    response.setHeader("Content-Type", "application/json");
    if (url.pathname === "/login/oauth/access_token") return response.end(JSON.stringify({ access_token: "gho_names", token_type: "bearer", scope: "" }));
    if (url.pathname === "/user") return response.end(JSON.stringify(person));
    response.writeHead(404).end("{}");
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return server;
}

/** One request to the local viewer as the domain's: `fetch` does not let a Host be set, so node:http sends it. */
const onDomain = (path, { method = "GET", body } = {}) =>
  new Promise((resolve, reject) => {
    const to = new URL(stack.view);
    const sent = httpRequest({ host: to.hostname, port: to.port, path, method, headers: { Host: HOST, ...(body ? { "Content-Length": Buffer.byteLength(body) } : {}) } }, (response) => {
      const parts = [];
      response.on("data", (part) => parts.push(part));
      response.on("end", () => resolve({ status: response.statusCode, headers: response.headers, body: Buffer.concat(parts) }));
    });
    sent.on("error", reject);
    sent.end(body);
  });

/** The browser's https://pages.example.test, answered by the local viewer. */
async function serveDomain(target) {
  await target.route(`https://${HOST}/**`, async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const answer = await onDomain(url.pathname + url.search, { method: request.method(), body: request.postDataBuffer() ?? undefined });
    // The policy names the deployed origins and the domain, so the answer goes to the browser as the viewer sent it.
    const headers = Object.fromEntries(Object.entries(answer.headers).filter(([name]) => !["connection", "transfer-encoding", "keep-alive"].includes(name)).map(([name, value]) => [name, String(value)]));
    await route.fulfill({ status: answer.status, headers, body: answer.body });
  });
}

const shot = async (p, name) => {
  if (!SHOTS) return;
  await mkdir(SHOTS, { recursive: true });
  await p.screenshot({ path: `${SHOTS}/${name}.png`, animations: "disabled" });
};
const card = (title) => page.locator("[data-page-card]").filter({ has: page.getByRole("heading").filter({ hasText: title }) });
const openNaming = async (title) => {
  await card(title).getByRole("button", { name: /^Actions for/ }).click();
  await page.getByRole("menuitem", { name: "Short name…" }).click();
  return page.getByRole("alertdialog");
};
async function nameIt(title, name) {
  const dialog = await openNaming(title);
  await dialog.getByLabel("Short name").fill(name);
  await dialog.getByRole("button", { name: "Save" }).click();
  await card(title).locator("[data-short-address]").filter({ hasText: `${HOST}/${name}` }).waitFor();
}

beforeAll(async () => {
  github = await standIn();
  stack = await startStack({ github: `http://127.0.0.1:${github.address().port}` });
  browser = await chromium.launch();
  context = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: SHOTS ? 2 : 1, permissions: ["clipboard-read", "clipboard-write"] });
  page = await context.newPage();
  page.setDefaultTimeout(8_000);
}, 180_000);

afterAll(async () => {
  await browser?.close();
  github?.close();
  await stack?.stop();
});

it("names a page from its card, shows the short address, and the domain serves and lists it", async () => {
  await page.goto(`${stack.app}/`);
  await page.getByRole("link", { name: "Continue with GitHub" }).click();
  await page.waitForURL(`${stack.app}/pages`);
  const accountId = (await stack.query("SELECT id FROM accounts WHERE github_id = ?", person.id))[0].id;
  await stack.query("UPDATE accounts SET new_pages = 'public' WHERE id = ?", accountId);
  const bearer = (key) => ({ Authorization: `Bearer ${key}`, "Content-Type": "application/json" });
  const { key } = await (await fetch(`${stack.api}/v1/accounts/${accountId}/keys`, { method: "POST", headers: bearer(FOUNDER_KEY), body: "{}" })).json();
  const published = await fetch(`${stack.api}/v1/artifacts`, {
    method: "POST",
    headers: bearer(key),
    body: JSON.stringify({ title: "Team roadmap", html: `<!doctype html>${META}<h1>Roadmap for spring</h1>` }),
  });
  expect(published.status).toBe(201);
  // With no domain there is no control.
  await page.reload();
  await card("Team roadmap").getByRole("button", { name: /^Actions for/ }).click();
  await page.getByRole("menuitem", { name: /Pin/ }).waitFor();
  expect(await page.getByRole("menuitem", { name: "Short name…" }).count()).toBe(0);
  await page.keyboard.press("Escape");

  await stack.query("INSERT INTO domains (id, owner, hostname, token, state, held, created_by, created_at) VALUES ('d', ?, ?, 'tok', 'live', 1, 'x', '2026-12-01T00:00:00.000Z')", accountId, HOST);
  await page.reload();
  const dialog = await openNaming("Team roadmap");
  await dialog.getByLabel("Short name").fill("Road map");
  await dialog.getByRole("button", { name: "Save" }).click();
  await dialog.getByRole("alert").filter({ hasText: "only the letters" }).waitFor();
  await dialog.getByLabel("Short name").fill("roadmap");
  await dialog.locator("[data-short-preview]").filter({ hasText: `${HOST}/roadmap` }).waitFor();
  await shot(page, "dialog-wide");
  await page.setViewportSize({ width: 390, height: 844 });
  await shot(page, "dialog-390");
  await page.setViewportSize({ width: 1280, height: 800 });
  await dialog.getByRole("button", { name: "Save" }).click();
  await card("Team roadmap").locator("[data-short-address]").filter({ hasText: `${HOST}/roadmap` }).waitFor();
  await card("Team roadmap").getByRole("button", { name: "Copy the short address of Team roadmap" }).click();
  await page.getByRole("status").filter({ hasText: "Short address copied." }).waitFor();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(`https://${HOST}/roadmap`);
  await shot(page, "tile-wide");

  const served = await onDomain("/roadmap");
  expect([served.status, served.body.toString().includes("Roadmap for spring")]).toEqual([200, true]);
  expect((await onDomain("/")).body.toString()).toContain('href="/roadmap"');

  // The page's own view shows it too.
  await card("Team roadmap").getByRole("link", { name: "Team roadmap" }).click();
  await page.locator("[data-short-address]").filter({ hasText: `${HOST}/roadmap` }).waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.frameLocator('iframe[title="Your page"]').getByRole("heading", { name: "Roadmap for spring" }).waitFor();
  await shot(page, "view-390");
  await page.goto(`${stack.app}/pages`);
  await card("Team roadmap").locator("[data-short-address]").waitFor();
  await shot(page, "tile-390");
  await page.setViewportSize({ width: 1280, height: 800 });

  if (SHOTS) {
    const home = await context.newPage();
    await serveDomain(home);
    await home.goto(`https://${HOST}/`);
    await shot(home, "home-list-wide");
    await home.setViewportSize({ width: 390, height: 844 });
    await shot(home, "home-list-390");
    await home.close();
  }
});

it("a board copied from the template reads and saves its cards at its short address", async () => {
  await page.goto(`${stack.app}/pages`);
  const made = await page.evaluate(async () => {
    const { csrf } = await (await fetch("/_api/session")).json();
    const answer = await fetch("/_api/templates/copy", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ csrf, templateId: "board", visibility: "public", visitorsCanChange: true }) });
    return answer.json();
  });
  expect(made.artifactId).toBeTruthy();
  await page.reload();
  await nameIt("Board", "team-board");

  const board = await context.newPage();
  await serveDomain(board);
  const asked = [];
  board.on("request", (request) => asked.push(new URL(request.url()).pathname));
  await board.goto(`https://${HOST}/team-board`);
  await board.locator("#board-updated").filter({ hasText: /^Updated/ }).waitFor();
  expect(asked).toContain("/s/team-board");
  // The page knows it is at a public address, and names it in the words for the agent.
  expect(await board.locator("#board-prompt").textContent()).toContain(`a page at https://${HOST}/team-board .`);

  // Saves a changed card and the index at /s/<name>, as the page's own origin would, then the board's refresh reads them.
  const saved = await board.evaluate(async () => {
    const read = async () => (await fetch("/s/team-board")).json();
    const { slots } = await read();
    const chunk = slots.c1.value;
    chunk.r += 1;
    chunk.c[0].h = "Saved at the short address";
    const index = { ...slots.board.value, rev: slots.board.value.rev + 1, k: [["c1", chunk.r]] };
    const write = async (key, value) => (await fetch("/s/team-board", { method: "POST", body: JSON.stringify({ key, value, baseSeq: slots[key].seq }) })).status;
    return [await write("c1", chunk), await write("board", index)];
  });
  expect(saved).toEqual([200, 200]);
  await board.getByRole("button", { name: "Refresh" }).click();
  await board.getByRole("button", { name: "Saved at the short address" }).waitFor();
  await board.close();
});
