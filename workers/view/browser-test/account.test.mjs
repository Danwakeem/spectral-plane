// T-0091: the Account page in Chromium, against both Workers under local 'npm run dev'. Google and GitHub are stand-ins on
// another site from the app (127.0.0.1 and localhost), so the callback really is a cross-site navigation that carries no
// `Strict` session cookie: the one-hop page is what lets the add flow finish. The journeys: add Google to a GitHub account
// and sign in with it; the founder's case (a Google sign-in that made its own empty account, then added from the GitHub
// account: absorbed); two accounts that both hold something (refused); remove a way; an attacker's callback adds nothing.
import { generateKeyPairSync, sign } from "node:crypto";
import { createServer } from "node:http";
import { chromium } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startStack } from "./stack.mjs";
import { META } from "../test/workers.mjs";

const CLIENT_ID = "1234567890-browser.apps.googleusercontent.com";
const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: "jwk" }), kid: "browser-key", alg: "RS256", use: "sig" };
const b64 = (value) => Buffer.from(typeof value === "string" ? value : JSON.stringify(value)).toString("base64url");

let stack, browser, context, page, google, github;
let googleWho = { sub: "56001", name: "Gia Browser" };
let githubWho = { id: 56100, login: "gh-browser" };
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
      const code = `4/0AeanS0-account-${codes.size + 1}_aBcDeFgHiJk`;
      codes.set(code, { ...googleWho, nonce: url.searchParams.get("nonce") });
      const back = new URL(url.searchParams.get("redirect_uri"));
      back.searchParams.set("code", code);
      back.searchParams.set("state", url.searchParams.get("state"));
      return response.writeHead(302, { Location: back.toString() }).end();
    }
    if (request.method === "POST" && url.pathname === "/token") {
      const form = await bodyOf(request);
      const known = codes.get(form.get("code"));
      response.setHeader("Content-Type", "application/json");
      if (!known) return response.writeHead(400).end(JSON.stringify({ error: "invalid_grant" }));
      const head = b64({ alg: "RS256", kid: "browser-key", typ: "JWT" });
      const now = Math.floor(Date.now() / 1000);
      const body = b64({ iss: "https://accounts.google.com", aud: CLIENT_ID, sub: known.sub, exp: now + 3600, iat: now, nonce: known.nonce, name: known.name });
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
    if (request.method === "GET" && url.pathname === "/user/emails") return response.writeHead(404).end("{}");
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
  });
  browser = await chromium.launch();
  context = await browser.newContext();
  page = await context.newPage();
  page.setDefaultTimeout(8_000);
}, 120_000);

afterAll(async () => {
  await browser?.close();
  google?.close();
  github?.close();
  await stack?.stop();
});

const signOut = async () => {
  await page.goto(`${stack.app}/account`);
  await page.getByRole("button", { name: "Account menu" }).click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await page.waitForURL(`${stack.app}/`);
};
/** What a screen says it did (T-0113: the screens are React; the words after a redirect come from its own table). */
const said = (words) => page.getByRole("status").or(page.getByRole("alert")).filter({ hasText: words }).first().waitFor();
/** The ways the Remove buttons are on: the screen has loaded when the heading is. */
const loaded = () => page.getByText("Ways to sign in", { exact: true }).waitFor();
const removeButtons = () => page.getByRole("button", { name: "Remove", exact: true });
const removeWay = async (provider) => {
  await page.getByRole("listitem").filter({ hasText: provider }).getByRole("button", { name: "Remove" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Remove" }).click();
};
const signInWith = async (provider) => {
  await page.goto(`${stack.app}/`);
  await page.getByRole("link", { name: provider === "github" ? "Continue with GitHub" : "Continue with Google" }).click();
  await page.waitForURL(`${stack.app}/pages`);
};
/** Makes a key in the page and has an agent publish one page with it: the account then holds a page and a key. */
async function holdSomething(title) {
  await page.goto(`${stack.app}/access`);
  await page.getByRole("button", { name: "Make a key" }).click();
  await page.getByRole("dialog").getByLabel("Name").fill(`key-${title}`);
  await page.getByRole("dialog").getByRole("button", { name: "Make a key" }).click();
  const key = (await page.locator("[data-key-text]").textContent()).trim();
  await page.getByRole("dialog").getByRole("button", { name: "Done" }).click();
  const response = await fetch(`${stack.api}/v1/artifacts`, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ title, html: `<!doctype html>${META}<p>${title}</p>` }),
  });
  expect(response.status).toBe(201);
}
const identities = () => stack.query("SELECT provider, subject, account_id AS accountId, added_how AS how FROM identities ORDER BY provider, subject");

