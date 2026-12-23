// T-0152 (R-0022 §7 Build 2): Browse and the board template, in Chromium against both Workers under local 'npm run dev' (the sign-in stand-in is as in
// visitors-react.test.mjs). The main path, at one width and one scheme: a person opens Browse from the bar, picks the board, sees Private disabled with its
// line and the visitors box unticked, makes a public copy, and lands on it in Pages. A visitor with its link sees the five lanes and the example cards under
// the viewer's policy, and a keyless change is refused. Then the owner's key changes a card (set_state) and the open board shows it after the refresh icon.
// The rules (limits, refusals, ownership) are in workers/api/test/app-templates.test.ts. Waits are on locators and events only.
import { createServer } from "node:http";
import { chromium } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { FOUNDER_KEY, startStack } from "./stack.mjs";

let stack, browser, page, visitor, github;
const who = { id: 74152, login: "browse-person" };
const tokens = new Map();
let codes = 0;
const violations = [];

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

beforeAll(async () => {
  github = await standIn();
  stack = await startStack({ github: `http://127.0.0.1:${github.address().port}` });
  browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, colorScheme: "light" });
  page = await context.newPage();
  page.on("pageerror", (e) => violations.push(`pageerror ${e.message}`));
  // The whole run, including the private copy's page view in the app: that view's shell does not parse the page's html (T-0174), so the
  // page's own <style> is never offered to the shell's policy, and nothing is logged (T-0163 found the message in CI's Chromium).
  page.on("console", (m) => /content security policy|refused to/i.test(m.text()) && violations.push(m.text()));
  page.setDefaultTimeout(10_000);
  // A visitor: another browser context, with no cookie of the app, watching for any policy violation of the copy's page.
  const visiting = await browser.newContext({ viewport: { width: 1280, height: 900 }, colorScheme: "light" });
  await visiting.addInitScript(() => {
    window.__violations = [];
    document.addEventListener("securitypolicyviolation", (e) => window.__violations.push(`${e.violatedDirective} ${e.blockedURI}`));
  });
  visitor = await visiting.newPage();
  visitor.on("pageerror", (e) => violations.push(`visitor pageerror ${e.message}`));
  visitor.setDefaultTimeout(10_000);
}, 180_000);

afterAll(async () => {
  await browser?.close();
  github?.close();
  await stack?.stop();
});

const see = (locator) => locator.first().waitFor({ state: "visible" });
const bearer = (key) => ({ Authorization: `Bearer ${key}`, "Content-Type": "application/json" });

