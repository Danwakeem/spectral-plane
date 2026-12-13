// T-0064: a person signs in, sees the pages their agent published with a personal key, opens one, takes it down,
// sees its link answer as unknown, and puts it back, in Chromium against both Workers under local 'npm run dev'.
// GitHub is a stand-in on another site, as the real one is (see sign-in.test.mjs).
import { createServer } from "node:http";
import { chromium } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { FOUNDER_KEY, startStack } from "./stack.mjs";

const HOUSE_GITHUB_ID = 1753824;
let stack, browser, context, page, github, otherSite, otherUrl;
let who = { id: 70001, login: "first-person" };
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
      const code = `my-pages-code-${++codes}`;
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
  // Another site: a page that posts the take-down form of this app, with whatever it is given in the address.
  otherSite = createServer((request, response) => {
    const q = new URL(request.url, "http://x").searchParams;
    response.writeHead(200, { "Content-Type": "text/html" }).end(
      `<!doctype html><form method=post action="${stack.app}/pages/take-down"><input name=csrf value="${q.get("csrf")}">` +
        `<input name=artifactId value="${q.get("id")}"><button>go</button></form>`,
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
  await page.getByRole("link", { name: "Sign in with GitHub" }).click();
  if (consent) await page.getByRole("button", { name: "Authorize" }).click();
  await page.waitForURL(`${stack.app}/pages`);
}
async function signOut() {
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.waitForURL(`${stack.app}/`);
}
const bearer = (key) => ({ Authorization: `Bearer ${key}`, "Content-Type": "application/json" });
async function publishAs(key, title) {
  const response = await fetch(`${stack.api}/v1/artifacts`, {
    method: "POST",
    headers: bearer(key),
    body: JSON.stringify({
      title,
      html: `<!doctype html><title>t</title><meta name="description" content="d"><meta property="og:title" content="t"><meta property="og:description" content="d"><p id=hello>hello from ${title.length}</p>`,
    }),
  });
  expect(response.status).toBe(201);
  return response.json();
}
const row = (title) => page.locator(".page", { has: page.getByRole("heading", { name: title, exact: true }) });
const linkAnswers = async (viewUrl) => (await fetch(viewUrl)).status;

let mine, houseLink;
const MARKUP = `<b>Mine</b> "quoted" & <script>window.pwned=1</script>`;

describe("my pages in a browser", () => {
  it("signs a new person in and says they have no pages yet", async () => {
    await signIn();
    expect(await page.textContent("body")).toContain("Connect an agent to publish your first page");
  });

  it("lists a page an agent published with that account's personal key, as plain text with its state, and Open reaches the page on the viewer", async () => {
    const [{ id }] = await stack.query("SELECT id FROM accounts WHERE github_id = ?", who.id);
    const made = await (await fetch(`${stack.api}/v1/accounts/${id}/keys`, { method: "POST", headers: bearer(FOUNDER_KEY), body: "{}" })).json();
    expect(made.key).toBeTruthy();
    mine = await publishAs(made.key, MARKUP);
    // A house page (no owner) and one made by another person must not appear here.
    houseLink = await stack.publish("<!doctype html><p>house</p>");
    await page.goto(`${stack.app}/pages`);
    // The title is text: no element was made from it, and no script ran.
    expect(await row(MARKUP).count()).toBe(1);
    expect(await page.locator("main b, main script").count()).toBe(0);
    expect(await page.evaluate(() => window.pwned)).toBeUndefined();
    expect(await row(MARKUP).textContent()).toContain("Shown.");
    expect(await page.getByRole("heading", { name: "browser test" }).count()).toBe(0);
    expect(await page.evaluate(() => document.scripts.length)).toBe(0);
    const open = row(MARKUP).getByRole("link", { name: "Open" });
    expect(await open.getAttribute("href")).toBe(mine.viewUrl);
    expect(await open.getAttribute("rel")).toBe("noreferrer");
    await open.click();
    await page.waitForURL(mine.viewUrl);
    expect(await page.textContent("#hello")).toContain("hello from");
  });

  it("takes the page down from the list, back in the list still signed in, with its link answering as an unknown link; Put back restores it", async () => {
    await page.goto(`${stack.app}/pages`);
    expect(await linkAnswers(mine.viewUrl)).toBe(200);
    await row(MARKUP).getByRole("button", { name: "Take down" }).click();
    // A same-origin form post answered by a same-site redirect: the Strict cookie goes along.
    await page.waitForURL(`${stack.app}/pages?done=down`);
    expect(await page.textContent("body")).toContain("The page was taken down.");
    expect(await row(MARKUP).textContent()).toContain("Taken down.");
    expect(await row(MARKUP).getByRole("link", { name: "Open" }).count()).toBe(0);
    expect(await linkAnswers(mine.viewUrl)).toBe(404);
    await page.goto(mine.viewUrl);
    expect(await page.textContent("body")).not.toContain("hello from");

    await page.goto(`${stack.app}/pages`);
    await row(MARKUP).getByRole("button", { name: "Put back" }).click();
    await page.waitForURL(`${stack.app}/pages?done=up`);
    expect(await page.textContent("body")).toContain("The page was put back.");
    expect(await row(MARKUP).textContent()).toContain("Shown.");
    expect(await linkAnswers(mine.viewUrl)).toBe(200);
  });

  it("is not moved by a form posted from another site, even one that has the page's id and the form token", async () => {
    await page.goto(`${stack.app}/pages`);
    const csrf = await page.locator('input[name="csrf"]').first().getAttribute("value");
    const id = await row(MARKUP).locator('input[name="artifactId"]').getAttribute("value");
    await page.goto(`${otherUrl}?csrf=${csrf}&id=${id}`);
    const [refused] = await Promise.all([page.waitForResponse((r) => r.url() === `${stack.app}/pages/take-down`), page.getByRole("button", { name: "go" }).click()]);
    expect(refused.status()).toBe(403);
    expect(await linkAnswers(mine.viewUrl)).toBe(200);
  });

  it("keeps the first person's page from the house account and the house's page from them, and lets the house account act on its own", async () => {
    await page.goto(`${stack.app}/pages`);
    expect(await page.getByRole("heading", { name: "browser test" }).count()).toBe(0);
    await signOut();
    who = { id: HOUSE_GITHUB_ID, login: "the-house" };
    consent = false;
    await signIn();
    expect(await row(MARKUP).count()).toBe(0);
    const houseRow = page.locator(".page", { has: page.getByRole("heading", { name: "browser test", exact: true }) });
    expect(await houseRow.count()).toBe(1);
    expect(await houseRow.getByRole("link", { name: "Open" }).getAttribute("href")).toBe(houseLink);
    await houseRow.getByRole("button", { name: "Take down" }).click();
    await page.waitForURL(`${stack.app}/pages?done=down`);
    expect(await linkAnswers(houseLink)).toBe(404);
    await houseRow.getByRole("button", { name: "Put back" }).click();
    await page.waitForURL(`${stack.app}/pages?done=up`);
    expect(await linkAnswers(houseLink)).toBe(200);
    await signOut();
    // A second person sees neither.
    who = { id: 70002, login: "second-person" };
    await signIn();
    expect(await page.locator(".page").count()).toBe(0);
    expect(await page.textContent("body")).toContain("Connect an agent to publish your first page");
  });

  it("leaves no page link in what the API Worker logged (the viewer's own request lines name the links that were opened, as they always do)", async () => {
    const log = stack.logs.join("").split("\n").filter((line) => line.startsWith("[dev] ") && !line.includes("wrangler dev --config")).join("\n");
    expect(log).toContain("POST /pages/take-down");
    for (const url of [mine.viewUrl, houseLink]) {
      expect(log).not.toContain(new URL(url).pathname.slice("/a/".length));
    }
  });
});
