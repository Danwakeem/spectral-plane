// T-0071: a person signs in, sees on /keys an agent allowed with the library's helpers, presses Revoke, the row is
// gone, and that agent's token is refused at /mcp on the app's host. In Chromium against both Workers under local
// 'npm run dev', with the flag spectral-oauth-connectors on (test-only entry: workers/view/test/fixtures/oauth-api-entry.mjs).
// GitHub is a stand-in on another site, as the real one is (see sign-in.test.mjs).
import { createServer } from "node:http";
import { chromium } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startStack } from "./stack.mjs";

let stack, browser, page, github, accountId;
const who = { id: 72001, login: "agent-person" };
const tokens = new Map();
let codes = 0;

async function standIn() {
  const server = createServer(async (request, response) => {
    const url = new URL(request.url, "http://stand-in");
    let body = "";
    for await (const chunk of request) body += chunk;
    if (request.method === "GET" && url.pathname === "/login/oauth/authorize") {
      const code = `agents-code-${++codes}`;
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
  stack = await startStack({
    github: `http://127.0.0.1:${github.address().port}`,
    entries: { api: "../test/fixtures/oauth-api-entry.mjs" },
    posthogToken: "phc_browser_test",
  });
  browser = await chromium.launch();
  page = await (await browser.newContext()).newPage();
}, 120_000);

afterAll(async () => {
  await browser?.close();
  github?.close();
  await stack?.stop();
});

/** An agent allowed the way the Allow page will do it; the access token it was given. */
async function allowed(clientName) {
  const response = await fetch(`${stack.app}/__allow`, { method: "POST", body: JSON.stringify({ accountId, clientName }) });
  expect(response.status).toBe(200);
  return (await response.json()).accessToken;
}
/** An MCP client holding only a token. */
async function whoami(token) {
  const response = await fetch(`${stack.app}/mcp`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "whoami", arguments: {} } }),
  });
  return { status: response.status, text: await response.text() };
}

describe("agents you allowed, in a browser", () => {
  let first, second;

  it("signs in, and /keys is 'Keys and agents' with an empty section", async () => {
    await page.goto(`${stack.app}/`);
    await page.getByRole("link", { name: "Continue with GitHub" }).click();
    await page.waitForURL(`${stack.app}/pages`);
    [{ id: accountId }] = await stack.query("SELECT id FROM accounts WHERE github_id = ?", who.id);
    await page.goto(`${stack.app}/keys`);
    expect(await page.title()).toBe("Keys and agents");
    expect(await page.getByRole("heading", { level: 1 }).textContent()).toBe("Keys and agents");
    expect(await page.textContent("main")).toContain("You have not allowed an agent yet.");
  });

  it("shows an agent allowed with the library's helpers, by name and when, and its token works", async () => {
    first = await allowed("Claude on my phone");
    second = await allowed("<b>Other</b> agent");
    expect((await whoami(first)).text).toContain("oauth");
    await page.goto(`${stack.app}/keys`);
    const rows = page.locator(".key");
    expect(await rows.count()).toBe(2);
    expect(await page.getByText("Claude on my phone").count()).toBe(1);
    // A stranger's name is text, never markup.
    expect(await page.getByText("<b>Other</b> agent", { exact: true }).count()).toBe(1);
    expect(await page.locator("main b").count()).toBe(0);
    expect(await page.textContent("main")).toMatch(/Allowed \d{4}-\d{2}-\d{2} \d{2}:\d{2} UTC\./);
    expect(await page.textContent("main")).toContain("up to about a minute");
  });

  it("revokes one: the page says so, its row is gone, its token is refused at /mcp, and the other agent still works", async () => {
    const row = page.locator(".key", { hasText: "Claude on my phone" });
    await row.getByRole("button", { name: "Revoke" }).click();
    await page.waitForURL(`${stack.app}/keys?done=agent-revoked`);
    expect(await page.textContent("main")).toContain("The agent was revoked.");
    expect(await page.getByText("Claude on my phone").count()).toBe(0);
    expect(await page.locator(".key").count()).toBe(1);
    const refused = await whoami(first);
    expect(refused.status).toBe(401);
    expect((await whoami(second)).status).toBe(200);
    // The same page after a reload still lists only the other one.
    await page.reload();
    expect(await page.getByText("<b>Other</b> agent", { exact: true }).count()).toBe(1);
    expect(await page.getByText("Claude on my phone").count()).toBe(0);
  });
});
