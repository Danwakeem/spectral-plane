// T-0212: the space picker on the Pages screen, in Chromium against both Workers under local 'npm run dev' (the sign-in stand-in is as in folders-react.test.mjs).
// Main path, one width: Personal shows with no shared space; a person makes a space from the picker and lands in it (`?space=<id>`, the name in the picker, an empty
// list); a folder made there is in the space and not in Personal; a reload keeps the space; the fourth space shows the server's limit words; back in Personal the
// personal pages are as before and no request of Personal named a space; Personal still loads when the list of spaces fails (T-0214). Every request made inside the space names it (S-4).
// T-0214, second test: a personal page is moved into a space with "Move to a space…", found there, and moved back as Admin from the bulk bar; the dialog offers a space only where
// the person is Contributor or Admin, and a Contributor's space offers no move out. Waits are on locators and events only.
import { createServer } from "node:http";
import { chromium } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { FOUNDER_KEY, startStack } from "./stack.mjs";

let stack, browser, context, page, github, key;
let who = { id: 72120, login: "space-person", accountId: null };
const tokens = new Map();
let codes = 0;
const violations = [];
// Every address the app asked of /_api/ with a `space` in it, as the browser sent it (query or body), in order.
const named = [];
// Every /_api/ request the app made, in order, with the space it names (query or body) or undefined.
const seen = [];
async function standIn() {
  const server = createServer(async (request, response) => {
    const url = new URL(request.url, "http://stand-in");
    let body = "";
    for await (const chunk of request) body += chunk;
    if (request.method === "GET" && url.pathname === "/login/oauth/authorize") {
      const code = `react-code-${++codes}`;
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

// Every policy violation of every page of the context, from the browser's own event and its console.
const watchPolicy = `
  window.__violations = [];
  document.addEventListener("securitypolicyviolation", (e) => window.__violations.push(e.violatedDirective + " " + e.blockedURI));
`;
const watch = (p) => {
  p.on("console", (m) => /content security policy|refused to/i.test(m.text()) && violations.push(m.text()));
  p.on("pageerror", (e) => violations.push(`pageerror ${e.message}`));
};
const noViolations = async (label) => {
  const seen = await page.evaluate(() => window.__violations ?? []);
  expect([...seen, ...violations], label).toEqual([]);
};

beforeAll(async () => {
  github = await standIn();
  stack = await startStack({
    github: `http://127.0.0.1:${github.address().port}`,
  });
  browser = await chromium.launch();
  context = await browser.newContext({ viewport: { width: 1280, height: 1200 }, colorScheme: "light" });
  await context.addInitScript(watchPolicy);
  page = await context.newPage();
  watch(page);
  page.on("request", (r) => {
    if (!r.url().includes("/_api/")) return;
    const url = new URL(r.url());
    const body = r.postData() ?? "";
    seen.push({ path: url.pathname, space: url.searchParams.get("space") ?? (/"space"/.test(body) ? JSON.parse(body).space : undefined) });
    if (url.searchParams.has("space") || /"space"/.test(body)) named.push({ url: url.pathname + url.search, body: /"space"/.test(body) ? JSON.parse(body).space : undefined });
  });
  page.setDefaultTimeout(8_000);
}, 180_000);

afterAll(async () => {
  await browser?.close();
  github?.close();
  await stack?.stop();
});

async function signIn(s = stack, p = page) {
  await p.goto(`${s.app}/`);
  await p.getByRole("link", { name: "Continue with GitHub" }).click();
  await p.waitForURL(`${s.app}/pages`);
}
const bearer = (key) => ({ Authorization: `Bearer ${key}`, "Content-Type": "application/json" });
async function publishAs(key, title) {
  const response = await fetch(`${stack.api}/v1/artifacts`, {
    method: "POST",
    headers: bearer(key),
    body: JSON.stringify({
      title,
      html: `<!doctype html><title>t</title><meta name="description" content="d"><meta property="og:title" content="t"><meta property="og:description" content="d"><p id=hello>hello ${title.length}</p>`,
    }),
  });
  expect(response.status).toBe(201);
  return response.json();
}
const see = (locator) => locator.first().waitFor({ state: "visible" });
const count = (locator, n) => expect.poll(() => locator.count(), { timeout: 8_000 }).toBe(n);
const picker = () => page.locator("[data-space-picker]");
const folderCard = (name) => page.locator("[data-folder-card]").filter({ has: page.getByRole("heading").filter({ hasText: name }) });
const card = (title) => page.locator("[data-page-card]").filter({ has: page.getByRole("heading").filter({ hasText: title }) });
const newSpace = async (name) => {
  await picker().click();
  await page.getByRole("menuitem", { name: "New space…" }).click();
  const dialog = page.getByRole("alertdialog");
  await dialog.getByLabel("Space name").fill(name);
  await dialog.getByRole("button", { name: "Create space" }).click();
};

describe("spaces on the Pages screen", () => {
  it("picks Personal, makes a space, works in it, keeps it on reload, shows the limit, and leaves Personal as it was", async () => {
    await signIn();
    who.accountId = (await stack.query("SELECT id FROM accounts WHERE github_id = ?", who.id))[0].id;
    key = (await (await fetch(`${stack.api}/v1/accounts/${who.accountId}/keys`, { method: "POST", headers: bearer(FOUNDER_KEY), body: "{}" })).json()).key;
    await publishAs(key, "Mine alone");
    await page.goto(`${stack.app}/pages`);
    await see(card("Mine alone"));
    // No shared space: the picker still shows Personal, and the list is as before.
    await expect.poll(() => picker().textContent()).toContain("Personal");
    await picker().click();
    await see(page.getByRole("menuitem", { name: "New space…" }));
    await page.keyboard.press("Escape");
    await count(page.getByRole("menuitem"), 0);
    expect(named, "Personal names no space").toEqual([]);

    // New space from the picker: the dialog, then the space's address, its name in the picker, an empty list.
    await newSpace("Studio <b>one</b>");
    await page.waitForURL(/\/pages\?space=[0-9a-f-]{36}$/);
    await expect.poll(() => picker().textContent()).toContain("Studio <b>one</b>");
    await see(page.getByText("No pages in this space yet"));
    await count(card("Mine alone"), 0);
    await count(page.locator("main b"), 0);
    const spaceAddress = page.url();
    const spaceId = new URL(spaceAddress).searchParams.get("space");
    const mark = seen.length;

    // A folder made there is in the space, not in Personal; a reload keeps the space.
    await page.getByRole("button", { name: "New folder" }).click();
    await page.getByRole("alertdialog").getByLabel("Folder name").fill("Plans");
    await page.getByRole("alertdialog").getByRole("button", { name: "Create folder" }).click();
    await see(folderCard("Plans"));
    await page.reload();
    expect(page.url()).toBe(spaceAddress);
    await see(folderCard("Plans"));
    await expect.poll(() => picker().textContent()).toContain("Studio <b>one</b>");
    // S-4: every request of the list and the folder made inside the space names the space (pictures and the list of spaces are not the space's).
    const inside = seen.slice(mark).filter((r) => /^\/_api\/(folders|pages)(\/|$)/.test(r.path) && !r.path.endsWith("/picture"));
    expect(inside.length, "requests were seen inside the space").toBeGreaterThanOrEqual(4);
    expect(inside.filter((r) => r.space !== spaceId), "a request inside the space left the space out").toEqual([]);
    expect(await stack.query("SELECT COUNT(*) AS n FROM folders WHERE name = 'Plans' AND owner = ?", who.accountId)).toEqual([{ n: 0 }]);
    expect((await stack.query("SELECT COUNT(*) AS n FROM folders WHERE name = 'Plans'"))[0].n).toBe(1);

    // The fourth space shows the server's words in the dialog (two more are made quietly, with the session's own form token).
    const csrf = await page.evaluate(async () => (await (await fetch("/_api/session")).json()).csrf);
    for (const name of ["Two", "Three"]) {
      const made = await page.evaluate(async ([token, n]) => (await fetch("/_api/spaces/make", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ csrf: token, name: n }) })).status, [csrf, name]);
      expect(made).toBe(200);
    }
    await page.goto(`${stack.app}/pages`);
    await see(picker());
    await newSpace("Four");
    await expect.poll(() => page.getByRole("alertdialog").getByRole("alert").textContent()).toContain("you have made 3 spaces your account may make");
    await page.getByRole("alertdialog").getByRole("button", { name: "Cancel" }).click();

    // An address that names a space the person is not in is the not-found state, with the way back.
    await page.goto(`${stack.app}/pages?space=${"0".repeat(8)}-0000-4000-8000-${"0".repeat(12)}`);
    await see(page.getByText("That space is not among yours"));
    await page.getByRole("link", { name: "Back to Personal" }).click();
    await page.waitForURL(`${stack.app}/pages`);

    // Back in Personal: the personal pages as before, the space's folder not among them, and no personal request named a space.
    await see(card("Mine alone"));
    await count(folderCard("Plans"), 0);
    named.length = 0;
    await page.reload();
    await see(card("Mine alone"));
    expect(named, "Personal names no space").toEqual([]);

    // S-3: with the list of spaces failing, Personal still loads (its pages and folders), and the picker shows Personal only.
    await page.route("**/_api/spaces", (route) => route.abort());
    await page.reload();
    await see(card("Mine alone"));
    await expect.poll(() => picker().textContent()).toContain("Personal");
    await picker().click();
    await see(page.getByRole("menuitem", { name: "New space…" }));
    await count(page.getByRole("menuitem", { name: /Studio/ }), 0);
    await page.keyboard.press("Escape");
    await page.unroute("**/_api/spaces");
    await noViolations("spaces");
  });

  it("moves a page into a space with the dialog and back as Admin, and offers a move only where the server would take it", async () => {
    await publishAs(key, "Second page");
    // Two spaces of another account: one where the person is a Contributor, one where they are a Viewer (rows put in by hand: nothing invites to a space yet).
    const other = (await (await fetch(`${stack.api}/v1/accounts`, { method: "POST", headers: bearer(FOUNDER_KEY), body: "{}" })).json()).accountId;
    const now = new Date().toISOString();
    await stack.query("INSERT INTO spaces (id, name, created_by, created_at) VALUES ('c0000000-0000-4000-8000-000000000001', 'Contrib room', ?, ?), ('c0000000-0000-4000-8000-000000000002', 'Viewer room', ?, ?)", other, now, other, now);
    await stack.query(
      "INSERT INTO space_members (space_id, account_id, role, added_at) VALUES ('c0000000-0000-4000-8000-000000000001', ?, 'admin', ?), ('c0000000-0000-4000-8000-000000000001', ?, 'contributor', ?), ('c0000000-0000-4000-8000-000000000002', ?, 'admin', ?), ('c0000000-0000-4000-8000-000000000002', ?, 'viewer', ?)",
      other, now, who.accountId, now, other, now, who.accountId, now,
    );
    await page.goto(`${stack.app}/pages`);
    await see(card("Mine alone"));
    const menuOf = async (title) => {
      await page.getByRole("button", { name: `Actions for ${title}` }).click();
      await see(page.getByRole("menuitem", { name: "Copy link" }));
    };
    const dialog = page.getByRole("alertdialog");

    // Personal -> a space: the dialog names what a move does, lists Contributor and Admin spaces (never the Viewer one, never Personal), and the page is in the space after.
    await menuOf("Mine alone");
    await page.getByRole("menuitem", { name: "Move to a space…" }).click();
    await see(dialog.getByText(/keeps its link and the people it is shared with/));
    expect(await dialog.textContent()).toContain("invite links not yet accepted stop working");
    await see(dialog.getByRole("button", { name: /Studio <b>one<\/b>/ }));
    await see(dialog.getByRole("button", { name: /Contrib room/ }));
    await count(dialog.getByRole("button", { name: /Viewer room/ }), 0);
    await count(dialog.getByRole("button", { name: /Personal/ }), 0);
    await dialog.getByRole("button", { name: /Studio <b>one<\/b>/ }).click();
    await count(dialog, 0);
    await see(page.getByRole("status").filter({ hasText: "Moved “Mine alone” to Studio <b>one</b>." }));
    await count(card("Mine alone"), 0);
    expect(await stack.query("SELECT COUNT(*) AS n FROM artifacts WHERE title = 'Mine alone' AND owner = ?", who.accountId)).toEqual([{ n: 0 }]);
    await page.getByRole("link", { name: "Open Studio <b>one</b>" }).click();
    await page.waitForURL(/\/pages\?space=[0-9a-f-]{36}$/);
    await see(card("Mine alone"));

    // In the space as its Admin: the move offers Personal and the other spaces the person may put pages in, not this space and not the Viewer one. A pin there names the space (S-4).
    const mark = seen.length;
    await card("Mine alone").getByRole("button", { name: "Pin Mine alone" }).click();
    await see(page.getByText("Pinned “Mine alone”."));
    expect(seen.slice(mark).filter((r) => r.path === "/_api/pages/pin").map((r) => r.space)).toEqual([new URL(page.url()).searchParams.get("space")]);
    // S-2: the page view's "Pages" goes back to this space, not to Personal.
    await card("Mine alone").getByRole("link", { name: "Mine alone" }).click();
    await page.waitForURL(/\/pages\/[0-9a-f-]{36}$/);
    await page.locator("[data-toolbar]").getByRole("link", { name: "Pages" }).click();
    await page.waitForURL(/\/pages\?space=[0-9a-f-]{36}$/);
    await see(card("Mine alone"));
    // Back as Admin from the bulk bar.
    await card("Mine alone").getByLabel("Select the page Mine alone").check();
    await page.getByRole("region", { name: "Selected items" }).getByRole("button", { name: "Move to a space…" }).click();
    await see(dialog.getByRole("button", { name: /Personal/ }));
    await see(dialog.getByRole("button", { name: /Contrib room/ }));
    await count(dialog.getByRole("button", { name: /Studio <b>one<\/b>/ }), 0);
    await count(dialog.getByRole("button", { name: /Viewer room/ }), 0);
    await dialog.getByRole("button", { name: /Personal/ }).click();
    await count(dialog, 0);
    await see(page.getByRole("status").filter({ hasText: "Moved “Mine alone” to Personal." }));
    await count(card("Mine alone"), 0);
    await page.getByRole("link", { name: "Open Personal" }).click();
    await page.waitForURL(`${stack.app}/pages`);
    await see(card("Mine alone"));
    expect(await stack.query("SELECT COUNT(*) AS n FROM artifacts WHERE title = 'Mine alone' AND owner = ?", who.accountId)).toEqual([{ n: 1 }]);

    // A Contributor's space takes a page in, but offers no move out (the server would refuse it): no menu item, and the bulk bar has none either.
    await menuOf("Second page");
    await page.getByRole("menuitem", { name: "Move to a space…" }).click();
    await dialog.getByRole("button", { name: /Contrib room/ }).click();
    await count(dialog, 0);
    await page.getByRole("link", { name: "Open Contrib room" }).click();
    await page.waitForURL(/\/pages\?space=c0000000/);
    await see(card("Second page"));
    await menuOf("Second page");
    await count(page.getByRole("menuitem", { name: "Move to a space…" }), 0);
    await page.keyboard.press("Escape");
    await card("Second page").getByLabel("Select the page Second page").check();
    await see(page.getByRole("region", { name: "Selected items" }));
    await count(page.getByRole("region", { name: "Selected items" }).getByRole("button", { name: "Move to a space…" }), 0);
    await noViolations("move");
  });
});
