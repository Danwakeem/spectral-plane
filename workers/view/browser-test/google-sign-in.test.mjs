// T-0089: a person signs in with Google in Chromium, against both Workers under local 'npm run dev'. Google and GitHub
// are stand-ins on another site from the app (127.0.0.1 and localhost). Google signs its ID tokens with a key made here
// and publishes it. The flags sign-in-google and sign-in-email-join are on (fixtures/google-api-entry.mjs). The journey:
// a person who has only Google; a person who signs in with GitHub (verified Gmail address) and then with Google, and
// lands in the same account, with the same pages.
import { generateKeyPairSync, sign } from "node:crypto";
import { createServer } from "node:http";
import { chromium } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startStack } from "./stack.mjs";

const CLIENT_ID = "1234567890-browser.apps.googleusercontent.com";
const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: "jwk" }), kid: "browser-key", alg: "RS256", use: "sig" };
const b64 = (value) => Buffer.from(typeof value === "string" ? value : JSON.stringify(value)).toString("base64url");

let stack, browser, context, page, google, github;
// Who each stand-in lets in next.
let googleWho = { sub: "55001", name: "Gia Browser" };
let githubWho = { id: 55100, login: "gh-browser", email: "gia.browser@gmail.com" };
const codes = new Map();
const tokens = new Map();

async function bodyOf(request) {
  let body = "";
  for await (const chunk of request) body += chunk;
  return new URLSearchParams(body);
}

async function googleStandIn() {
  const server = createServer(async (request, response) => {
    const url = new URL(request.url, "http://stand-in");
    if (request.method === "GET" && url.pathname === "/o/oauth2/v2/auth") {
      const code = `4/0AeanS0-browser-${codes.size + 1}_aBcDeFgHiJk`;
      codes.set(code, { ...googleWho, nonce: url.searchParams.get("nonce"), scope: url.searchParams.get("scope") });
      const back = new URL(url.searchParams.get("redirect_uri"));
      back.searchParams.set("code", code);
      back.searchParams.set("state", url.searchParams.get("state"));
      return response.writeHead(302, { Location: back.toString() }).end();
    }
    if (request.method === "POST" && url.pathname === "/token") {
      const form = await bodyOf(request);
      const known = codes.get(form.get("code"));
      response.setHeader("Content-Type", "application/json");
      if (!known || form.get("client_secret") !== "browser-test-google-secret" || form.get("client_id") !== CLIENT_ID) return response.writeHead(400).end(JSON.stringify({ error: "invalid_grant" }));
      const head = b64({ alg: "RS256", kid: "browser-key", typ: "JWT" });
      const now = Math.floor(Date.now() / 1000);
      const body = b64({
        iss: "https://accounts.google.com",
        aud: CLIENT_ID,
        sub: known.sub,
        exp: now + 3600,
        iat: now,
        nonce: known.nonce,
        name: known.name,
        ...(known.email ? { email: known.email, email_verified: true } : {}),
      });
      const signature = sign("RSA-SHA256", Buffer.from(`${head}.${body}`), privateKey).toString("base64url");
      return response.end(JSON.stringify({ access_token: "ya29.unused", token_type: "Bearer", id_token: `${head}.${body}.${signature}` }));
    }
    if (request.method === "GET" && url.pathname === "/certs") {
      return response.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "public, max-age=3600" }).end(JSON.stringify({ keys: [jwk] }));
    }
    response.writeHead(404).end();
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return server;
}

