// T-0110: the picture on a card of /pages, in Chromium against both Workers under local 'npm run dev'. The API's `browser` binding is a
// stand-in (test/fixtures/screenshots-api-entry.mjs): the first call answers a real JPEG, every later one 429, as Browser Run does past its
// daily allowance. A person signs in, publishes through the API, and sees: the screenshot on the card of the first page, the placeholder on
// the card of a page whose screenshot was refused, the page's own picture when it named one; and no Content-Security-Policy violation.
// Waits are on values and locators only.
import { createServer } from "node:http";
import { chromium } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { FOUNDER_KEY, startStack } from "./stack.mjs";

let stack, browser, context, page, github;
const who = { id: 72001, login: "picture-person" };
const tokens = new Map();
let codes = 0;
const violations = [];

async function standIn() {
  const server = createServer(async (request, response) => {
    const url = new URL(request.url, "http://stand-in");
    let body = "";
    for await (const chunk of request) body += chunk;
    if (request.method === "GET" && url.pathname === "/login/oauth/authorize") {
      const code = `pic-code-${++codes}`;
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

const watchPolicy = `
  window.__violations = [];
  document.addEventListener("securitypolicyviolation", (e) => window.__violations.push(e.violatedDirective + " " + e.blockedURI));
`;
const noViolations = async (label) => {
  const seen = await page.evaluate(() => window.__violations ?? []);
  expect([...seen, ...violations], label).toEqual([]);
};

beforeAll(async () => {
  github = await standIn();
  stack = await startStack({
    github: `http://127.0.0.1:${github.address().port}`,
    entries: { api: "../test/fixtures/screenshots-api-entry.mjs" },
  });
  browser = await chromium.launch();
  context = await browser.newContext({ viewport: { width: 1280, height: 800 }, colorScheme: "light" });
  await context.addInitScript(watchPolicy);
  page = await context.newPage();
  page.on("console", (m) => /content security policy|refused to/i.test(m.text()) && violations.push(m.text()));
  page.on("pageerror", (e) => violations.push(`pageerror ${e.message}`));
  page.setDefaultTimeout(8_000);
}, 180_000);

afterAll(async () => {
  await browser?.close();
  github?.close();
  await stack?.stop();
});

const bearer = (key) => ({ Authorization: `Bearer ${key}`, "Content-Type": "application/json" });
const META = '<title>t</title><meta name="description" content="d"><meta property="og:title" content="t"><meta property="og:description" content="d">';
async function api(key, path, body) {
  const response = await fetch(`${stack.api}${path}`, { method: "POST", headers: bearer(key), body: JSON.stringify(body) });
  expect(response.status).toBe(201);
  return response.json();
}
const publishAs = (key, title, head = "") => api(key, "/v1/artifacts", { title, html: `<!doctype html><html><head>${META}${head}</head><body><p>${title}</p></body></html>` });
const card = (title) => page.locator('[data-slot="card"]').filter({ has: page.getByRole("heading").filter({ hasText: title }) });
const see = (locator) => locator.first().waitFor({ state: "visible" });
const column = (sql, ...binds) => stack.query(sql, ...binds).then((rows) => rows.map((r) => Object.values(r)[0]));
/** The card's picture: what the browser decoded, not what the markup says. */
const decoded = (title) =>
  card(title).locator("img").evaluate((img) => ({ complete: img.complete, width: img.naturalWidth, height: img.naturalHeight, alt: img.getAttribute("alt"), fit: getComputedStyle(img).objectFit, position: getComputedStyle(img).objectPosition }));

let key, first, second, third;
// The product keeps 10 seconds between two calls; a test that publishes in a hurry moves the earlier calls back, as time passing would.
const letTenSecondsPass = () => stack.query("UPDATE screenshot_calls SET created_at = strftime('%Y-%m-%dT%H:%M:%fZ', created_at, '-20 seconds')");

describe("the picture on a card", () => {
  it("shows the screenshot of a page the moment it exists, cropped to the card, with nothing the page could break", async () => {
    await page.goto(`${stack.app}/`);
    await page.getByRole("link", { name: "Continue with GitHub" }).click();
    await page.waitForURL(`${stack.app}/pages`);
    const [{ id: accountId }] = await stack.query("SELECT id FROM accounts WHERE github_id = ?", who.id);
    await stack.query("UPDATE accounts SET new_pages = 'public' WHERE id = ?", accountId); // T-0124: this test is about public pages
    key = (await (await fetch(`${stack.api}/v1/accounts/${accountId}/keys`, { method: "POST", headers: bearer(FOUNDER_KEY), body: "{}" })).json()).key;
    first = await publishAs(key, "Harbour at dawn");
    // The screenshot is taken after the answer: wait for the value that says it is there.
    await expect.poll(() => column("SELECT screenshot_key FROM versions WHERE artifact_id = ?", first.artifactId), { timeout: 20_000 }).toEqual([`screenshots/${first.artifactId}/1.jpg`]);
    await page.goto(`${stack.app}/pages`);
    await see(card("Harbour"));
    await expect.poll(() => decoded("Harbour").then((d) => d.width), { timeout: 8_000 }).toBe(1200);
    const shown = await decoded("Harbour");
    expect(shown).toMatchObject({ complete: true, width: 1200, height: 630, alt: "", fit: "cover", position: "50% 0%" });
    // The card's picture area is the shape of the render, so the crop takes nothing.
    const box = await card("Harbour").locator("img").boundingBox();
    expect(Math.abs(box.width / box.height - 1200 / 630)).toBeLessThan(0.02);
    await noViolations("screenshot on the card");
  });

  it("leaves the placeholder on the card of a page whose screenshot was refused, and every other card unchanged", async () => {
    // The stand-in answers 429 to the second call: the page is published, its card shows the placeholder, and no call is made after.
    await letTenSecondsPass();
    second = await publishAs(key, "Mountain hut");
    await expect.poll(() => column("SELECT outcome FROM screenshot_calls ORDER BY id"), { timeout: 20_000 }).toEqual(["stored", "refused"]);
    await letTenSecondsPass();
    third = await publishAs(key, "Lake in winter");
    await expect.poll(() => column("SELECT COUNT(*) FROM screenshot_stops"), { timeout: 20_000 }).toEqual([1]);
    expect(await column("SELECT outcome FROM screenshot_calls ORDER BY id")).toEqual(["stored", "refused"]);
    await page.reload();
    await see(card("Mountain"));
    await see(card("Mountain").getByText("Preview not ready yet"));
    await see(card("Lake").getByText("Preview not ready yet"));
    // The image is gone from the card (the route answered "unknown"), the first card still has its picture.
    await expect.poll(() => card("Mountain").locator("img").count(), { timeout: 8_000 }).toBe(0);
    expect((await decoded("Harbour")).width).toBe(1200);
    await noViolations("placeholder");
  });

  it("shows the page's own picture when its og:image names one of its own, and an archived page keeps its picture for its owner", async () => {
    // A tiny PNG as the page's own picture.
    const png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg==";
    const own = await publishAs(key, "Own picture");
    const image = await api(key, `/v1/artifacts/${own.artifactId}/images`, { imageBase64: png });
    const id = new URL(image.imageUrl).pathname.slice(3);
    const origin = new URL(own.viewUrl).origin;
    await api(key, `/v1/artifacts/${own.artifactId}/versions`, {
      baseVersion: 1,
      html: `<!doctype html><html><head>${META}<meta property="og:image" content="${origin}/i/${id}"></head><body><p>Own picture</p></body></html>`,
    });
    // The call for it was refused (the day is stopped), so the page's own picture is what shows. It has no wait: the fallback is read when asked.
    // The record of the page's own picture is made by the job that asks for the screenshot; with the day stopped it still runs.
    await expect.poll(() => column("SELECT own_image FROM versions WHERE artifact_id = ? AND version = 2", own.artifactId), { timeout: 20_000 }).not.toEqual([null]);
    await page.reload();
    await see(card("Own picture"));
    await expect.poll(() => decoded("Own picture").then((d) => d.width), { timeout: 8_000 }).toBe(1);
    // Archive the first page: its card keeps its screenshot, in the owner's own view.
    const down = await fetch(`${stack.api}/v1/artifacts/${first.artifactId}/take-down`, { method: "POST", headers: bearer(key), body: "{}" });
    expect(down.status).toBe(201);
    await page.reload();
    await page.getByRole("tab", { name: /Archived/ }).click();
    await see(card("Harbour"));
    await expect.poll(() => decoded("Harbour").then((d) => d.width), { timeout: 8_000 }).toBe(1200);
    await noViolations("own picture and archived");
  });
});
