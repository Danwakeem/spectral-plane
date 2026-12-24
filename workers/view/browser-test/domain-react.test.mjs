// T-0260: connecting a space's own domain in Chromium against both Workers under local 'npm run dev'. The person connects a name on the
// Account page, sees the one record, checks, sees it live, and removes it. Cloudflare and DNS are the stand-in in the API's Worker
// (domain-worker.mjs), so nothing leaves the machine. The rules are in workers/api/test/domains.test.ts. Waits are on locators only.
import { mkdir } from "node:fs/promises";
import { createServer, request as httpRequest } from "node:http";
import { chromium } from "playwright";
import { afterAll, beforeAll, expect, it } from "vitest";
import { startStack } from "./stack.mjs";

const HOST = "pages.example.test";
const SHOTS = process.env.T0260_SHOTS;
let stack, browser, context, page, github;
const person = { id: 73260, login: "domain-person" };

async function standIn() {
  const server = createServer(async (request, response) => {
    const url = new URL(request.url, "http://stand-in");
    for await (const chunk of request) void chunk;
    if (url.pathname === "/login/oauth/authorize") {
      const back = new URL(url.searchParams.get("redirect_uri"));
      back.searchParams.set("code", "domain-code");
      back.searchParams.set("state", url.searchParams.get("state"));
      return response.writeHead(302, { Location: back.toString() }).end();
    }
    response.setHeader("Content-Type", "application/json");
    if (url.pathname === "/login/oauth/access_token") return response.end(JSON.stringify({ access_token: "gho_domain", token_type: "bearer", scope: "" }));
    if (url.pathname === "/user") return response.end(JSON.stringify(person));
    response.writeHead(404).end("{}");
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return server;
}

/** The status the local viewer gives the domain's home: `fetch` does not let a Host be set, so node:http sends it. */
const homeStatus = () =>
  new Promise((resolve, reject) => {
    const to = new URL(stack.view);
    httpRequest({ host: to.hostname, port: to.port, path: "/", headers: { Host: HOST } }, (response) => {
      response.resume();
      resolve(response.statusCode);
    })
      .on("error", reject)
      .end();
  });
/** The test's hand on the stand-in in the API's Worker. */
const hand = async (body) => (await fetch(`${stack.api}/__standin`, { method: "POST", body: JSON.stringify(body) })).json();

beforeAll(async () => {
  github = await standIn();
  stack = await startStack({ github: `http://127.0.0.1:${github.address().port}`, entries: { api: "./domain-worker.mjs" } });
  browser = await chromium.launch();
  context = await browser.newContext({ viewport: { width: 1280, height: 800 }, permissions: ["clipboard-read", "clipboard-write"] });
  page = await context.newPage();
  page.setDefaultTimeout(8_000);
}, 180_000);

afterAll(async () => {
  await browser?.close();
  github?.close();
  await stack?.stop();
});

it("connects a domain from the Account page: the record, a check, live, and removed", async () => {
  await page.goto(`${stack.app}/`);
  await page.getByRole("link", { name: "Continue with GitHub" }).click();
  await page.waitForURL(`${stack.app}/pages`);
  await page.goto(`${stack.app}/account`);
  const card = page.locator("[data-domain]");
  const shot = async (name) => {
    if (!SHOTS) return;
    await mkdir(SHOTS, { recursive: true });
    await card.screenshot({ path: `${SHOTS}/${name}.png`, animations: "disabled" });
  };

  await card.getByLabel("Subdomain to connect").fill("example.test");
  await card.getByRole("button", { name: "Connect" }).click();
  await card.getByRole("alert").filter({ hasText: "subdomain" }).waitFor();

  await card.getByLabel("Subdomain to connect").fill("Pages.Example.test");
  await card.getByRole("button", { name: "Connect" }).click();
  await card.locator('[data-domain-state="waiting"]').waitFor();
  expect(await card.locator('[data-record="name"]').textContent()).toBe(HOST);
  const target = await card.locator('[data-record="target"]').textContent();
  expect(target).toMatch(/^[0-9a-z]{26}\.domains\.speck\.page$/);
  await card.getByRole("button", { name: "Copy the record’s target" }).click();
  await card.getByRole("status").filter({ hasText: "Target copied." }).waitFor();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(target);
  await shot("waiting");

  await card.getByRole("button", { name: "Check again" }).click();
  await card.locator('[data-domain-state="failed"]').waitFor();
  await card.getByText("There is no DNS record at this name yet.").waitFor();
  await hand({ record: { name: HOST, target } });
  await card.getByRole("button", { name: "Check again" }).click();
  await card.locator('[data-domain-state="issuing"]').waitFor();
  expect(await homeStatus()).toBe(404);
  await hand({ activate: true });
  await card.getByRole("button", { name: "Check again" }).click();
  await card.locator('[data-domain-state="live"]').waitFor();
  await card.getByRole("link", { name: `https://${HOST}` }).waitFor();
  expect(await homeStatus()).toBe(200);
  await shot("live");

  await card.getByRole("button", { name: "Remove" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Remove" }).click();
  await card.getByLabel("Subdomain to connect").waitFor();
  await card.getByRole("status").filter({ hasText: "removed" }).waitFor();
  expect(await homeStatus()).toBe(404);
  const { calls } = await hand({});
  expect(calls.filter((call) => call.startsWith("DELETE "))).toHaveLength(1);
});
