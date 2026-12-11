// Loads the built wish list in Chromium with /s/ mocked, under the viewer's real policy.
// Run: NODE_PATH=$(npm root -g) node check.mjs   (prints one line per step; exits 1 on a failure)
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const { chromium } = createRequire(import.meta.url)("playwright");
const dir = dirname(fileURLToPath(import.meta.url));
const csp = (await import(join(dir, "../../../workers/view/src/header-constants.ts"))).CSP
  .replaceAll("{sdk}", "https://speck.page/_sdk/").replace("{state}", "https://speck.page/s/");
const html = execFileSync(join(dir, "build"), [join(dir, "gifts.json")], { stdio: ["ignore", "pipe", "ignore"] }).toString();

// The mock state: slots for gifts 1, 2, 3 and 5; gift 4 has none on purpose.
let seq = 0;
let reads = 0, failReads = false, failWrite = 0;
const slots = {};
for (const n of [1, 2, 3, 5]) slots["gift." + n] = { value: { taken: false }, seq: ++seq, by: "agent", at: "2026-12-11T10:00:00Z" };


const browser = await chromium.launch();
const results = [];
const step = (name, ok) => { results.push(ok); console.log((ok ? "PASS " : "FAIL ") + name); };

async function open() {
  const context = await browser.newContext();
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  // The policy's own "webrtc" line is a known Chromium notice, and the 500, 404, 409 and 413 are the ones this check makes on purpose.
  page.on("console", (m) => { if (m.type() === "error" && !/webrtc|status of (500|404|409|413)/.test(m.text())) errors.push(m.text()); });
  await page.route("https://speck.page/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.pathname === "/a/testlink") {
      return route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", headers: { "content-security-policy": csp }, body: html });
    }
    if (url.pathname === "/s/testlink") {
      const cors = { "access-control-allow-origin": "*" };
      if (request.method() === "GET") {
        reads++;
        if (failReads) return route.fulfill({ status: 500, headers: cors, contentType: "application/json", body: "{}" });
        return route.fulfill({ status: 200, headers: cors, contentType: "application/json", body: JSON.stringify({ seq, slots }) });
      }
      if (failWrite) return route.fulfill({ status: failWrite, headers: cors, contentType: failWrite === 404 ? "text/plain" : "application/json", body: failWrite === 404 ? "Not found" : "{}" });
      const { key, value, baseSeq } = JSON.parse(request.postData());
      if (!slots[key]) return route.fulfill({ status: 404, headers: cors, contentType: "application/json", body: "{}" });
      // The real store's rule (workers/api/src/store.ts): an equal value is a success, whatever baseSeq says.
      if (JSON.stringify(slots[key].value) === JSON.stringify(value)) return route.fulfill({ status: 200, headers: cors, contentType: "application/json", body: JSON.stringify({ key, seq: slots[key].seq }) });
      if (slots[key].seq !== baseSeq) return route.fulfill({ status: 409, headers: cors, contentType: "application/json", body: JSON.stringify({ error: { code: "conflict", message: "changed" } }) });
      slots[key] = { value, seq: ++seq, by: "guest", at: "2026-12-11T10:05:00Z" };
      return route.fulfill({ status: 200, headers: cors, contentType: "application/json", body: JSON.stringify({ key, seq }) });
    }
    return route.fulfill({ status: 404, body: "Not found" });
  });
  await page.goto("https://speck.page/a/testlink");
  return { page, errors };
}
const item = (page, text) => page.locator("li", { hasText: text });

try {
  // Owner path
  const owner = await open();
  const readsBefore = reads;
  await owner.page.getByRole("button", { name: "No, it's my list" }).click();
  step("owner: gifts shown, no state read, no taken info, one-line hiding note",
    (await owner.page.locator("li").count()) === 5 && reads === readsBefore &&
    (await owner.page.locator("li button").count()) === 0 &&
    /Hiding which gifts are taken.*reload/.test(await owner.page.locator("#hiding").innerText()));
  step("gift name <b>&\"x shows as plain text, no element made",
    (await owner.page.locator("li .name").nth(1).textContent()) === 'Test gift: <b>&"x' && (await owner.page.locator("li b").count()) === 0);
  step("link: https shown, http not",
    (await item(owner.page, "blue kettle").locator("a").getAttribute("href")) === "https://example.com/kettle" &&
    (await item(owner.page, "garden gloves").locator("a").count()) === 0);
  if (owner.errors.length) console.log(owner.errors); step("owner: no page errors", owner.errors.length === 0);

  // Guest path, take, give back
  const a = await open();
  await a.page.getByRole("button", { name: "Yes" }).click();
  await item(a.page, "blue kettle").getByRole("button", { name: "I'm getting this" }).waitFor();
  step("guest: reads state; gift with no slot is not available to mark",
    /Not available to mark/.test(await item(a.page, "board game").innerText()) &&
    (await item(a.page, "board game").locator("button").count()) === 0);

  // Second guest loads before the first takes
  const b = await open();
  await b.page.getByRole("button", { name: "Yes" }).click();
  await item(b.page, "blue kettle").getByRole("button", { name: "I'm getting this" }).waitFor();

  await item(a.page, "blue kettle").getByRole("button", { name: "I'm getting this" }).click();
  await item(a.page, "blue kettle").getByText("Marked as taken").waitFor();
  step("take: shows Marked as taken and Not any more; slot holds {taken:true} and a 16-hex mark",
    slots["gift.1"].value.taken === true && (await item(a.page, "blue kettle").getByRole("button", { name: "Not any more" }).count()) === 1);

  await item(b.page, "blue kettle").getByRole("button", { name: "I'm getting this" }).click();
  await item(b.page, "blue kettle").getByText("Someone just took this one").waitFor();
  step("conflict: second guest sees the message and the list refreshed (struck through, no button)",
    (await item(b.page, "blue kettle").getAttribute("class")) === "taken" &&
    (await item(b.page, "blue kettle").locator("button").count()) === 0 && slots["gift.1"].value.taken === true &&
    /^[0-9a-f]{16}$/.test(slots["gift.1"].value.mark));

  await item(a.page, "blue kettle").getByRole("button", { name: "Not any more" }).click();
  await item(a.page, "blue kettle").getByRole("button", { name: "I'm getting this" }).waitFor();
  step("give back: Not any more sets it back and the gift is free again", slots["gift.1"].value.taken === false);

  // Failures change nothing
  const before = await a.page.locator("#list").innerText();
  let allSaid = true;
  for (const code of [500, 404, 413]) {
    failWrite = code;
    await a.page.evaluate(() => { document.getElementById("status").textContent = ""; });
    await item(a.page, "gloves").getByRole("button", { name: "I'm getting this" }).click();
    await a.page.getByText("Could not save that").waitFor();
    allSaid = allSaid && (await a.page.locator("#list").innerText()) === before;
  }
  step("failed write (500, plain-text 404, 413): says so and the list is unchanged", allSaid);
  failWrite = 0; failReads = true;
  await a.page.reload();
  await a.page.getByRole("button", { name: "Yes" }).click();
  await a.page.getByText("Could not read what is taken").waitFor();
  step("failed read: says so", true);

  // Nothing remembered and no page errors
  if (a.errors.length || b.errors.length) console.log(a.errors, b.errors); step("no page errors under the viewer's policy (guest pages)", a.errors.length === 0 && b.errors.length === 0);
  step("page has no timer and no innerHTML", !/setTimeout|setInterval|innerHTML|useEffect/.test(html.replace(/<style[\s\S]*?<\/style>/, "")));
} finally {
  await browser.close();
}
if (results.includes(false)) process.exit(1);