async function githubStandIn() {
  const server = createServer(async (request, response) => {
    const url = new URL(request.url, "http://stand-in");
    response.setHeader("Content-Type", "application/json");
    if (request.method === "GET" && url.pathname === "/login/oauth/authorize") {
      const code = `h-code-${tokens.size + 1}`;
      tokens.set(`gho_${code}`, githubWho);
      const back = new URL(url.searchParams.get("redirect_uri"));
      back.searchParams.set("code", code);
      back.searchParams.set("state", url.searchParams.get("state"));
      return response.writeHead(302, { Location: back.toString() }).end();
    }
    if (request.method === "POST" && url.pathname === "/login/oauth/access_token") {
      const form = await bodyOf(request);
      return response.end(JSON.stringify({ access_token: `gho_${form.get("code")}`, token_type: "bearer", scope: "" }));
    }
    const person = tokens.get(/^Bearer (.+)$/.exec(request.headers.authorization ?? "")?.[1]);
    if (request.method === "GET" && url.pathname === "/user") return person ? response.end(JSON.stringify({ id: person.id, login: person.login })) : response.writeHead(401).end("{}");
    if (request.method === "GET" && url.pathname === "/user/emails") return person ? response.end(JSON.stringify([{ email: person.email, primary: true, verified: true }])) : response.writeHead(401).end("{}");
    response.writeHead(404).end();
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return server;
}

beforeAll(async () => {
  google = await googleStandIn();
  github = await githubStandIn();
  stack = await startStack({
    github: `http://127.0.0.1:${github.address().port}`,
    google: `http://127.0.0.1:${google.address().port}`,
    entries: { api: "../test/fixtures/google-api-entry.mjs" },
    posthogToken: "phc_browser_test",
  });
  browser = await chromium.launch();
  context = await browser.newContext();
  page = await context.newPage();
}, 120_000);

afterAll(async () => {
  await browser?.close();
  google?.close();
  github?.close();
  await stack?.stop();
});

const signOut = async () => {
  await page.goto(`${stack.app}/pages`);
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.waitForURL(`${stack.app}/`);
};

describe("sign in with Google in a browser", () => {
  it("shows the Google button beside GitHub's, and signs a person who has only Google in, with the session in a hardened cookie", async () => {
    await page.goto(`${stack.app}/`);
    expect(await page.getByRole("link", { name: "Continue with GitHub" }).count()).toBe(1);
    await page.getByRole("link", { name: "Continue with Google" }).click();
    await page.waitForURL(`${stack.app}/pages`);
    expect(page.url()).toBe(`${stack.app}/pages`);
    expect(await page.textContent("body")).toContain("Gia Browser");
    const [session] = (await context.cookies()).filter((c) => c.name === "__Host-session");
    expect(session).toMatchObject({ httpOnly: true, secure: true, sameSite: "Strict", path: "/" });
    expect([...codes.values()].at(-1).scope).toBe("openid email profile");
    expect(await stack.query("SELECT provider, subject, email_hash AS hash FROM identities")).toEqual([{ provider: "google", subject: "55001", hash: null }]);
    await signOut();
    // The same person again: the same account.
    await page.getByRole("link", { name: "Continue with Google" }).click();
    await page.waitForURL(`${stack.app}/pages`);
    expect((await stack.query("SELECT COUNT(*) AS n FROM accounts"))[0].n).toBe(1);
    await signOut();
  });

  it("puts a Google sign-in with the same verified Gmail address into the GitHub account, with the same pages", async () => {
    await page.goto(`${stack.app}/`);
    await page.getByRole("link", { name: "Continue with GitHub" }).click();
    await page.waitForURL(`${stack.app}/pages`);
    expect(await page.textContent("body")).toContain("gh-browser");
    await signOut();
    googleWho = { sub: "55002", name: "Gia Other Name", email: "Gia.Browser@Gmail.com" };
    await page.getByRole("link", { name: "Continue with Google" }).click();
    // A join by address lands on the page that says so, once (R-0012 A5, T-0091).
    await page.waitForURL(`${stack.app}/pages?joined=1`);
    expect(await page.textContent("body")).toContain("Its verified address is the same as your GitHub sign-in, so this is the same account.");
    // The account's first name, GitHub's: it is the GitHub account.
    expect(await page.textContent("body")).toContain("gh-browser");
    const rows = await stack.query("SELECT provider, subject, added_how AS how FROM identities ORDER BY provider, subject");
    expect(rows).toEqual([
      { provider: "github", subject: "55100", how: "first" },
      { provider: "google", subject: "55001", how: "first" },
      { provider: "google", subject: "55002", how: "email" },
    ]);
    expect((await stack.query("SELECT COUNT(*) AS n FROM accounts"))[0].n).toBe(2);
  });
});
