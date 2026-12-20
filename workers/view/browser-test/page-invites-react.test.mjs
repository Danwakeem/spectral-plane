// T-0168 (R-0024 I2): inviting a person to a private page, in Chromium against both Workers under local 'npm run dev' (the sign-in stand-in is as in
// pins-react.test.mjs). The main path only, at one width, in light: the owner makes a view link from Sharing, which shows it in the dialog once (T-0181): Copy puts it on the
// clipboard, the Live invites list shows the new invite, and once the dialog is closed the secret is in no DOM, address, history or storage; a second person opens it from another site (the hop), signs in, comes back to the invite (the resume), is told which name others will see (their sign-in name), accepts, sees the
// page with its role, finds it under Shared with me (T-0169), comments, and cannot resolve or share; the owner removes them and their next request is the unknown page. The rules are tested in
// workers/api/test/page-invites.test.ts. Waits are on locators and events only (FDN-027).
import { openMenu, pressMenu } from "./page-view.mjs";
import { createServer } from "node:http";
import { chromium } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { META } from "../test/workers.mjs";
import { FOUNDER_KEY, startStack } from "./stack.mjs";

let stack, browser, github, otherSite, otherUrl, owner, guest;
let who = null;
const tokens = new Map();
let codes = 0;

async function standIn() {
  const server = createServer(async (request, response) => {
    const url = new URL(request.url, "http://stand-in");
    let body = "";
    for await (const chunk of request) body += chunk;
    if (request.method === "GET" && url.pathname === "/login/oauth/authorize") {
      const code = `invite-code-${++codes}`;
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

const DANA = { id: 74001, login: "dana-owner" };
const GUS = { id: 74002, login: "gus-guest" };
let link = "";

beforeAll(async () => {
  github = await standIn();
  stack = await startStack({ github: `http://127.0.0.1:${github.address().port}` });
  // Another site, whose page holds the link a person was sent.
  otherSite = createServer((request, response) => {
    response.writeHead(200, { "Content-Type": "text/html" }).end(`<!doctype html><a id="go" href="${link}">the link in a chat</a>`);
  });
  await new Promise((resolve) => otherSite.listen(0, "127.0.0.1", resolve));
  otherUrl = `http://127.0.0.1:${otherSite.address().port}/`;
  browser = await chromium.launch();
  owner = await (await browser.newContext({ viewport: { width: 1280, height: 1000 }, colorScheme: "light", permissions: ["clipboard-read", "clipboard-write"] })).newPage();
  guest = await (await browser.newContext({ viewport: { width: 1280, height: 1000 }, colorScheme: "light" })).newPage();
  owner.setDefaultTimeout(8_000);
  guest.setDefaultTimeout(8_000);
}, 180_000);

afterAll(async () => {
  await browser?.close();
  github?.close();
  otherSite?.close();
  await stack?.stop();
});

const see = (locator) => locator.first().waitFor({ state: "visible" });
const count = (locator, n) => expect.poll(() => locator.count(), { timeout: 8_000 }).toBe(n);
const frameOf = (p) => p.frameLocator('iframe[title="Your page"]');
const bearer = (key) => ({ Authorization: `Bearer ${key}`, "Content-Type": "application/json" });

async function signIn(p, as) {
  who = as;
  await p.goto(`${stack.app}/`);
  await p.getByRole("link", { name: "Continue with GitHub" }).click();
  await p.waitForURL(`${stack.app}/pages`);
}

describe("inviting a person to a private page", () => {
  it("the owner makes a view link; a second person comes from another site, signs in, is brought back, accepts, comments, and is removed", async () => {
    // The owner, with a private page (the default) and a name.
    await signIn(owner, DANA);
    const [{ id: accountId }] = await stack.query("SELECT id FROM accounts WHERE github_id = ?", DANA.id);
    await stack.query("UPDATE accounts SET display_name = 'Dana' WHERE id = ?", accountId);
    const key = (await (await fetch(`${stack.api}/v1/accounts/${accountId}/keys`, { method: "POST", headers: bearer(FOUNDER_KEY), body: "{}" })).json()).key;
    const html = `<!doctype html><html><head><meta charset="utf-8">${META}<title>Plan</title></head><body><h1 id="top">Plan</h1><p id="costs">Hosting stays under fifteen dollars a month.</p></body></html>`;
    const made = await fetch(`${stack.api}/v1/artifacts`, { method: "POST", headers: bearer(key), body: JSON.stringify({ title: "Plan", html }) });
    expect(made.status).toBe(201);
    const { artifactId } = await made.json();

    // Sharing: nobody yet; a view link is made in the dialog and shown there once.
    await owner.goto(`${stack.app}/pages/${artifactId}`);
    await pressMenu(owner, "Sharing");
    const dialog = owner.getByRole("dialog", { name: "Share this page" });
    await see(dialog.getByText("Nobody else has access yet."));
    const before = owner.url();
    await dialog.getByRole("button", { name: "Make a link" }).click();
    link = await dialog.getByRole("textbox", { name: "Invite link" }).inputValue();
    expect(link).toMatch(new RegExp(`^${stack.app}/invite/[0-9a-f]{64}$`));
    // The person never left the page view, and Copy puts exactly the link on the clipboard.
    expect(owner.url()).toBe(before);
    await dialog.getByRole("button", { name: "Copy", exact: true }).click();
    await see(dialog.getByRole("button", { name: "Copied" }));
    expect(await owner.evaluate(() => navigator.clipboard.readText())).toBe(link);
    // The live list shows the new invite without a reload.
    await count(dialog.locator("[data-invite]"), 1);
    // Closing forgets the link: it is in no DOM, address, history or storage, and opening Sharing again does not show it.
    await owner.keyboard.press("Escape");
    await count(owner.getByRole("dialog"), 0);
    const secret = link.slice(-64);
    const kept = await owner.evaluate(() => ({
      html: document.documentElement.outerHTML,
      url: location.href,
      state: JSON.stringify(history.state),
      local: JSON.stringify({ ...localStorage }),
      session: JSON.stringify({ ...sessionStorage }),
      cookie: document.cookie,
    }));
    for (const [where, text] of Object.entries(kept)) expect(text, where).not.toContain(secret);
    await pressMenu(owner, "Sharing");
    await see(owner.getByRole("dialog", { name: "Share this page" }).locator("[data-invite]"));
    await count(owner.getByRole("dialog").getByRole("textbox", { name: "Invite link" }), 0);
    expect(await owner.evaluate(() => document.documentElement.outerHTML)).not.toContain(secret);
    await owner.keyboard.press("Escape");
    await count(owner.getByRole("dialog"), 0);
    // Only the hash is stored.
    const rows = await stack.query("SELECT fingerprint, role FROM invites WHERE target_id = ?", artifactId);
    expect(rows).toHaveLength(1);
    expect(rows[0].role).toBe("view");
    expect(JSON.stringify(rows)).not.toContain(link.slice(-64));

    // T-0184: Sharing… in a tile's menu on the list opens the dialog over the list, which stays as it was (path and search); a link is made there, and closing returns to the list.
    await owner.goto(`${stack.app}/pages?q=Plan`);
    await owner.getByRole("button", { name: "Actions for Plan" }).click();
    await owner.getByRole("menuitem", { name: "Sharing…" }).click();
    const onList = owner.getByRole("dialog", { name: "Share this page" });
    await see(onList.locator("[data-invite]"));
    expect(new URL(owner.url()).pathname).toBe("/pages");
    expect(new URL(owner.url()).searchParams.get("q")).toBe("Plan");
    await onList.getByRole("button", { name: "Make a link" }).click();
    const listLink = await onList.getByRole("textbox", { name: "Invite link" }).inputValue();
    expect(listLink).toMatch(new RegExp(`^${stack.app}/invite/[0-9a-f]{64}$`));
    await count(onList.locator("[data-invite]"), 2);
    expect(owner.url()).not.toContain(listLink.slice(-64));
    await owner.keyboard.press("Escape");
    await count(owner.getByRole("dialog"), 0);
    expect(owner.url()).toBe(`${stack.app}/pages?q=Plan`);
    await see(owner.locator(`[data-page-card="${artifactId}"]`));
    await owner.getByRole("button", { name: "Actions for Plan" }).click();
    await owner.getByRole("menuitem", { name: "Sharing…" }).click();
    await count(owner.getByRole("dialog").getByRole("textbox", { name: "Invite link" }), 0);
    expect(await owner.evaluate(() => document.documentElement.outerHTML)).not.toContain(listLink.slice(-64));
    await owner.keyboard.press("Escape");
    await count(owner.getByRole("dialog"), 0);
    await stack.query("DELETE FROM invites WHERE target_id = ? AND fingerprint != ?", artifactId, rows[0].fingerprint);

    // The guest, signed out, follows the link from another site: the hop, then the one sentence; sign-in brings them back to the invite.
    await guest.goto(otherUrl);
    await guest.locator("#go").click();
    await see(guest.getByText("Sign in to see what it is."));
    who = GUS;
    await guest.getByRole("link", { name: "Continue with GitHub" }).click();
    // Back on the invite: the sign-in name is a good name, so no name is asked (T-0179); the offer says what others will see.
    await guest.waitForURL(link);
    await see(guest.getByRole("heading", { name: "Dana invited you to view the page Plan" }));
    await see(guest.getByText("People with access to this page will see you as gus-guest."));
    await guest.getByRole("button", { name: "Accept" }).click();

    // The page, with whose it is and the role; its own content; no controls of an owner.
    await guest.waitForURL(`${stack.app}/pages/${artifactId}`);
    await see(guest.getByRole("heading", { name: "Plan", level: 1 }));
    await see(guest.getByText("Dana’s page"));
    await see(guest.getByText("Can view and comment", { exact: true }));
    await see(frameOf(guest).locator("#costs"));
    // T-0180: those controls live in the toolbar's menu, which a guest has without them.
    const guestMenu = await openMenu(guest);
    await count(guestMenu.getByRole("menuitem", { name: /Sharing|Make (public|private)/ }), 0);
    await guest.keyboard.press("Escape");

    // It comments, and cannot resolve.
    await guest.getByRole("button", { name: "Comment", exact: true }).click();
    await see(guest.locator("[data-hint]"));
    await frameOf(guest).locator("#costs").click();
    await see(guest.locator("[data-compose]"));
    await guest.locator("#compose-note").fill("Say what each line costs.");
    await guest.getByRole("button", { name: "Save" }).click();
    // T-0187: the thread just written shows in a popover at its bubble; the comments list stays closed.
    await see(guest.locator('[data-popover-thread="1"]').getByText("Say what each line costs."));
    await count(guest.getByRole("button", { name: "Resolve" }), 0);
    const comments = await stack.query("SELECT label FROM comments WHERE artifact_id = ?", artifactId);
    expect(comments).toHaveLength(1);

    // Shared with me (T-0169): a third tab on Pages, with the page, whose it is and the role; a reload stays on it; the card opens the page.
    await guest.goto(`${stack.app}/pages`);
    await guest.getByRole("tab", { name: /Shared with me/ }).click();
    await guest.waitForURL(`${stack.app}/pages?tab=shared`);
    const card = guest.locator(`[data-shared-card="${artifactId}"]`);
    await see(card.getByText("Dana’s page"));
    await see(card.getByText("Can view", { exact: true }));
    await count(card.getByRole("button"), 0);
    await guest.reload();
    await see(guest.locator(`[data-shared-card="${artifactId}"]`));
    await guest.locator(`[data-shared-card="${artifactId}"]`).getByRole("link", { name: "Plan" }).click();
    await guest.waitForURL(`${stack.app}/pages/${artifactId}`);

    // The owner sees them, and Remove ends it on their next request.
    await owner.goto(`${stack.app}/pages/${artifactId}?sharing=1`);
    const people = owner.getByRole("dialog", { name: "Share this page" }).locator("[data-person]");
    await see(people.getByText("gus-guest"));
    await people.getByRole("button", { name: "Remove" }).click();
    await count(owner.getByRole("dialog").locator("[data-person]"), 0);

    // A public page (T-0175): Sharing says so in place of the invite form (the rules are in the workers project).
    await stack.query("UPDATE artifacts SET visibility = NULL WHERE id = ?", artifactId);
    await owner.reload();
    const sharing = owner.getByRole("dialog", { name: "Share this page" });
    await see(sharing.getByText("This page is public: anyone with the link can already open it. Make it private to invite people."));
    await count(sharing.getByRole("button", { name: "Make a link" }), 0);
    expect((await guest.request.get(`${stack.app}/_api/pages/${artifactId}`)).status()).toBe(404);
    await guest.reload();
    await count(guest.getByRole("heading", { name: "Plan", level: 1 }), 0);
    // And it drops out of the list on the next load.
    await guest.goto(`${stack.app}/pages?tab=shared`);
    await see(guest.getByText("Nothing is shared with you"));
    await count(guest.locator("[data-shared-card]"), 0);
  });
});
