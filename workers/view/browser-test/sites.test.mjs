// A page on a connected domain in Chromium (T-0236, R-0027 §7): opened at its short name from the domain's home list,
// with the SDK's stylesheet, a picture and its own state working under the policy that names the domain.
// Both Workers in local workerd. The browser loads https://pages.example.com: each request is intercepted and answered
// by the real viewer at that address, so no name is resolved, no certificate is needed and nothing leaves the machine.
import { createHash } from "node:crypto";
import { chromium } from "playwright";
import { afterAll, beforeAll, expect, it } from "vitest";
import { META, startWorkers } from "../test/workers.mjs";

const SITE = "https://pages.example.com";
const AT = "2026-12-01T00:00:00.000Z";
const IMAGE = "1".repeat(26);
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
// The state script is the documented one: the address is /s/ and the last part of the page's own path.
const PAGE = `<!doctype html><html><head>${META}<link rel="stylesheet" href="/_sdk/@speck/look@0.2.0/look.css"></head><body>
<img id="picture" src="/i/${IMAGE}" alt="" width="1" height="1"><p id="shown">loading</p><button id="pick">pick</button><script>
const address = new URL("/s/" + location.pathname.split("/").pop(), location.href);
let seq = 0;
async function show() {
  const state = await (await fetch(address)).json();
  seq = state.slots.pick.seq;
  shown.textContent = state.slots.pick.value + " by " + state.slots.pick.by;
  document.title = "shown " + seq;
}
pick.addEventListener("click", async () => {
  await fetch(address, { method: "POST", body: JSON.stringify({ key: "pick", value: "mine", baseSeq: seq }) });
  await show();
});
show();
</script></body></html>`;

let workers;
let browser;

beforeAll(async () => {
  workers = await startWorkers({ production: true });
  const sql = (query, ...binds) => workers.db.prepare(query).bind(...binds).run();
  const linkId = await workers.publish(PAGE);
  const { artifact_id: id } = await workers.db.prepare("SELECT artifact_id FROM links WHERE link_hash = ?").bind(createHash("sha256").update(linkId).digest("hex")).first();
  await sql("INSERT INTO accounts (id, created_at) VALUES ('owner', ?)", AT);
  await sql("UPDATE artifacts SET owner = 'owner', visitor_edits = 'on' WHERE id = ?", id);
  await sql("INSERT INTO page_names (artifact_id, owner, name, set_at) VALUES (?, 'owner', 'roadmap', ?)", id, AT);
  await sql("INSERT INTO domains (id, owner, hostname, token, state, held, created_by, created_at) VALUES ('d', 'owner', 'pages.example.com', 'tok', 'live', 1, 'x', ?)", AT);
  await sql("INSERT INTO state_changes (artifact_id, seq, key, value, created_at, created_by) VALUES (?, 1, 'pick', '\"free\"', ?, 'e2e')", id, AT);
  await sql("INSERT INTO state_slots (artifact_id, key, value, seq, updated_at, updated_by) VALUES (?, 'pick', '\"free\"', 1, ?, 'e2e')", id, AT);
  await workers.bucket.put("images/browser", PNG);
  await sql("INSERT INTO images (id_hash, artifact_id, r2_key, content_type, sha256, bytes, created_at, created_by) VALUES (?, ?, 'images/browser', 'image/png', 's', ?, ?, 'e2e')", createHash("sha256").update(IMAGE).digest("hex"), id, PNG.length, AT);
  // The page's screenshot, for its card on the home.
  await workers.bucket.put("shots/browser", PNG);
  await sql("UPDATE versions SET screenshot_key = 'shots/browser' WHERE artifact_id = ?", id);
  browser = await chromium.launch();
}, 120_000);

afterAll(async () => {
  await browser?.close();
  await workers?.dispose();
});

it("opens a named page from the home list, with its styles, a picture and its state", async () => {
  const viewer = await workers.instance.getWorker("spectral-view");
  const context = await browser.newContext();
  const elsewhere = [];
  await context.route("**/*", (route) => {
    elsewhere.push(route.request().url());
    return route.abort();
  });
  await context.route(`${SITE}/**`, async (route) => {
    const request = route.request();
    // The browser's own headers are left out: Miniflare refuses a foreign Origin, and the viewer reads none.
    const response = await viewer.fetch(request.url(), { method: request.method(), redirect: "manual", body: request.postDataBuffer() ?? undefined });
    await route.fulfill({ status: response.status, headers: Object.fromEntries(response.headers), body: Buffer.from(await response.arrayBuffer()) });
  });
  const page = await context.newPage();
  const blocked = [];
  page.on("console", (message) => /Content Security Policy/i.test(message.text()) && blocked.push(message.text()));

  await page.goto(`${SITE}/`);
  // The card's picture loads under the home's own policy (T-0269).
  const picture = page.locator(`img[src="/i/roadmap/preview.jpg"]`);
  await picture.evaluate((image) => image.decode());
  expect(await picture.evaluate((image) => image.naturalWidth)).toBe(1);
  await page.getByRole("link", { name: "view test" }).click();
  await page.waitForFunction(() => document.title === "shown 1");
  expect(page.url()).toBe(`${SITE}/roadmap`);
  expect(await page.textContent("#shown")).toBe("free by agent");
  // The look stylesheet applied, and the picture loaded: both from the domain's own origin.
  expect(await page.evaluate(() => [...document.styleSheets].map((s) => s.href))).toEqual([`${SITE}/_sdk/@speck/look@0.2.0/look.css`]);
  // A sandboxed page cannot read the sheet's rules; the look's own font shows that it applied.
  expect(await page.evaluate(() => getComputedStyle(document.body).fontFamily)).toMatch(/system-ui|sans-serif/);
  await page.waitForFunction(() => document.getElementById("picture").complete);
  expect(await page.evaluate(() => document.getElementById("picture").naturalWidth)).toBe(1);

  await page.click("#pick");
  await page.waitForFunction(() => document.title === "shown 2");
  expect(await page.textContent("#shown")).toBe("mine by guest");
  expect(blocked).toEqual([]);
  expect(elsewhere).toEqual([]);
});
