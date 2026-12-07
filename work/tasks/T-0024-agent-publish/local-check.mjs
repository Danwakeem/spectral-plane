// T-0024 criterion 4, local only (no credential, no production call): publishes
// dogfood.html with scripts/agent-publish and real curl to a local API, then
// operates the page in Chromium under the viewer's CSP. The one change made to
// the script, in a temporary copy, is where it points: the local API over http,
// and the local viewer as the link's origin. The key is a throwaway test key.
//
//   npm ci --ignore-scripts && node work/tasks/T-0024-agent-publish/local-check.mjs
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { chromium } from "playwright";
// stack.mjs configures its own publish key (KEY), so a front server swaps ours for it.
import { KEY, startStack } from "../../../workers/view/browser-test/stack.mjs";

const run = promisify(execFile);
const here = (path) => fileURLToPath(new URL(path, import.meta.url));
const key = randomBytes(32).toString("hex");
const dir = await mkdtemp(`${tmpdir()}/t0024-check.`);
let stack, browser, front;
try {
  stack = await startStack();
  let posts = 0;
  let redirect = false;
  let cutOff = 0;
  front = createServer(async (request, response) => {
    posts++;
    if (redirect) return response.writeHead(307, { location: `${stack.api}/v1/artifacts` }).end();
    if (cutOff) {
      response.writeHead(cutOff, { "content-type": "application/json", "content-length": "500" });
      return response.write(`{"error":{"message":"bad key ${key.slice(0, 63)}`, () => response.socket.destroy());
    }
    assert.equal(request.headers.authorization, `Bearer ${key}`);
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const upstream = await fetch(stack.api + request.url, {
      method: request.method,
      headers: { Authorization: `Bearer ${KEY}`, "Content-Type": request.headers["content-type"] },
      body: Buffer.concat(chunks),
    });
    response.writeHead(upstream.status, { "content-type": "application/json" }).end(await upstream.text());
  });
  await new Promise((resolve) => front.listen(0, "127.0.0.1", resolve));
  const api = `http://127.0.0.1:${front.address().port}/v1/artifacts`;

  await mkdir(`${dir}/.config/spectral-plane`, { recursive: true });
  await writeFile(`${dir}/.config/spectral-plane/publish-key`, `${key}\n`, { mode: 0o600 });
  const script = (await readFile(here("../../../scripts/agent-publish"), "utf8"))
    .replace(/^URL=.*$/m, () => `URL=${api}`)
    .replace(/^LINK=.*$/m, () => `LINK='^${stack.view}/a/[a-z0-9]+$'`)
    .replace("--proto '=https'", "--proto '=http'");
  await writeFile(`${dir}/agent-publish`, script);
  const publish = (title, file) =>
    run("bash", [`${dir}/agent-publish`, "--title", title, file], { env: { PATH: process.env.PATH, HOME: dir } }).then(
      ({ stdout, stderr }) => ({ code: 0, stdout, stderr }),
      ({ code, stdout, stderr }) => ({ code, stdout, stderr }),
    );

  const published = await publish("Spectral Plane dogfood artifact", here("dogfood.html"));
  console.log(`publish: exit ${published.code}\n${published.stdout}${published.stderr}`);
  assert.equal(published.code, 0);
  const link = /^link: (.*)$/m.exec(published.stdout)[1];
  assert.deepEqual(Buffer.from(await (await fetch(link)).arrayBuffer()), await readFile(here("dogfood.html")));
  console.log("served bytes equal dogfood.html");

  const refused = await publish("", here("dogfood.html"));
  console.log(`empty title: exit ${refused.code} ${refused.stderr.trim()}`);
  assert.equal(refused.code, 1);

  redirect = true;
  posts = 0;
  const redirected = await publish("t", here("dogfood.html"));
  console.log(`redirect: exit ${redirected.code}, ${posts} request(s)\n${redirected.stderr.trim()}`);
  assert.deepEqual([redirected.code, posts], [3, 1]);

  // A connection closed inside a response that echoes the key (review round 1, B1).
  redirect = false;
  for (const status of [201, 401, 500]) {
    cutOff = status;
    posts = 0;
    const cut = await publish("t", here("dogfood.html"));
    console.log(`cut off (${status}): exit ${cut.code}, ${posts} request(s)\n${cut.stderr.trim()}`);
    assert.deepEqual([cut.code, posts, cut.stdout], [3, 1, ""]);
    assert.ok(!cut.stderr.includes(key.slice(0, 12)), "part of the key was printed");
  }

  cutOff = 0;
  browser = await chromium.launch();
  const page = await browser.newPage();
  const errors = [];
  page.on("console", (m) => m.type() === "error" && !m.text().includes("directive 'webrtc'") && errors.push(m.text()));
  page.on("pageerror", (error) => errors.push(String(error)));
  await page.goto(link, { waitUntil: "load" });
  await page.waitForFunction(() => customElements.get("ui-switch") && customElements.get("ui-tabs"));
  // web.css applied: the switch and its thumb have a size only because it gives them one.
  for (const part of ["ui-switch", "ui-switch-thumb"]) {
    const box = await page.locator(part).boundingBox();
    assert.ok(box.width >= 10 && box.height >= 10, `${part} is ${box.width}x${box.height}`);
  }
  const background = () => page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor);
  assert.equal(await background(), "rgb(255, 255, 255)");
  await page.getByRole("switch", { name: "Dark background" }).click();
  await page.waitForFunction(() => document.documentElement.classList.contains("dark"));
  assert.equal(await background(), "rgb(20, 20, 20)");
  await page.screenshot({ path: `${tmpdir()}/t0024-dogfood-dark.png`, fullPage: true });
  await page.getByRole("switch", { name: "Dark background" }).press("Space");
  await page.waitForFunction(() => !document.documentElement.classList.contains("dark"));
  assert.equal(await page.getByRole("button", { name: "Count a click" }).isVisible(), false);
  await page.getByRole("tab", { name: "Try it" }).click();
  await page.getByRole("button", { name: "Count a click" }).click();
  await page.getByRole("button", { name: "Count a click" }).click();
  assert.equal(await page.locator("#clicks").textContent(), "2");
  await page.screenshot({ path: `${tmpdir()}/t0024-dogfood-light.png`, fullPage: true });
  assert.deepEqual(errors, []);
  console.log(`browser: switch (click and keyboard), tabs and counter work; no console errors\nscreenshots: ${tmpdir()}/t0024-dogfood-{dark,light}.png`);
} finally {
  await browser?.close();
  front?.close();
  await stack?.stop();
  await rm(dir, { recursive: true, force: true });
}