describe("the Account page in a browser", () => {
  it("adds Google to a GitHub account, then signing in with Google opens the same account: the same page and key", async () => {
    await signInWith("github");
    await holdSomething("first page");
    await page.goto(`${stack.app}/account`);
    await loaded();
    expect(await removeButtons().count()).toBe(0);
    await page.getByRole("button", { name: "Add Google" }).click();
    await page.waitForURL(/\/account\?done=added/);
    await said("Google was added");
    expect(await page.getByRole("button", { name: "Add Google" }).count()).toBe(0);
    const rows = await identities();
    expect(rows).toEqual([
      { provider: "github", subject: "56100", accountId: rows[0].accountId, how: "first" },
      { provider: "google", subject: "56001", accountId: rows[0].accountId, how: "link" },
    ]);
    // The cookies of the attempt are spent.
    expect((await context.cookies()).map((c) => c.name).sort()).toEqual(["__Host-session"]);
    await signOut();
    await signInWith("google");
    await page.getByText("first page").first().waitFor();
    await page.goto(`${stack.app}/access`);
    await page.getByText("key-first page").first().waitFor();
    await signOut();
  });

  it("the founder's case: a Google sign-in that made its own empty account is absorbed when added from the GitHub account", async () => {
    googleWho = { sub: "56002", name: "Gia Second" };
    await signInWith("google");
    const [own] = (await identities()).filter((i) => i.subject === "56002");
    await signOut();
    await signInWith("github");
    await page.goto(`${stack.app}/account`);
    await loaded();
    // Google 56001 is on this account already, so there is no second Google to add until it is removed.
    expect(await page.getByRole("button", { name: "Add Google" }).count()).toBe(0);
    await removeWay("Google");
    await said("The way was removed.");
    await page.getByRole("button", { name: "Add Google" }).click();
    await page.waitForURL(/\/account\?done=absorbed/);
    await said("nothing in it");
    const rows = await identities();
    const github = rows.find((i) => i.provider === "github");
    expect(rows.find((i) => i.subject === "56002")).toMatchObject({ accountId: github.accountId, how: "link" });
    // The empty account's row stays, marked as absorbed.
    expect(await stack.query("SELECT absorbed_into AS dest FROM accounts WHERE id = ?", own.accountId)).toEqual([{ dest: github.accountId }]);
    await signOut();
    await signInWith("google");
    await page.getByText("first page").first().waitFor();
    await signOut();
  });

  it("refuses with the stated words, and moves nothing, when both accounts hold something", async () => {
    googleWho = { sub: "56003", name: "Gia Third" };
    await signInWith("google");
    await holdSomething("third page");
    await signOut();
    githubWho = { id: 56200, login: "gh-other" };
    await signInWith("github");
    await holdSomething("other page");
    const before = await identities();
    await page.goto(`${stack.app}/account`);
    await loaded();
    await page.getByRole("button", { name: "Add Google" }).click();
    await page.waitForURL(/\/account\?done=refused/);
    await said("That Google account already signs in to a different account here.");
    expect(await identities()).toEqual(before);
    await signOut();
  });

  it("removes a way but never the last one", async () => {
    githubWho = { id: 56100, login: "gh-browser" };
    await signInWith("github");
    await page.goto(`${stack.app}/account`);
    await loaded();
    expect(await removeButtons().count()).toBe(2);
    const googleRows = async () => (await identities()).filter((i) => i.provider === "google" && i.accountId === mine);
    const [{ accountId: mine }] = (await identities()).filter((i) => i.provider === "github" && i.subject === "56100");
    expect(await googleRows()).toHaveLength(1);
    // Hold the account's next read: the way is gone from the database, the screen's list is still the old one, so the screen
    // must not say it was removed yet (T-0258).
    let release, held;
    const gate = new Promise((resolve) => (release = resolve));
    const asked = new Promise((resolve) => (held = resolve));
    await page.route("**/_api/account", async (route) => {
      held();
      await gate;
      await route.continue();
    });
    await removeWay("Google");
    await asked;
    expect(await googleRows()).toEqual([]);
    expect(await page.getByText("The way was removed.").count()).toBe(0);
    release();
    await said("The way was removed.");
    expect(await removeButtons().count()).toBe(0);
    await page.unroute("**/_api/account");
    expect(await googleRows()).toEqual([]);
    expect((await identities()).filter((i) => i.provider === "github" && i.subject === "56100")).toHaveLength(1);
    await signOut();
  });

  it("adds nothing when the browser is sent to the callback with a code for someone else's identity", async () => {
    githubWho = { id: 56100, login: "gh-browser" };
    googleWho = { sub: "56999", name: "Attacker" };
    await signInWith("github");
    const before = await identities();
    // The attacker's page sends the browser to the provider's own authorize address, which answers with a code of the
    // attacker's identity and a state of the attacker's choosing, back to our callback.
    const authorize = new URL(`http://127.0.0.1:${google.address().port}/o/oauth2/v2/auth`);
    authorize.searchParams.set("redirect_uri", `${stack.app}/auth/google/callback`);
    authorize.searchParams.set("state", "a".repeat(64));
    authorize.searchParams.set("nonce", "n".repeat(64));
    await page.goto(authorize.toString());
    // A callback with no binding cookie is a plain sign-in that fails; the person, still signed in, is sent on to their pages.
    await page.waitForURL(`${stack.app}/pages`);
    expect((await identities()).filter((i) => i.subject === "56999")).toEqual([]);
    expect(await identities()).toEqual(before);
    await signOut();
  });
});
