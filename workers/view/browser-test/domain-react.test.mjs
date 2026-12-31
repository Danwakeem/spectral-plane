// T-0260: connecting a space's own domain in Chromium against both Workers under local 'npm run dev'. The person connects a name on the
// Account page, sees the one record, checks, sees it live, and removes it. Cloudflare and DNS are the stand-in in the API's Worker
// (domain-worker.mjs), so nothing leaves the machine. The rules are in workers/api/test/domains.test.ts. Waits are on locators only.
import { mkdir } from "node:fs/promises";
import { createServer, request as httpRequest } from "node:http";
import { chromium } from "playwright";
import { afterAll, beforeAll, expect, it } from "vitest";
import { META } from "../test/workers.mjs";
import { KEY, startStack } from "./stack.mjs";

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

/** The local viewer's answer for a domain's home: `fetch` does not let a Host be set, so node:http sends it. */
const home = (host = HOST) =>
  new Promise((resolve, reject) => {
    const to = new URL(stack.view);
    httpRequest({ host: to.hostname, port: to.port, path: "/", headers: { Host: host } }, async (response) => {
      let body = "";
      for await (const chunk of response.setEncoding("utf8")) body += chunk;
      resolve({ status: response.statusCode, headers: response.headers, body });
    })
      .on("error", reject)
      .end();
  });
const homeStatus = async () => (await home()).status;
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

  // Every public page on the home (T-0289): a page with no short name is there only while the switch is on.
  const published = await fetch(`${stack.api}/v1/artifacts`, {
    method: "POST",
    headers: { Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ title: "Quarterly plan", html: `<!doctype html><html><head>${META}</head><body><p>plan</p></body></html>` }),
  });
  const { viewUrl } = await published.json();
  const linkId = viewUrl.split("/").pop();
  await stack.query("UPDATE artifacts SET owner = (SELECT id FROM accounts WHERE github_id = ?) WHERE id = (SELECT artifact_id FROM links WHERE link_id = ?)", person.id, linkId);
  const toggle = card.getByRole("switch", { name: "List every public page on the home page" });
  expect(await toggle.getAttribute("aria-checked")).toBe("false");
  expect((await home()).body).not.toContain("Quarterly plan");
  await toggle.click();
  await card.locator('[role="switch"][aria-checked="true"]').waitFor();
  expect((await home()).body).toContain(`href="/a/${linkId}"`);
  await shot("list-on");
  // Saved, not only drawn.
  await page.reload();
  await card.locator('[role="switch"][aria-checked="true"]').waitFor();
  await toggle.click();
  await card.locator('[role="switch"][aria-checked="false"]').waitFor();
  expect((await home()).body).not.toContain("Quarterly plan");

  await card.getByRole("button", { name: "Remove" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Remove" }).click();
  await card.getByLabel("Subdomain to connect").waitFor();
  await card.getByRole("status").filter({ hasText: "removed" }).waitFor();
  expect(await homeStatus()).toBe(404);
  const { calls } = await hand({});
  expect(calls.filter((call) => call.startsWith("DELETE "))).toHaveLength(1);

  // "Sign in" on a space's domain (T-0273), from another site, so without the Strict session cookie: the person lands on that space's Pages.
  const TEAM = "team.example.test";
  const space = await page.evaluate(async () => {
    const { csrf } = await (await fetch("/_api/session")).json();
    const made = await fetch("/_api/spaces/make", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ csrf, name: "Team" }) });
    return (await made.json()).space.id;
  });
  await stack.query("INSERT INTO domains (id, owner, hostname, token, state, held, created_by, created_at) VALUES ('t', ?, ?, 't', 'live', 1, 'x', '2026-12-01T00:00:00.000Z')", space, TEAM);
  // The viewer's own answer, at the domain's address; only the app's configured origin is changed for the local one.
  await page.route(`https://${TEAM}/`, async (route) => {
    const { status, headers, body } = await home(TEAM);
    await route.fulfill({ status, headers, body: body.replace("https://app.speck.page/", `${stack.app}/`) });
  });
  await page.goto(`https://${TEAM}/`);
  await page.getByRole("link", { name: "Sign in" }).click();
  await page.waitForURL(`${stack.app}/pages?space=${space}`);
  await page.getByRole("button", { name: "Space: Team" }).waitFor();
  // The address with `domain` was replaced, not kept: Back goes to the domain's home.
  await page.goBack();
  await page.waitForURL(`https://${TEAM}/`);
});
