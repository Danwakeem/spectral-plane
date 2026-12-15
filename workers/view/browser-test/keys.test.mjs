// T-0066: a person signs in, makes a key on /keys, copies what the page shows into an MCP client, publishes a page that
// then appears in their list, revokes the key, and the same client is refused. In Chromium against both Workers under
// local 'npm run dev'. GitHub is a stand-in on another site, as the real one is (see sign-in.test.mjs).
import { createServer } from "node:http";
import { chromium } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startStack } from "./stack.mjs";

let stack, browser, context, page, github, otherSite, otherUrl;
let who = { id: 71001, login: "key-person" };
let consent = true;
const tokens = new Map();
let codes = 0;

async function standIn() {
  const server = createServer(async (request, response) => {
    const url = new URL(request.url, "http://stand-in");
    let body = "";
    for await (const chunk of request) body += chunk;
    if (request.method === "GET" && url.pathname === "/login/oauth/authorize" && consent) {
      return response.writeHead(200, { "Content-Type": "text/html" }).end(
        `<!doctype html><form method=post action="/login/oauth/authorize/consent">` +
          `<input type=hidden name=redirect_uri value="${url.searchParams.get("redirect_uri")}">` +
          `<input type=hidden name=state value="${url.searchParams.get("state")}"><button>Authorize</button></form>`,
      );
    }
    if ((request.method === "GET" && url.pathname === "/login/oauth/authorize") || (request.method === "POST" && url.pathname === "/login/oauth/authorize/consent")) {
      const params = request.method === "POST" ? new URLSearchParams(body) : url.searchParams;
      const code = `keys-code-${++codes}`;
      tokens.set(`gho_${code}`, who);
      const back = new URL(params.get("redirect_uri"));
      back.searchParams.set("code", code);
      back.searchParams.set("state", params.get("state"));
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
  // Another site: a page that posts the revoke form of this app, with whatever it is given in the address.
  otherSite = createServer((request, response) => {
    const q = new URL(request.url, "http://x").searchParams;
    response.writeHead(200, { "Content-Type": "text/html" }).end(
      `<!doctype html><form method=post action="${stack.app}/keys/revoke"><input name=csrf value="${q.get("csrf")}">` +
        `<input name=keyId value="${q.get("id")}"><button>go</button></form>`,
    );
  });
  await new Promise((resolve) => otherSite.listen(0, "127.0.0.1", resolve));
  otherUrl = `http://127.0.0.1:${otherSite.address().port}/`;
  browser = await chromium.launch();
  context = await browser.newContext();
  page = await context.newPage();
}, 120_000);

afterAll(async () => {
  await browser?.close();
  github?.close();
  otherSite?.close();
  await stack?.stop();
});

async function signIn() {
  await page.goto(`${stack.app}/`);
  await page.getByRole("link", { name: "Continue with GitHub" }).click();
  if (consent) await page.getByRole("button", { name: "Authorize" }).click();
  await page.waitForURL(`${stack.app}/pages`);
}

/** An MCP client: it is given only an address and a header, as the Claude Code command gives them. */
async function mcp(address, key, name, args) {
  const response = await fetch(address, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
  });
  const text = await response.text();
  return { status: response.status, message: JSON.parse(text.startsWith("{") ? text : /^data: ([^\r\n]*)/m.exec(text)[1]) };
}
const html = (title) => `<!doctype html><title>t</title><meta name="description" content="d"><meta property="og:title" content="t"><meta property="og:description" content="d"><p>${title}</p>`;

let key, address, madeKeyId;

describe("keys in a browser", () => {
  it("opens Keys from the header, makes a key named laptop, and shows it once with both instructions and the real address", async () => {
    await signIn();
    // The header: both links and Sign out at the top; the empty list leads to Keys.
    expect(await page.getByRole("link", { name: "Keys" }).count()).toBe(1);
    expect(await page.getByRole("button", { name: "Sign out" }).count()).toBe(1);
    expect(await page.textContent("body")).toContain("Connect an agent to publish your first page");
    await page.getByRole("link", { name: "Make a key" }).click();
    await page.waitForURL(`${stack.app}/keys`);
    await page.getByLabel("Name").fill("laptop");
    const [answer] = await Promise.all([
      page.waitForResponse((r) => r.url() === `${stack.app}/keys` && r.request().method() === "POST"),
      page.getByRole("button", { name: "Make a key" }).click(),
    ]);
    // The key is in the body of this one answer: not cacheable, no cookie, no redirect.
    expect(answer.status()).toBe(200);
    expect(answer.headers()["cache-control"]).toBe("no-store");
    expect(answer.headers()["set-cookie"]).toBeUndefined();
    expect(answer.headers().location).toBeUndefined();
    expect(page.url()).toBe(`${stack.app}/keys`);
    const body = await page.textContent("main");
    expect(body).toContain("cannot be shown again");
    expect(body).toContain("Add custom connector");
    expect(body).toContain("Authorization: Bearer");
    const [shownKey, command] = await page.locator("pre").allTextContents();
    key = shownKey;
    expect(key).toMatch(/^[a-z0-9]{52}$/);
    // What a person copies is the command; the client below gets exactly its address and header.
    const parts = /^claude mcp add --transport http speck (\S+) --header "Authorization: Bearer (\S+)"$/.exec(command);
    expect(parts).not.toBeNull();
    address = parts[1];
    expect(parts[2]).toBe(key);
    expect(address).toBe(`${stack.app}/mcp`);
    expect(await page.locator("code").textContent()).toBe(address);
    expect(await page.evaluate(() => document.scripts.length)).toBe(0);
  });

  it("publishes with that key at that address, and the page is in the person's list", async () => {
    const published = await mcp(address, key, "publish_artifact", { title: "from my laptop", html: html("laptop") });
    expect(published.status).toBe(200);
    expect(published.message.result.isError).toBe(false);
    await page.goto(`${stack.app}/pages`);
    expect(await page.getByRole("heading", { name: "from my laptop", exact: true }).count()).toBe(1);
  });

  it("never shows the key again: not on a reload of Keys, in the address, in a cookie, or in the Worker's log", async () => {
    await page.goto(`${stack.app}/keys`);
    await page.reload();
    expect(await page.content()).not.toContain(key);
    expect(page.url()).not.toContain(key);
    expect(await page.locator("main").textContent()).toContain("laptop");
    expect(await page.locator("main").textContent()).toContain("In use");
    expect(JSON.stringify(await context.cookies())).not.toContain(key);
    expect(stack.logs.join("")).not.toContain(key);
    madeKeyId = await page.locator('input[name="keyId"]').getAttribute("value");
  });

  it("is not moved by a revoke form posted from another site, even one that has the key id and the form token", async () => {
    const csrf = await page.locator('input[name="csrf"]').first().getAttribute("value");
    await page.goto(`${otherUrl}?csrf=${csrf}&id=${madeKeyId}`);
    const [refused] = await Promise.all([page.waitForResponse((r) => r.url() === `${stack.app}/keys/revoke`), page.getByRole("button", { name: "go" }).click()]);
    expect(refused.status()).toBe(403);
    expect((await mcp(address, key, "whoami", {})).message.result.isError).toBe(false);
  });

  it("revokes the key, and the same client is then refused; Keys then says Revoked and offers no button", async () => {
    await page.goto(`${stack.app}/keys`);
    await page.getByRole("button", { name: "Revoke" }).click();
    await page.waitForURL(`${stack.app}/keys?done=revoked`);
    expect(await page.textContent("main")).toContain("The key was revoked.");
    expect(await page.textContent("main")).toContain("Revoked");
    expect(await page.getByRole("button", { name: "Revoke" }).count()).toBe(0);
    const refused = await mcp(address, key, "publish_artifact", { title: "after", html: html("after") });
    // At the app's /mcp, where OAuth for connectors is on, a refused key is the 401 that says where to sign in.
    expect(refused.status).toBe(401);
    await page.reload();
    expect(await page.content()).not.toContain(key);
  });

  it("says plainly when 5 keys are in use, and makes one more after a revoke", async () => {
    for (let i = 0; i < 5; i++) {
      await page.goto(`${stack.app}/keys`);
      await page.getByLabel("Name").fill(`k${i}`);
      await page.getByRole("button", { name: "Make a key" }).click();
      await page.waitForSelector("pre");
    }
    await page.goto(`${stack.app}/keys`);
    expect(await page.textContent("main")).toContain("You have 5 keys in use, the most allowed.");
    expect(await page.getByLabel("Name").count()).toBe(0);
    await page.getByRole("button", { name: "Revoke" }).first().click();
    await page.waitForURL(`${stack.app}/keys?done=revoked`);
    await page.getByLabel("Name").fill("another");
    await page.getByRole("button", { name: "Make a key" }).click();
    expect(await page.textContent("main")).toContain("cannot be shown again");
  });
});
