// T-0072: the whole Allow flow in Chromium, against both Workers under local 'npm run dev'
// (test-only entry: workers/view/test/fixtures/oauth-api-entry.mjs).
//
// The client is a program on 127.0.0.1 (a loopback client, as Claude Code is): it makes a PKCE pair, sends the browser
// to /authorize from its own page (a cross-site navigation, so the session cookie really is not sent and the hop
// is exercised), listens for the redirect, and exchanges the code at /oauth/token. Its client_id is a client metadata
// document at https://client.example/agent.json; a local run cannot serve https, so the Worker's own entry answers
// the library's fetch of that one address (the real document path is run) and Chromium is given the https
// redirect address by a route. GitHub is a stand-in on another site, as the real one is (see sign-in.test.mjs).
import { createHash, randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { chromium } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { META } from "../test/workers.mjs";
import { startStack } from "./stack.mjs";

const CLIENT_ID = "https://client.example/agent.json";
const HTTPS_BACK = "https://client.example/callback";
let stack, browser, context, page, github, client, accountId;
const who = { id: 72101, login: "allow-person" };
const tokens = new Map();
let codes = 0;
/** What the loopback client was sent: the URL (path and query) of each request that reached it. */
const reached = [];
let startLink = "";

async function standIn() {
  const server = createServer(async (request, response) => {
    const url = new URL(request.url, "http://stand-in");
    let body = "";
    for await (const chunk of request) body += chunk;
    if (request.method === "GET" && url.pathname === "/login/oauth/authorize") {
      const code = `allow-code-${++codes}`;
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

/** The loopback client's own server: a start page with a link into the app, and the redirect address. */
async function loopbackClient() {
  const server = createServer((request, response) => {
    const url = new URL(request.url, "http://client");
    response.setHeader("Content-Type", "text/html");
    // `#popup` opens the same address in a window of its own and keeps hold of it, as a web client that connects through a popup does (T-0252).
    if (url.pathname === "/start") return response.end(`<!doctype html><a id="connect" href="${startLink.replaceAll("&", "&amp;")}">Connect</a><button id="popup" onclick="window.opened = window.open(document.getElementById('connect').href)">Connect in a popup</button>`);
    if (url.pathname === "/callback") {
      reached.push(url.pathname + url.search);
      return response.end("<!doctype html><p>Back in the agent</p>");
    }
    response.writeHead(404).end();
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return server;
}

beforeAll(async () => {
  github = await standIn();
  client = await loopbackClient();
  stack = await startStack({
    github: `http://127.0.0.1:${github.address().port}`,
    entries: { api: "../test/fixtures/oauth-api-entry.mjs" },
  });
  browser = await chromium.launch();
  context = await browser.newContext();
  page = await context.newPage();
  // The https redirect address of the client's document is not on the network: Chromium is given a page for it.
  await context.route("https://client.example/**", (route) =>
    route.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html><p>Back in the https agent</p>" }),
  );
}, 120_000);

afterAll(async () => {
  await browser?.close();
  github?.close();
  client?.close();
  await stack?.stop();
});

const loopbackBase = () => `http://127.0.0.1:${client.address().port}`;
const b64url = (buffer) => buffer.toString("base64url");
/** A new authorization request, as the client makes one, and the secrets it keeps. */
function authorization(redirectUri) {
  const verifier = b64url(randomBytes(32));
  const state = b64url(randomBytes(12));
  const url = new URL(`${stack.app}/authorize`);
  for (const [k, v] of Object.entries({
    response_type: "code",
    client_id: CLIENT_ID,
    redirect_uri: redirectUri ?? `${loopbackBase()}/callback`,
    state,
    code_challenge: b64url(createHash("sha256").update(verifier).digest()),
    code_challenge_method: "S256",
    resource: `${stack.app}/mcp`,
  })) {
    url.searchParams.set(k, v);
  }
  return { url: url.toString(), verifier, state, redirectUri: url.searchParams.get("redirect_uri") };
}
/** The browser starts from the client's own page (another site) and follows its link into the app. */
async function connect(auth) {
  startLink = auth.url;
  await page.goto(`${loopbackBase()}/start`);
  await page.click("#connect");
}
async function exchange(auth, code) {
  const response = await fetch(`${stack.app}/oauth/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: auth.redirectUri, client_id: CLIENT_ID, code_verifier: auth.verifier, resource: `${stack.app}/mcp` }),
  });
  expect(response.status).toBe(200);
  return (await response.json()).access_token;
}
async function mcp(token, name, args) {
  const response = await fetch(`${stack.app}/mcp`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
  });
  return { status: response.status, text: await response.text() };
}
const codeOf = (path) => new URL(path, "http://client").searchParams.get("code");

/** How many agents of that name the person has allowed, as the Access screen's own route lists them. */
const agentsNamed = async () => ((await (await page.request.get(`${stack.app}/_api/agents`)).json()).agents).filter((a) => a.name === "Browser Test Agent").length;

describe("the Allow page, in a browser", () => {
  it("signed out: the hop, sign-in through GitHub, the Allow page; Allow ends with a token that publishes a page", async () => {
    const auth = authorization();
    await connect(auth);
    // From another site the page is reached by the hop, and says who asks and offers sign-in.
    await page.waitForURL(/\/authorize\?/);
    await page.getByRole("link", { name: "Continue with GitHub" }).waitFor();
    expect(await page.textContent("main")).toContain("client.example");
    expect(await page.textContent("main")).toContain("Browser Test Agent");
    // The hop marks its own address and nothing else: the page was reached from another site, with no session cookie.
    expect(page.url()).toContain("_hop=1");
    await page.getByRole("link", { name: "Continue with GitHub" }).click();
    // The GitHub stand-in answers, the callback signs in, and the browser comes back to /authorize with the query kept.
    await page.getByRole("button", { name: "Allow" }).waitFor();
    expect(new URL(page.url()).pathname).toBe("/authorize");
    expect(new URL(page.url()).searchParams.get("state")).toBe(auth.state);
    const text = await page.textContent("main");
    expect(text).toContain("allow-person");
    expect(text).toContain("127.0.0.1");
    expect(text).toContain("a program on your computer");
    [{ id: accountId }] = await stack.query("SELECT id FROM accounts WHERE github_id = ?", who.id);
    // Pressing Allow sends the browser to the client's loopback address, with the code and its state.
    await page.getByRole("button", { name: "Allow" }).click();
    await page.waitForURL(`${loopbackBase()}/callback?**`);
    const back = reached.at(-1);
    expect(new URL(back, "http://client").searchParams.get("state")).toBe(auth.state);
    const token = await exchange(auth, codeOf(back));
    const published = await mcp(token, "publish_artifact", { title: "Made by an allowed agent", html: `<!doctype html>${META}<p>hello</p>` });
    expect(published.status).toBe(200);
    expect(published.text).toContain("viewUrl");
    // The agent is on Access, the page is in Pages (what those screens list, from their own routes).
    expect(await agentsNamed()).toBe(1);
    expect(((await (await page.request.get(`${stack.app}/_api/pages`)).json()).pages).filter((p) => p.title === "Made by an allowed agent")).toHaveLength(1);
    await page.goto(`${stack.app}/access`);
    await page.getByText("Browser Test Agent", { exact: true }).first().waitFor();
  });

  it("signed in: from another site the hop carries the session, a second Allow by the same client leaves one row, and the space chosen is its default", async () => {
    // A shared space the person may publish in (T-0232): the page offers it.
    const spaceId = crypto.randomUUID();
    await stack.query("INSERT INTO spaces (id, name, created_by, created_at) VALUES (?, 'Browser team', ?, ?)", spaceId, accountId, new Date().toISOString());
    await stack.query("INSERT INTO space_members (space_id, account_id, role, added_at) VALUES (?, ?, 'contributor', ?)", spaceId, accountId, new Date().toISOString());
    const auth = authorization();
    await connect(auth);
    await page.getByRole("button", { name: "Allow" }).waitFor();
    await page.getByLabel("New pages go to").selectOption({ label: "Browser team" });
    // Signed in, the same hop carried the Strict session cookie: the Allow page, not the sign-in page.
    expect(page.url()).toContain("_hop=1");
    expect(await page.textContent("main")).toContain("allow-person");
    const before = reached.length;
    await page.getByRole("button", { name: "Allow" }).click();
    await page.waitForURL(`${loopbackBase()}/callback?**`);
    expect(reached.length).toBe(before + 1);
    expect(await agentsNamed()).toBe(1);
    // The new grant's token works.
    const second = await exchange(auth, codeOf(reached.at(-1)));
    const published = await mcp(second, "publish_artifact", { title: "Made in the space", html: `<!doctype html>${META}<p>hello</p>` });
    expect(published.status).toBe(200);
    expect(published.text).toContain("Browser team");
  });

  it("Deny gives the client the denial, and no grant is made", async () => {
    const grantsBefore = await agentsNamed();
    const auth = authorization();
    await connect(auth);
    await page.getByRole("button", { name: "Deny" }).click();
    await page.waitForURL(`${loopbackBase()}/callback?**`);
    const back = new URL(reached.at(-1), "http://client");
    expect(back.searchParams.get("error")).toBe("access_denied");
    expect(back.searchParams.get("state")).toBe(auth.state);
    expect(back.searchParams.get("code")).toBeNull();
    expect(await agentsNamed()).toBe(grantsBefore);
  });

  it("an https redirect address works too: the browser lands on it with the code", async () => {
    const auth = authorization(HTTPS_BACK);
    await connect(auth);
    await page.getByRole("button", { name: "Allow" }).waitFor();
    expect(await page.textContent("main")).toContain("access is sent to client.example");
    expect(await page.textContent("main")).not.toContain("a program on your computer");
    await page.getByRole("button", { name: "Allow" }).click();
    await page.waitForURL(`${HTTPS_BACK}?**`);
    const back = new URL(page.url());
    expect(back.searchParams.get("state")).toBe(auth.state);
    expect(back.searchParams.get("code")).toBeTruthy();
  });

  it("an unknown client is our error page: nothing is redirected", async () => {
    const url = new URL(authorization().url);
    url.searchParams.set("client_id", "https://nobody.example/doc.json");
    await page.goto(url.toString());
    expect(new URL(page.url()).origin).toBe(new URL(stack.app).origin);
    expect(await page.textContent("main")).toContain("This cannot be allowed");
  });

  it("in a popup, signed out and then signed in: the client's callback still has its opener, which never saw the popup as closed (T-0252)", async () => {
    const own = await browser.newContext();
    try {
      const site = await own.newPage();
      for (const signedOut of [true, false]) {
        startLink = authorization().url;
        await site.goto(`${loopbackBase()}/start`);
        const [popup] = await Promise.all([own.waitForEvent("page"), site.click("#popup")]);
        if (signedOut) await popup.getByRole("link", { name: "Continue with GitHub" }).click();
        await popup.getByRole("button", { name: "Allow" }).waitFor();
        expect(await site.evaluate(() => window.opened.closed)).toBe(false);
        await popup.getByRole("button", { name: "Allow" }).click();
        await popup.waitForURL(`${loopbackBase()}/callback?**`);
        expect(await popup.evaluate(() => window.opener !== null)).toBe(true);
        expect(await site.evaluate(() => window.opened.closed)).toBe(false);
        await popup.close();
      }
    } finally {
      await own.close();
    }
  });
});

