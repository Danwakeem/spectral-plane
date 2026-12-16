// T-0135: bulk actions on the Pages screen, in Chromium against both Workers under local npm run dev (the sign-in stand-in is as in folders-react.test.mjs). A person ticks pages and, with the bar, makes them public (after a
// confirmation naming them) or private, archives them (after a confirmation), restores them, pins and unpins them; ticked folders are left out; a refused page stays ticked with words; no screen breaks the policy.
import { mkdir } from "node:fs/promises";
import { createServer } from "node:http";
import { chromium } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { FOUNDER_KEY, startStack } from "./stack.mjs";

const SHOTS = process.env.T0135_SHOTS;
let stack, browser, context, page, github, otherSite, otherUrl;
let who = { id: 73001, login: "pin-person", accountId: null };
const tokens = new Map();
let codes = 0;
const violations = [];
const bodies = [];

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
  otherSite = createServer((request, response) => {
    response.writeHead(200, { "Content-Type": "text/html" }).end("<!doctype html><p>another site</p>");
  });
  await new Promise((resolve) => otherSite.listen(0, "127.0.0.1", resolve));
  otherUrl = `http://127.0.0.1:${otherSite.address().port}/`;
  browser = await chromium.launch();
  context = await browser.newContext({ viewport: { width: 1280, height: 1200 }, colorScheme: "light" });
  await context.addInitScript(watchPolicy);
  context.on("response", async (r) => {
    if (r.url().startsWith(stack.app)) bodies.push(await r.text().catch(() => ""));
  });
  page = await context.newPage();
  watch(page);
  page.setDefaultTimeout(8_000);
}, 180_000);

