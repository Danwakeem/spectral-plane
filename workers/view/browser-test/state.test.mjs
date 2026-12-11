// A published page reads and changes its own state in Chromium (R-0007 Task S2, T-0047): its script
// calls /s/<its link id> on the viewer; the viewer's CSP names the origin Chromium really loads.
// Both Workers in local workerd, with the state flag on for everyone.
import { chromium } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { STATE_PAGE_EXAMPLE } from "../../../packages/core/src/state-example.ts";
import { KEY, META, startWorkers } from "../test/workers.mjs";
import { freePort } from "./stack.mjs";

// The page is the example in the tool descriptions: it finds its address from its own path, shows a value
// with textContent, and changes the slot with the seq it last saw. The URL fragment is what it writes.
const PAGE = `<!doctype html>${META}<body><p id="shown">loading</p><button id="pick">pick</button><script>
const address = new URL("/s/" + location.pathname.split("/").pop(), location.href);
let seq = 0;
async function show() {
  const response = await fetch(address);
  if (!response.ok) { shown.textContent = "no state"; return; }
  const state = await response.json();
  seq = state.slots.pick.seq;
  shown.textContent = JSON.stringify(state.slots.pick.value) + " by " + state.slots.pick.by;
  document.title = "shown";
}
pick.addEventListener("click", async () => {
  const response = await fetch(address, { method: "POST", body: JSON.stringify({ key: "pick", value: location.hash.slice(1), baseSeq: seq }) });
  document.title = "answered " + response.status;
  if (response.status === 409) shown.textContent = "changed: " + (await response.json()).error.message;
  else await show();
});
show();
</script>`;

let workers;
let view;
let browsers = [];
let artifactId;
let url;

