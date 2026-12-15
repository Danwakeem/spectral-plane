// A picture added by its address (T-0088) in a page, in Chromium under the real headers: the Worker fetched it from
// a stand-in far host (the Workers' only network), stored it, and the page that names it shows it.
import { chromium } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { KEY, META, startWorkers } from "../test/workers.mjs";
import { freePort } from "./stack.mjs";

const PIXEL = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWpl6QAAAABJRU5ErkJggg==",
  "base64",
);
const FAR = "https://pictures.example.org/pixel.png";
const asked = [];
let workers, browser;

beforeAll(async () => {
  const port = await freePort();
  workers = await startWorkers({
    viewPort: port,
    artifactOrigin: `http://127.0.0.1:${port}`,
    outbound: async (request) => {
      if (request.url === FAR) {
        asked.push(request.url);
        return new Response(PIXEL, { headers: { "Content-Type": "application/octet-stream" } });
      }
      const body = await request.json();
      const on = ["spectral-preview-images", "spectral-image-fetch"].includes(body.flag_keys_to_evaluate[0]);
      return Response.json({ flags: { [body.flag_keys_to_evaluate[0]]: { enabled: on } }, errorsWhileComputingFlags: false });
    },
  });
  browser = await chromium.launch();
}, 60_000);
afterAll(async () => {
  await browser?.close();
  await workers?.dispose();
});

const api = (path, body) =>
  fetch(`${workers.urls.api}${path}`, { method: "POST", headers: { authorization: `Bearer ${KEY}`, "content-type": "application/json" }, body: JSON.stringify(body) });

describe("a page that shows a picture added by its address", () => {
  it("renders it, and the far server was asked once, for that address", async () => {
    const { artifactId } = await (await api("/v1/artifacts", { title: "t", html: META })).json();
    const added = await api(`/v1/artifacts/${artifactId}/images`, { imageUrl: FAR });
    expect(added.status).toBe(201);
    const path = new URL((await added.json()).imageUrl).pathname;
    expect(asked).toEqual([FAR]);

    const html = `<!doctype html>${META}<img id="i" src="${path}" alt="far" width="1" height="1">`;
    const link = await workers.publish(html);
    const page = await browser.newPage();
    await page.goto(`${new URL(workers.urls.view).origin}/a/${link}`, { waitUntil: "load" });
    // The type is the bytes', not the far server's application/octet-stream.
    expect(await page.evaluate(() => document.getElementById("i").complete && document.getElementById("i").naturalWidth)).toBe(1);
    const served = await fetch(`${workers.urls.view}${path}`);
    expect(served.headers.get("content-type")).toBe("image/png");
    expect(Buffer.from(await served.arrayBuffer())).toEqual(PIXEL);
    await page.close();
  });
});