afterAll(async () => {
  await browser?.close();
  github?.close();
  otherSite?.close();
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
const card = (title) => page.locator("[data-page-card]").filter({ has: page.getByRole("heading").filter({ hasText: title }) });
const see = (locator) => locator.first().waitFor({ state: "visible" });
const count = (locator, n) => expect.poll(() => locator.count(), { timeout: 8_000 }).toBe(n);
const text = (locator, wanted) => expect.poll(() => locator.first().textContent(), { timeout: 8_000 }).toContain(wanted);
const status = async (viewUrl) => (await fetch(viewUrl)).status;
const shot = async (name) => {
  if (!SHOTS) return;
  await mkdir(SHOTS, { recursive: true });
  await page.screenshot({ path: `${SHOTS}/${name}.png`, animations: "disabled" });
};
const goTop = async () => {
  await page.goto(`${stack.app}/pages`);
  await see(page.getByRole("heading", { name: "Pages", exact: true }));
};
const bar = () => page.getByRole("region", { name: "Selected items" });
const tick = async (...titles) => {
  for (const t of titles) await card(t).getByLabel(`Select the page ${t}`).check();
};
const visibility = (title) => card(title).locator("[data-visibility]").getAttribute("data-visibility");
const states = async (titles) => Object.fromEntries(await Promise.all(titles.map(async (t) => [t, await visibility(t)])));
const more = async (name) => {
  await bar().getByRole("button", { name: /^More actions/ }).click();
  await page.getByRole("menuitem", { name }).click();
};

let key;
const pages = {};
describe("bulk actions", () => {
  it("makes ticked pages private at once, and public after a confirmation that names them", async () => {
    await signIn();
    const accountId = (await stack.query("SELECT id FROM accounts WHERE github_id = ?", who.id))[0].id;
    await stack.query("UPDATE accounts SET new_pages = 'public' WHERE id = ?", accountId);
    key = (await (await fetch(`${stack.api}/v1/accounts/${accountId}/keys`, { method: "POST", headers: bearer(FOUNDER_KEY), body: "{}" })).json()).key;
    for (const title of ["Alpha", "Beta", "Gamma", "Delta", "Epsilon"]) pages[title] = await publishAs(key, title);
    await goTop();
    await see(card("Epsilon"));
    await tick("Alpha", "Beta", "Gamma");
    await text(bar(), "3 selected");
    // Nothing to make public: all three already are. Private needs no dialog.
    expect(await bar().getByRole("button", { name: "Make public…" }).isDisabled()).toBe(true);
    await shot("bulk-bar");
    await bar().getByRole("button", { name: "Make private" }).click();
    await count(bar(), 0);
    await expect.poll(() => states(["Alpha", "Beta", "Gamma", "Delta"])).toEqual({ Alpha: "restricted", Beta: "restricted", Gamma: "restricted", Delta: "public" });
    expect(await status(pages.Alpha.viewUrl)).toBe(404);
    expect(await status(pages.Delta.viewUrl)).toBe(200);
    // Public: the dialog says how many and lists them; Cancel changes nothing.
    await tick("Alpha", "Beta", "Gamma");
    await bar().getByRole("button", { name: "Make public…" }).click();
    const dialog = page.getByRole("alertdialog");
    await text(dialog, "Make 3 pages public?");
    for (const t of ["Alpha", "Beta", "Gamma"]) await text(dialog.getByRole("list"), `“${t}”`);
    await shot("bulk-public-dialog");
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await count(page.getByRole("alertdialog"), 0);
    expect(await visibility("Alpha")).toBe("restricted");
    await bar().getByRole("button", { name: "Make public…" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Make public" }).click();
    await count(bar(), 0);
    await expect.poll(() => states(["Alpha", "Beta", "Gamma"])).toEqual({ Alpha: "public", Beta: "public", Gamma: "public" });
    expect(await status(pages.Beta.viewUrl)).toBe(200);
    await page.getByRole("status").filter({ hasText: "3 pages made public." }).waitFor();
  });

  it("leaves ticked folders out, and offers nothing for folders alone", async () => {
    await page.getByRole("button", { name: "New folder" }).click();
    const dialog = page.getByRole("alertdialog");
    await dialog.getByLabel("Folder name").fill("Work");
    await dialog.getByRole("button", { name: "Create folder" }).click();
    await count(page.getByRole("alertdialog"), 0);
    const folder = page.locator("[data-folder-card]").filter({ has: page.getByRole("heading").filter({ hasText: "Work" }) });
    await folder.getByLabel(/^Select the folder/).check();
    await text(bar(), "1 selected");
    for (const name of ["Make public…", "Make private", "Archive…"]) expect(await bar().getByRole("button", { name }).isDisabled()).toBe(true);
    await tick("Delta");
    await text(bar(), "2 selected");
    await bar().getByRole("button", { name: "Make private" }).click();
    await count(bar(), 0);
    await expect.poll(() => visibility("Delta")).toBe("restricted");
    expect(await status(pages.Delta.viewUrl)).toBe(404);
    await see(folder);
  });

  it("pins and unpins ticked pages, offering only what would change", async () => {
    await tick("Alpha", "Beta");
    await bar().getByRole("button", { name: /^More actions/ }).click();
    expect(await page.getByRole("menuitem", { name: "Unpin" }).getAttribute("aria-disabled")).toBe("true");
    await page.getByRole("menuitem", { name: "Pin", exact: true }).click();
    await count(bar(), 0);
    for (const t of ["Alpha", "Beta"]) await see(card(t).getByRole("button", { name: `Unpin ${t}` }));
    await tick("Alpha", "Beta");
    await bar().getByRole("button", { name: /^More actions/ }).click();
    expect(await page.getByRole("menuitem", { name: "Pin", exact: true }).getAttribute("aria-disabled")).toBe("true");
    await page.getByRole("menuitem", { name: "Unpin" }).click();
    await count(bar(), 0);
    for (const t of ["Alpha", "Beta"]) await see(card(t).getByRole("button", { name: `Pin ${t}` }));
  });

  it("archives ticked pages after a confirmation, and restores them from the Archived tab", async () => {
    await tick("Alpha", "Beta");
    await bar().getByRole("button", { name: "Archive…" }).click();
    const dialog = page.getByRole("alertdialog");
    await text(dialog, "Archive 2 pages?");
    await text(dialog.getByRole("list"), "“Beta”");
    await dialog.getByRole("button", { name: "Archive" }).click();
    await count(bar(), 0);
    await count(card("Alpha"), 0);
    await count(card("Beta"), 0);
    expect(await status(pages.Alpha.viewUrl)).toBe(404);
    await page.getByRole("tab", { name: /^Archived/ }).click();
    await see(card("Alpha"));
    await see(card("Beta"));
    await tick("Alpha", "Beta");
    // The archived view offers Restore, Move and the pin, not the three published-only actions.
    await text(bar(), "2 selected");
    for (const name of ["Make public…", "Make private", "Archive…"]) await count(bar().getByRole("button", { name }), 0);
    await shot("bulk-archived-bar");
    await bar().getByRole("button", { name: "Restore" }).click();
    await count(bar(), 0);
    await count(card("Alpha"), 0);
    await page.getByRole("tab", { name: /^Published/ }).click();
    await see(card("Alpha"));
    await see(card("Beta"));
    expect(await status(pages.Alpha.viewUrl)).toBe(200);
  });

  it("when one page is refused, the others stay done and the refused one stays ticked, with words", async () => {
    // Epsilon's change is refused by the server (as if it were no longer the person's); the rest go through.
    await page.route("**/_api/pages/visibility", async (route) => {
      const body = JSON.parse(route.request().postData() ?? "{}");
      if (body.artifactId === pages.Epsilon.artifactId) return route.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ error: { code: "not_found", message: "no" } }) });
      return route.continue();
    });
    await tick("Alpha", "Beta", "Epsilon");
    await bar().getByRole("button", { name: "Make private" }).click();
    await page.getByRole("alert").filter({ hasText: "2 of 3 pages made private. 1 page was not changed because it is not among your pages." }).waitFor();
    await expect.poll(() => states(["Alpha", "Beta", "Epsilon"])).toEqual({ Alpha: "restricted", Beta: "restricted", Epsilon: "public" });
    await text(bar(), "1 selected");
    expect(await card("Epsilon").getByLabel("Select the page Epsilon").isChecked()).toBe(true);
    expect(await card("Alpha").getByLabel("Select the page Alpha").isChecked()).toBe(false);
    await shot("bulk-partial");
    await page.unroute("**/_api/pages/visibility");
    await noViolations("bulk actions");
  });
});