const flagsOn = () => Response.json({ flags: { "spectral-state": { enabled: true } }, errorsWhileComputingFlags: false });
const agent = async (path, body) => {
  const response = await fetch(workers.urls.api + path, {
    method: "POST",
    headers: { authorization: `Bearer ${KEY}`, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  return { status: response.status, body: await response.json() };
};

/** A page with a slot "pick", holding "free" (made by an agent). */
async function published() {
  const made = await agent("/v1/artifacts", { title: "state", html: PAGE });
  expect(made.status).toBe(201);
  expect((await agent(`/v1/artifacts/${made.body.artifactId}/state`, { key: "pick", value: "free", baseSeq: 0 })).status).toBe(200);
  return { artifactId: made.body.artifactId, url: view + new URL(made.body.viewUrl).pathname };
}

beforeAll(async () => {
  const port = await freePort();
  view = `http://127.0.0.1:${port}`;
  workers = await startWorkers({ viewPort: port, artifactOrigin: view, outbound: flagsOn });
  ({ artifactId, url } = await published());
  // Two browsers, so that "a second browser" is a separate process with nothing in common.
  browsers = [await chromium.launch(), await chromium.launch()];
}, 120_000);

afterAll(async () => {
  for (const browser of browsers) await browser?.close();
  await workers?.dispose();
});

/** Opens a page, with the fragment it will write, and waits for it to show its state. */
async function open(browser, address, fragment = "") {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(`${address}#${fragment}`);
  await page.waitForFunction(() => document.title === "shown" || document.getElementById("shown").textContent === "no state");
  return { page, close: () => context.close() };
}

describe("criterion 1: a page reads, changes and shows its state", () => {
  it("reads its slot, changes it, shows the new value; a second browser sees it after a reload", async () => {
    const first = await open(browsers[0], url, "taken");
    expect(await first.page.textContent("#shown")).toBe('"free" by agent');
    await first.page.evaluate(() => (document.title = "clicked"));
    await first.page.click("#pick");
    await first.page.waitForFunction(() => document.title === "shown");
    expect(await first.page.textContent("#shown")).toBe('"taken" by guest');

    const second = await open(browsers[1], url, "other");
    expect(await second.page.textContent("#shown")).toBe('"taken" by guest');
    // The agent sees the same, as a guest's change.
    const seen = await agent(`/v1/artifacts/${artifactId}/state/read`, {});
    expect(seen.body.slots[0]).toMatchObject({ key: "pick", value: "taken", by: "guest" });
    await first.page.reload();
    await first.page.waitForFunction(() => document.title === "shown");
    expect(await first.page.textContent("#shown")).toBe('"taken" by guest');
    await first.close();
    await second.close();
  });
});

describe("criterion 2: two pages change the same slot at once", () => {
  it("one succeeds, the other is told it changed", async () => {
    const fresh = await published();
    const [a, b] = await Promise.all([open(browsers[0], fresh.url, "A"), open(browsers[1], fresh.url, "B")]);
    for (const { page } of [a, b]) await page.evaluate(() => (document.title = "clicked"));
    await Promise.all([a.page.click("#pick"), b.page.click("#pick")]);
    const answers = await Promise.all(
      [a, b].map(async ({ page }) => {
        await page.waitForFunction(() => document.title.startsWith("answered") || document.title === "shown");
        await page.waitForFunction(() => document.title !== "clicked");
        return page.title();
      }),
    );
    const texts = await Promise.all([a, b].map(({ page }) => page.textContent("#shown")));
    expect(answers.filter((t) => t === "answered 409")).toHaveLength(1);
    const lost = answers.indexOf("answered 409");
    expect(texts[lost]).toMatch(/^changed: /);
    const won = ["A", "B"][1 - lost];
    expect(texts[1 - lost]).toBe(`"${won}" by guest`);
    const seen = await agent(`/v1/artifacts/${fresh.artifactId}/state/read`, {});
    expect(seen.body.slots[0]).toMatchObject({ value: won, by: "guest" });
    await a.close();
    await b.close();
  });
});

describe("criterion 3: take-down and put-back, as the page sees them", () => {
  it("a page that is open gets no state once its link is taken down, and gets it again when put back", async () => {
    const fresh = await published();
    const { page, close } = await open(browsers[0], fresh.url, "later");
    expect(await page.textContent("#shown")).toBe('"free" by agent');
    const down = await agent(`/v1/artifacts/${fresh.artifactId}/take-down`, {});
    expect(down.status).toBe(201);
    // Reading and writing both get the plain 404 an unknown link gets; the page shows "no state".
    await page.evaluate(() => (document.title = "clicked"));
    await page.click("#pick");
    await page.waitForFunction(() => document.title === "answered 404");
    // The page sets its title, then reads its state again: wait for what that read shows.
    await page.waitForFunction(() => document.getElementById("shown").textContent === "no state");
    expect((await agent(`/v1/artifacts/${fresh.artifactId}/put-back`, { takedownId: down.body.takedownId })).status).toBe(200);
    await page.reload();
    await page.waitForFunction(() => document.title === "shown");
    expect(await page.textContent("#shown")).toBe('"free" by agent');
    // Nothing was written while it was down: the click that was answered 404 did not land.
    const seen = await agent(`/v1/artifacts/${fresh.artifactId}/state/read`, {});
    expect(seen.body.slots[0]).toMatchObject({ value: "free", by: "e2e" });
    await close();
  });
});

describe("the example in the tool descriptions", () => {
  it("works as written: reads its slot, changes it, and is told when it was beaten", async () => {
    const made = await agent("/v1/artifacts", { title: "example", html: `<!doctype html>${META}<body>${STATE_PAGE_EXAMPLE}` });
    expect(made.status).toBe(201);
    const id = made.body.artifactId;
    expect((await agent(`/v1/artifacts/${id}/state`, { key: "wish", value: { text: "<b>free</b>" }, baseSeq: 0 })).status).toBe(200);
    const address = view + new URL(made.body.viewUrl).pathname;
    const context = await browsers[0].newContext();
    const page = await context.newPage();
    await page.goto(address);
    // Shown as text: the markup in the value is not markup.
    await page.waitForFunction(() => document.getElementById("out").textContent !== "loading");
    expect(await page.textContent("#out")).toBe("<b>free</b>");
    expect(await page.locator("#out b").count()).toBe(0);
    await page.click("#take");
    await page.waitForFunction(() => document.getElementById("out").textContent === "taken");
    // Beaten: the agent changes the slot, and the page's number is now old.
    expect((await agent(`/v1/artifacts/${id}/state`, { key: "wish", value: { text: "agent" }, baseSeq: 2 })).status).toBe(200);
    await page.click("#take");
    await page.waitForFunction(() => document.getElementById("out").textContent === "someone changed it first");
    await context.close();
  });
});
