// T-0220 (FDN-091): the screen to manage a space, in Chromium against both Workers under local 'npm run dev' (the sign-in stand-in is as in spaces-react.test.mjs).
// Main path, one width, light: an Admin makes a space, opens "Manage space" from the picker, makes an invite link (shown once in a dialog; Copy puts it on the clipboard; after the
// dialog closes it is in no DOM, address, history state or storage), a second person signs in, opens the link and accepts, appears in the members list, and sees only "Leave space"
// on the same screen (as a Viewer, and as a Contributor); the Admin turns public pages off (after a question), "Make public…" is no longer offered in the space, and the Admin removes the
// member, who then finds the space gone. T-0221 adds, on the same screen: the Admin changes the member's role from a select, renames the space (the picker shows the new name), is told
// in the server's words that a space with a page cannot be deleted, and deletes it once the page has moved out: they land on Personal and the space is gone from the picker. The rules are tested in workers/api/test/app-spaces-invites.test.ts. Waits are on locators and events only (FDN-027).
import { createServer } from "node:http";
import { chromium } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { FOUNDER_KEY, startStack } from "./stack.mjs";

let stack, browser, github, admin, guest;
let who = null;
const tokens = new Map();
let codes = 0;

async function standIn() {
  const server = createServer(async (request, response) => {
    const url = new URL(request.url, "http://stand-in");
    let body = "";
    for await (const chunk of request) body += chunk;
    if (request.method === "GET" && url.pathname === "/login/oauth/authorize") {
      const code = `manage-code-${++codes}`;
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

const DANA = { id: 75001, login: "dana-admin" };
const GUS = { id: 75002, login: "gus-member" };

beforeAll(async () => {
  github = await standIn();
  stack = await startStack({ github: `http://127.0.0.1:${github.address().port}` });
  browser = await chromium.launch();
  admin = await (await browser.newContext({ viewport: { width: 1280, height: 1000 }, colorScheme: "light", permissions: ["clipboard-read", "clipboard-write"] })).newPage();
  guest = await (await browser.newContext({ viewport: { width: 1280, height: 1000 }, colorScheme: "light" })).newPage();
  admin.setDefaultTimeout(8_000);
  guest.setDefaultTimeout(8_000);
}, 180_000);

afterAll(async () => {
  await browser?.close();
  github?.close();
  await stack?.stop();
});

const see = (locator) => locator.first().waitFor({ state: "visible" });
const count = (locator, n) => expect.poll(() => locator.count(), { timeout: 8_000 }).toBe(n);
const bearer = (key) => ({ Authorization: `Bearer ${key}`, "Content-Type": "application/json" });

async function signIn(p, as) {
  who = as;
  await p.goto(`${stack.app}/`);
  await p.getByRole("link", { name: "Continue with GitHub" }).click();
  await p.waitForURL(`${stack.app}/pages`);
}

describe("managing a space", () => {
  it("an Admin invites a person, who joins and sees only Leave; public pages go off; the Admin removes the person", async () => {
    await signIn(admin, DANA);
    const [{ id: accountId }] = await stack.query("SELECT id FROM accounts WHERE github_id = ?", DANA.id);
    const key = (await (await fetch(`${stack.api}/v1/accounts/${accountId}/keys`, { method: "POST", headers: bearer(FOUNDER_KEY), body: "{}" })).json()).key;
    const html = `<!doctype html><title>t</title><meta name="description" content="d"><meta property="og:title" content="t"><meta property="og:description" content="d"><p>hello</p>`;
    expect((await fetch(`${stack.api}/v1/artifacts`, { method: "POST", headers: bearer(key), body: JSON.stringify({ title: "Plan", html }) })).status).toBe(201);

    // A space from the picker; its page; "Make public…" is offered while public pages are allowed.
    await admin.locator("[data-space-picker]").click();
    await admin.getByRole("menuitem", { name: "New space…" }).click();
    await admin.getByRole("alertdialog").getByLabel("Space name").fill("Studio <i>one</i>");
    await admin.getByRole("alertdialog").getByRole("button", { name: "Create space" }).click();
    await admin.waitForURL(/\/pages\?space=[0-9a-f-]{36}$/);
    const spaceId = new URL(admin.url()).searchParams.get("space");
    await admin.goto(`${stack.app}/pages`);
    await admin.getByRole("button", { name: "Actions for Plan" }).click();
    await admin.getByRole("menuitem", { name: "Move to a space…" }).click();
    await admin.getByRole("alertdialog").getByRole("button", { name: /Studio/ }).click();
    await count(admin.getByRole("alertdialog"), 0);
    await admin.goto(`${stack.app}/pages?space=${spaceId}`);
    await admin.getByRole("button", { name: "Actions for Plan" }).click();
    await see(admin.getByRole("menuitem", { name: "Make public…" }));
    await admin.keyboard.press("Escape");

    // The way in: the picker of a chosen space offers "Manage space" to an Admin.
    await admin.locator("[data-space-picker]").click();
    await admin.getByRole("menuitem", { name: "Manage space" }).click();
    await admin.waitForURL(`${stack.app}/spaces/${spaceId}`);
    await see(admin.getByRole("heading", { name: "Studio <i>one</i>", level: 1 }));
    await count(admin.locator("[data-member]"), 1);
    await see(admin.locator("[data-member]").getByText("You", { exact: true }));
    await count(admin.locator("[data-invite]"), 0);

    // The invite: a role, a button, the link shown once in a dialog.
    await admin.getByRole("button", { name: "Invite someone" }).click();
    const dialog = admin.getByRole("dialog");
    await see(dialog.getByText("Does what a Viewer does, and also edits pages."));
    const before = admin.url();
    await dialog.getByRole("button", { name: "Make a link" }).click();
    const link = await dialog.getByRole("textbox", { name: "Invite link" }).inputValue();
    expect(link).toMatch(new RegExp(`^${stack.app}/invite/[0-9a-f]{64}$`));
    await see(dialog.getByText(/works once, for 7 days/));
    await see(dialog.getByText(/cannot be shown again/));
    expect(admin.url()).toBe(before);
    await dialog.getByRole("button", { name: "Copy", exact: true }).click();
    await see(dialog.getByRole("button", { name: "Copied" }));
    expect(await admin.evaluate(() => navigator.clipboard.readText())).toBe(link);
    await dialog.getByRole("button", { name: "Done" }).click();
    await count(admin.getByRole("dialog"), 0);
    // The live list has the invite (no link in it); the secret is in no DOM, address, history state, storage or cookie.
    await count(admin.locator("[data-invite]"), 1);
    const secret = link.slice(-64);
    const kept = await admin.evaluate(() => ({ html: document.documentElement.outerHTML, url: location.href, state: JSON.stringify(history.state), local: JSON.stringify({ ...localStorage }), session: JSON.stringify({ ...sessionStorage }), cookie: document.cookie }));
    for (const [where, text] of Object.entries(kept)) expect(text, where).not.toContain(secret);
    expect(JSON.stringify(await stack.query("SELECT fingerprint, role FROM invites WHERE target_id = ?", spaceId))).not.toContain(secret);

    // The second person signs in, opens the link, accepts, and lands in the space.
    await signIn(guest, GUS);
    await guest.goto(link);
    await guest.getByRole("button", { name: "Accept" }).click();
    await guest.waitForURL(`${stack.app}/pages?space=${spaceId}`);

    // The Admin sees them as a member and the invite spent.
    await admin.reload();
    await count(admin.locator("[data-member]"), 2);
    await count(admin.locator("[data-invite]"), 0);
    const row = admin.locator("[data-member]").filter({ hasText: "gus-member" });
    // (T-0221: the role is now the value of a select, not a badge.)
    await expect.poll(() => row.getByLabel("Role of gus-member").inputValue()).toBe("viewer");

    // A Viewer, then a Contributor, sees only Leave on the same screen, and the picker says Leave.
    for (const role of ["viewer", "contributor"]) {
      await stack.query("UPDATE space_members SET role = ? WHERE space_id = ? AND account_id != ?", role, spaceId, accountId);
      await guest.goto(`${stack.app}/spaces/${spaceId}`);
      await see(guest.getByText("Leave space", { exact: true }));
      await count(guest.getByRole("button", { name: /Invite someone|Remove/ }), 0);
      await count(guest.getByRole("switch"), 0);
      await count(guest.locator("[data-member]"), 0);
      await guest.goto(`${stack.app}/pages?space=${spaceId}`);
      await guest.locator("[data-space-picker]").click();
      await see(guest.getByRole("menuitem", { name: "Leave space…" }));
      await count(guest.getByRole("menuitem", { name: "Manage space" }), 0);
      await guest.keyboard.press("Escape");
    }

    // Public pages off: asked first, then the page is not offered "Make public…" in this space.
    await admin.getByRole("switch", { name: "Public pages are allowed" }).click();
    const ask = admin.getByRole("alertdialog");
    await see(ask.getByText(/becomes private/));
    await ask.getByRole("button", { name: "Make them private" }).click();
    await see(admin.getByText(/Public pages are not allowed now/));
    await see(admin.getByRole("switch", { name: "Public pages are not allowed" }));
    await admin.goto(`${stack.app}/pages?space=${spaceId}`);
    await admin.getByRole("button", { name: "Actions for Plan" }).click();
    await see(admin.getByRole("menuitem", { name: "Copy link" }));
    await count(admin.getByRole("menuitem", { name: /Make public/ }), 0);
    await admin.keyboard.press("Escape");

    // The Admin changes the member's role from the row's select, and renames the space; the picker shows the new name.
    await admin.goto(`${stack.app}/spaces/${spaceId}`);
    await admin.getByLabel("Role of gus-member").selectOption("viewer");
    await see(admin.getByText("The role was changed."));
    expect(await stack.query("SELECT role FROM space_members WHERE space_id = ? AND account_id != ?", spaceId, accountId)).toEqual([{ role: "viewer" }]);
    await admin.getByRole("button", { name: "Rename space…" }).click();
    await admin.getByRole("alertdialog").getByLabel("Space name").fill("Studio two");
    await admin.getByRole("alertdialog").getByRole("button", { name: "Rename", exact: true }).click();
    await see(admin.getByRole("heading", { name: "Studio two", level: 1 }));
    await see(admin.getByText("The space was renamed."));
    expect(await stack.query("SELECT name FROM spaces WHERE id = ?", spaceId)).toEqual([{ name: "Studio two" }]);

    // The Admin removes the member after a question that says what it does; the member then finds the space gone.
    await admin.getByRole("button", { name: "Remove gus-member" }).click();
    await see(admin.getByRole("alertdialog").getByText(/lose this space’s pages at once, and the invite links they made stop working/));
    await admin.getByRole("alertdialog").getByRole("button", { name: "Remove", exact: true }).click();
    await count(admin.locator("[data-member]"), 1);
    expect(await stack.query("SELECT COUNT(*) AS n FROM space_members WHERE space_id = ?", spaceId)).toEqual([{ n: 1 }]);
    await guest.goto(`${stack.app}/spaces/${spaceId}`);
    await see(guest.getByText("That space is not among yours"));

    // Delete: refused in the server's words while the page is in the space; once it has moved out, the space is deleted and the person lands on Personal.
    await admin.getByRole("button", { name: "Delete space…" }).click();
    const del = admin.getByRole("alertdialog");
    await see(del.getByText("Delete “Studio two”?"));
    await del.getByRole("button", { name: "Delete space", exact: true }).click();
    await see(del.getByText(/still has pages/));
    expect(await stack.query("SELECT COUNT(*) AS n FROM spaces WHERE id = ?", spaceId)).toEqual([{ n: 1 }]);
    await stack.query("UPDATE artifacts SET owner = ? WHERE owner = ?", accountId, spaceId);
    await del.getByRole("button", { name: "Delete space", exact: true }).click();
    await admin.waitForURL(`${stack.app}/pages`);
    expect(await stack.query("SELECT COUNT(*) AS n FROM spaces WHERE id = ?", spaceId)).toEqual([{ n: 0 }]);
    await admin.locator("[data-space-picker]").click();
    await count(admin.getByRole("menuitem", { name: /Studio/ }), 0);
    await admin.keyboard.press("Escape");
    await admin.goto(`${stack.app}/spaces/${spaceId}`);
    await see(admin.getByText("That space is not among yours"));
  });
});