describe("browse, and the board as a template", () => {
  it("opens Browse from the bar, makes a public copy of the board, and lands on it", async () => {
    await page.goto(`${stack.app}/`);
    await page.getByRole("link", { name: "Continue with GitHub" }).click();
    await page.waitForURL(`${stack.app}/pages`);
    await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Browse" }).click();
    await page.waitForURL(`${stack.app}/browse`);
    await see(page.getByRole("heading", { name: "Browse" }));
    await page.getByRole("button", { name: /^Board: make a copy/ }).click();
    const dialog = page.getByRole("dialog");
    await see(dialog.getByRole("heading", { name: "Board" }));
    expect(await dialog.getByRole("radio", { name: "Public" }).isChecked()).toBe(true);
    expect(await dialog.getByRole("radio", { name: "Private" }).isDisabled()).toBe(false);
    await see(dialog.getByText("Only you, signed in to this app."));
    const box = dialog.getByRole("checkbox", { name: "Anyone with the link can change its data" });
    expect(await box.isChecked()).toBe(false);
    await dialog.getByRole("button", { name: "Make my copy" }).click();
    // A public copy lands on its public link, on the viewer's origin, where the board loads its cards.
    await page.waitForURL(new RegExp(`^${stack.view.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}/a/[A-Za-z0-9_-]+$`));
    const [{ link_id: link, v }] = await stack.query("SELECT a.visitor_edits AS v, l.link_id FROM artifacts a JOIN links l ON l.artifact_id = a.id");
    expect(v).toBeNull();
    expect(page.url()).toBe(`${stack.view}/a/${link}`);
    await see(page.getByRole("heading", { name: "Backlog", level: 2 }));
    expect(violations).toEqual([]);
    // Back in the app, the new page's card on Pages opens it in the app's page view (T-0188), whose Copy link is that same public address.
    await page.goto(`${stack.app}/pages`);
    const card = page.locator("[data-page-card]").filter({ has: page.getByRole("heading", { name: "Board" }) });
    await see(card);
    expect(await card.getByRole("link", { name: "Board" }).getAttribute("href")).toMatch(/^\/pages\/[0-9a-f-]+$/);
  });

  it("shows a visitor the five lanes and the example cards under the viewer's policy, and refuses a keyless change", async () => {
    const [{ id, link_id: link }] = await stack.query("SELECT a.id, l.link_id FROM artifacts a JOIN links l ON l.artifact_id = a.id");
    await visitor.goto(`${stack.view}/a/${link}`);
    for (const lane of ["Backlog", "Figuring out", "Waiting on you", "Working on", "Done"]) await see(visitor.getByRole("heading", { name: lane, level: 2 }));
    await see(visitor.getByRole("button", { name: "Plan the week" }));
    expect(await visitor.locator("article").count()).toBe(6);
    // A card opens its details.
    await visitor.getByRole("button", { name: "Choose a name for the project" }).click();
    await see(visitor.getByRole("dialog", { name: "Choose a name for the project" }).getByText("Keep the working title"));
    await visitor.getByRole("dialog", { name: "Choose a name for the project" }).getByRole("button", { name: "Close" }).click();
    // With the box unticked, a change with only the link is refused.
    const refused = await visitor.evaluate(async (address) => (await fetch(address, { method: "POST", body: JSON.stringify({ key: "c1", value: { r: 9, c: [] }, baseSeq: 1 }) })).status, `${stack.view}/s/${link}`);
    expect(refused).toBe(403);
    expect(await visitor.evaluate(() => window.__violations)).toEqual([]);
    expect(id).toBeTruthy();
  });

  it("shows a change the owner's agent makes with set_state after the refresh icon, without a new version", async () => {
    const [{ id, link_id: link, owner }] = await stack.query("SELECT a.id, a.owner, l.link_id FROM artifacts a JOIN links l ON l.artifact_id = a.id");
    const key = (await (await fetch(`${stack.api}/v1/accounts/${owner}/keys`, { method: "POST", headers: bearer(FOUNDER_KEY), body: "{}" })).json()).key;
    const read = await (await fetch(`${stack.api}/v1/artifacts/${id}/state/read`, { method: "POST", headers: bearer(key), body: "{}" })).json();
    const [chunk, index] = ["c1", "board"].map((k) => read.slots.find((s) => s.key === k));
    const cards = chunk.value.c.map((c) => (c.i === "plan-the-week" ? { ...c, h: "Plan the month", l: "working" } : c));
    const write = (slot, value) => fetch(`${stack.api}/v1/artifacts/${id}/state`, { method: "POST", headers: bearer(key), body: JSON.stringify({ key: slot.key, value, baseSeq: slot.seq }) });
    expect((await write(chunk, { r: 2, c: cards })).status).toBe(200);
    expect((await write(index, { ...index.value, rev: 2, k: [["c1", 2]], at: "2099-01-01T00:00:00Z" })).status).toBe(200);
    await visitor.getByRole("button", { name: "Refresh" }).click();
    await see(visitor.getByRole("button", { name: "Plan the month" }));
    expect(await visitor.getByRole("button", { name: "Plan the week" }).count()).toBe(0);
    expect(await visitor.locator("#working article").count()).toBe(2);
    // The time shown is the server's stamp of the slot (now), not the wrong time the agent wrote into the index (T-0189).
    expect(await visitor.locator(".upd").textContent()).toMatch(/^Updated \d{1,2}:\d{2}/);
    expect((await stack.query("SELECT current_version AS v FROM artifacts WHERE id = ?", id))[0].v).toBe(1);
    expect(violations).toEqual([]);
    expect(await visitor.evaluate(() => window.__violations)).toEqual([]);
  });

  it("lists the nine page templates, and copies the RSVP, which takes a visitor's answer", async () => {
    await page.goto(`${stack.app}/browse`);
    const names = ["Board", "Event and RSVP", "Trip plan", "Calendar", "Quiz", "Explainer", "Plan", "Summary", "Comparison", "List"];
    for (const name of names) await see(page.getByRole("button", { name: `${name}: make a copy`, exact: true }));
    const cards = page.getByRole("button", { name: /: make a copy$/ });
    const under = (category) => page.getByRole("region", { name: category }).getByRole("button", { name: /: make a copy$/ }).evaluateAll((all) => all.map((b) => b.getAttribute("aria-label").split(":")[0]));
    expect(await page.getByRole("heading", { level: 2 }).allTextContents()).toEqual(["Events", "Planning", "Explain and share", "Fun"]);
    expect(await under("Events")).toEqual(["Event and RSVP", "Calendar"]);
    expect(await under("Planning")).toEqual(["Board", "Trip plan", "Plan", "List"]);
    expect(await under("Explain and share")).toEqual(["Explainer", "Summary", "Comparison"]);
    expect(await under("Fun")).toEqual(["Quiz"]);
    // A category shows only its own; the search narrows the list as it is typed, and says so when nothing matches.
    const filter = (name) => page.getByRole("group", { name: "Category" }).getByRole("button", { name, exact: true });
    await filter("Fun").click();
    expect(await filter("Fun").getAttribute("aria-pressed")).toBe("true");
    expect(await cards.count()).toBe(1);
    await filter("All").click();
    const search = page.getByRole("searchbox", { name: "Search templates" });
    await search.fill("zzz");
    await see(page.getByText("No templates match your search."));
    expect(await cards.count()).toBe(0);
    await page.getByRole("button", { name: "Clear search" }).click();
    expect(await cards.count()).toBe(10);
    await search.fill("TRIP");
    expect(await cards.count()).toBe(1);
    await see(page.getByRole("button", { name: "Trip plan: make a copy" }));
    await search.fill("rsvp");
    await page.getByRole("button", { name: "Event and RSVP: make a copy" }).click();
    const dialog = page.getByRole("dialog");
    await see(dialog.getByText("To collect answers, the page has to be public"));
    await dialog.getByRole("checkbox", { name: "Anyone with the link can change its data" }).click();
    await dialog.getByRole("button", { name: "Make my copy" }).click();
    await page.waitForURL(new RegExp(`^${stack.view.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}/a/[A-Za-z0-9_-]+$`));
    await see(page.getByRole("heading", { name: "Mara's 30th birthday" }));
    await visitor.goto(page.url());
    await visitor.getByLabel("Your name").fill("Alex");
    await visitor.getByLabel("Going").check();
    await visitor.getByRole("button", { name: "Send answer" }).click();
    await see(visitor.getByText("Saved. Thank you!"));
    await see(visitor.locator("#rsvp-people").getByText("Alex · Going"));
    expect(violations).toEqual([]);
    expect(await visitor.evaluate(() => window.__violations)).toEqual([]);
    // A private copy opens in the app with the event, and its owner, who may save, has the form there (T-0250).
    await page.goto(`${stack.app}/browse`);
    await page.getByRole("button", { name: "Event and RSVP: make a copy" }).click();
    await page.getByRole("dialog").getByRole("radio", { name: "Private" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Make my copy" }).click();
    await page.waitForURL(/\/pages\/[0-9a-f-]{36}$/);
    const frame = page.frameLocator('iframe[title="Your page"]');
    await see(frame.getByRole("heading", { name: "Mara's 30th birthday" }));
    await see(frame.locator("#rsvp-form"));
    expect(await frame.getByText("Answers are not being collected here.").count()).toBe(0);
    expect(violations).toEqual([]);
  });

  it("makes a private copy, which lands in the app with its five lanes and a prompt that names the page and holds no link", async () => {
    await page.goto(`${stack.app}/browse`);
    await page.getByRole("button", { name: /^Board: make a copy/ }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("radio", { name: "Private" }).click();
    await dialog.getByRole("button", { name: "Make my copy" }).click();
    await page.waitForURL(new RegExp(`^${stack.app.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}/pages/[0-9a-f-]{36}$`));
    const id = page.url().split("/").pop();
    const frame = page.frameLocator('iframe[title="Your page"]');
    for (const lane of ["Backlog", "Figuring out", "Waiting on you", "Working on", "Done"]) await see(frame.getByRole("heading", { name: lane, level: 2 }));
    await see(frame.getByRole("button", { name: "Plan the week" }));
    await frame.getByRole("button", { name: "How it works" }).click();
    const prompt = await frame.locator("#board-prompt").textContent();
    expect(prompt).toContain(`with the page id ${id}`);
    expect(prompt).toContain('titled "Board"');
    // T-0197: renamed, the prompt names the new title, and a title with markup shows as text. The app tells the frame the title, so a reload shows it.
    const odd = `Plan <b>"one"</b> $& PAGE_ID`;
    await stack.query("UPDATE artifacts SET title = ? WHERE id = ?", odd, id);
    await stack.query("UPDATE versions SET title = ? WHERE artifact_id = ?", odd, id);
    await page.reload();
    await frame.getByRole("button", { name: "How it works" }).click();
    await frame.locator("#board-prompt").filter({ hasText: `titled "${odd}", with the page id ${id}` }).waitFor();
    expect(await frame.locator("#board-prompt b").count()).toBe(0);
    expect(prompt).not.toMatch(/https?:|Anyone who has the link|paste this page|private page|Only I can see/);
    expect((await stack.query("SELECT visibility FROM artifacts WHERE id = ?", id))[0].visibility).toBe("restricted");
    // The page view of a page with its own <style> logged a policy error here before the shell stopped parsing the page.
    expect(violations).toEqual([]);
  });
});
