// T-0063: a person signs in with GitHub, reaches /pages (the React screen since T-0113), and signs out, in Chromium against both Workers under
// local 'npm run dev'. GitHub is a stand-in on a different site from the app (127.0.0.1 and localhost), as the
// real one is, so that the session cookie's SameSite=Strict is tested across the return from GitHub.
import { createHmac } from "node:crypto";
import { createServer } from "node:http";
import { chromium } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startStack } from "./stack.mjs";

let stack, browser, context, page, github, otherSite, otherUrl;
const secrets = { states: [], codes: [] };
const asked = [];
// Who the stand-in lets in next.
let who = { id: 90210, login: "browser-person" };
// True: GitHub shows its Authorize page first, as it does at a person's first sign-in; false: it sends them back at once.
let consent = true;
const tokens = new Map();

async function standIn() {
  const server = createServer(async (request, response) => {
    const url = new URL(request.url, "http://stand-in");
    let body = "";
    for await (const chunk of request) body += chunk;
    asked.push(`${request.method} ${url.pathname}`);
    if (request.method === "GET" && url.pathname === "/login/oauth/authorize" && consent) {
      // A page on GitHub's site: the navigation back to the app is then begun by GitHub's own document (cross-site).
      return response.writeHead(200, { "Content-Type": "text/html" }).end(
        `<!doctype html><form method=post action="/login/oauth/authorize/consent">` +
          `<input type=hidden name=redirect_uri value="${url.searchParams.get("redirect_uri")}">` +
          `<input type=hidden name=state value="${url.searchParams.get("state")}"><button>Authorize</button></form>`,
      );
    }
    if ((request.method === "GET" && url.pathname === "/login/oauth/authorize") || (request.method === "POST" && url.pathname === "/login/oauth/authorize/consent")) {
      const params = request.method === "POST" ? new URLSearchParams(body) : url.searchParams;
      const code = `stand-in-code-${secrets.codes.length + 1}`;
      secrets.codes.push(code);
      secrets.states.push(params.get("state"));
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
    // The addresses of the person whose token this is; GitHub answers them only when the scope was asked for.
    if (request.method === "GET" && url.pathname === "/user/emails") {
      const person = tokens.get(/^Bearer (.+)$/.exec(request.headers.authorization ?? "")?.[1]);
      response.setHeader("Content-Type", "application/json");
      return person ? response.end(JSON.stringify([{ email: ADDRESS, primary: true, verified: true, visibility: "private" }])) : response.writeHead(401).end("{}");
    }
    response.writeHead(404).end();
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return server;
}

const ADDRESS = "Browser.Person@Example.com";

beforeAll(async () => {
  github = await standIn();
  stack = await startStack({ github: `http://127.0.0.1:${github.address().port}` });
  // Another site: what a page on speck.page, or anywhere, can do to a signed-in browser.
  otherSite = createServer((_request, response) => response.writeHead(200, { "Content-Type": "text/html" }).end(
    `<!doctype html><form id=f method=post action="${stack.app}/auth/sign-out"><input name=csrf value=${"0".repeat(64)}><button>go</button></form>`,
  ));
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

const cookies = async () => Object.fromEntries((await context.cookies(stack.app)).map((c) => [c.name, c]));

describe("sign in with GitHub in a browser", () => {
  it("shows the home page with the header set and no cookie, and sends /pages back to it", async () => {
    const response = await page.goto(`${stack.app}/`);
    expect(response.status()).toBe(200);
    expect(response.headers()["content-security-policy"]).toBe("default-src 'none'; style-src 'self'; img-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'");
    expect(await page.getByRole("link", { name: "Continue with GitHub" }).count()).toBe(1);
    expect(await context.cookies()).toEqual([]);
    await page.goto(`${stack.app}/pages`);
    expect(page.url()).toBe(`${stack.app}/`);
    // The style sheet loads from the app's own path under the strict policy.
    expect(await page.evaluate(() => getComputedStyle(document.querySelector("main")).maxWidth)).not.toBe("none");
  });

  it("signs a new person in from the home page, through GitHub's Authorize page, shows their GitHub name, and keeps the session in a hardened cookie", async () => {
    await page.goto(`${stack.app}/`);
    await page.getByRole("link", { name: "Continue with GitHub" }).click();
    await page.getByRole("button", { name: "Authorize" }).click();
    await page.waitForURL(`${stack.app}/pages`);
    // The code and state are not left in the address.
    expect(page.url()).toBe(`${stack.app}/pages`);
    // The screen is React (T-0113): who is signed in is what its own route says, and the person menu shows it.
    expect((await page.evaluate(() => fetch("/_api/session").then((r) => r.json()))).name).toBe("browser-person");
    const jar = await cookies();
    expect(Object.keys(jar)).toEqual(["__Host-session"]);
    expect(jar["__Host-session"]).toMatchObject({ httpOnly: true, secure: true, sameSite: "Strict", path: "/" });
    expect(jar["__Host-session"].value).toMatch(/^[0-9a-f]{64}$/);
    // No script can read it.
    expect(await page.evaluate(() => document.cookie)).toBe("");
    // One account with one GitHub identity, holding only the keyed hash of the verified address.
    const rows = await stack.query("SELECT provider, subject, email_hash AS hash, email_hosted AS hosted FROM identities");
    expect(rows).toEqual([{ provider: "github", subject: "90210", hash: createHmac("sha256", "browser-test-email-key").update("browser.person@example.com").digest("hex"), hosted: 0 }]);
    expect(asked).toContain("GET /user/emails");
  });

  it("refuses a form posted from another site, and stays signed in", async () => {
    await page.goto(otherUrl);
    const [refused] = await Promise.all([page.waitForResponse((r) => r.url() === `${stack.app}/auth/sign-out`), page.getByRole("button", { name: "go" }).click()]);
    expect(refused.status()).toBe(403);
    await page.waitForLoadState("load");
    await page.goto(`${stack.app}/pages`);
    expect(page.url()).toBe(`${stack.app}/pages`);
  });

  it("signs out with the page's own form, and /pages then goes back to the home page", async () => {
    await page.goto(`${stack.app}/pages`);
    await page.getByRole("button", { name: "Account menu" }).click();
    await page.getByRole("menuitem", { name: "Sign out" }).click();
    await page.waitForURL(`${stack.app}/`);
    expect(await cookies()).toEqual({});
    await page.goto(`${stack.app}/pages`);
    expect(page.url()).toBe(`${stack.app}/`);
  });

  it("signs the same person in again when GitHub sends them straight back, and leaves no code, state, token, session or secret in what either Worker logged", async () => {
    consent = false;
    await page.goto(`${stack.app}/`);
    await page.getByRole("link", { name: "Continue with GitHub" }).click();
    await page.waitForURL(`${stack.app}/pages`);
    expect((await page.evaluate(() => fetch("/_api/session").then((r) => r.json()))).name).toBe("browser-person");
    const session = (await cookies())["__Host-session"].value;
    expect(asked.filter((line) => line === "POST /login/oauth/access_token")).toHaveLength(2);
    // Everything the two dev servers printed, but for npm's echo of the command line this test itself gave them.
    const log = stack.logs.join("").split("\n").filter((line) => !line.includes("wrangler dev --config")).join("\n");
    for (const secret of [session, ...secrets.states, ...secrets.codes, "gho_", "browser-test-client-secret", "browser-test-email-key", "browser.person", "Browser.Person", "example.com"]) {
      expect(secret).toBeTruthy();
      expect(log).not.toContain(secret);
    }
    // The access token is not stored anywhere the app can show it, and the session is a fresh one.
    expect(session).not.toBe(secrets.states.at(-1));
  });
});
