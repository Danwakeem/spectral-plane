// Preview images in Chromium (R-0005 §7, T-0040): a file that is a PNG and also holds
// HTML runs nothing when opened, and a page still cannot load /i/. Both Workers in
// local workerd, with the viewer's CSP naming the origin Chromium really loads.
import { createServer } from "node:http";
import { chromium } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { KEY, META, startWorkers } from "../test/workers.mjs";
import { freePort } from "./stack.mjs";

// A real 1×1 PNG, so that "it did not load" cannot mean "it is not a picture".
const PIXEL = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWpl6QAAAABJRU5ErkJggg==",
  "base64",
);

let workers, browser, control, polyglot, picture;
const hits = [];

beforeAll(async () => {
  const port = await freePort();
  const view = `http://127.0.0.1:${port}`;
  workers = await startWorkers({
    viewPort: port,
    artifactOrigin: view,
    outbound: () => Response.json({ flags: { "spectral-preview-images": { enabled: true } }, errorsWhileComputingFlags: false }),
  });
  // The control: the same bytes as a page of their own, without the viewer's headers.
  const served = new Map();
  const server = createServer((request, response) => {
    if (request.url.startsWith("/ran")) hits.push(request.url);
    const page = served.get(request.url);
    response.writeHead(page ? 200 : 404, { "content-type": page?.type ?? "text/plain" }).end(page?.body);
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const sink = `http://127.0.0.1:${server.address().port}`;
  control = { server, served, url: sink };

  const publish = async () => {
    const response = await fetch(`${workers.urls.api}/v1/artifacts`, {
      method: "POST",
      headers: { authorization: `Bearer ${KEY}`, "content-type": "application/json" },
      body: JSON.stringify({ title: "t", html: META }),
    });
    return (await response.json()).artifactId;
  };
  const add = async (bytes) => {
    const response = await fetch(`${workers.urls.api}/v1/artifacts/${await publish()}/images`, {
      method: "POST",
      headers: { authorization: `Bearer ${KEY}`, "content-type": "application/json" },
      body: JSON.stringify({ imageBase64: bytes.toString("base64") }),
    });
    expect(response.status).toBe(201);
    return view + new URL((await response.json()).imageUrl).pathname;
  };
  picture = await add(PIXEL);
  const html = Buffer.from(`<!doctype html><title>polyglot ran</title><script>fetch("${sink}/ran")</script><img src="${sink}/ran-img">`);
  const bytes = Buffer.concat([PIXEL.subarray(0, 8), html]);
  polyglot = { url: await add(bytes), bytes };
  served.set("/polyglot", { type: "text/html", body: bytes });
  browser = await chromium.launch();
}, 60_000);

afterAll(async () => {
  await browser?.close();
  control?.server.close();
  await workers?.dispose();
});

async function open(url, waitUntil = "load") {
  const page = await browser.newPage();
  const response = await page.goto(url, { waitUntil });
  return { page, response };
}

describe("a PNG with HTML after its signature", () => {
  it("runs when served as HTML without the headers (the attempt itself works)", async () => {
    hits.length = 0;
    const { page } = await open(`${control.url}/polyglot`);
    await expect.poll(() => [...hits].sort()).toEqual(["/ran", "/ran-img"]);
    expect(await page.title()).toBe("polyglot ran");
    await page.close();
  });

  it("runs nothing when opened directly at /i/", async () => {
    hits.length = 0;
    // Idle, so that a request the document made while loading would have reached the sink.
    const { page, response } = await open(polyglot.url, "networkidle");
    expect(response.headers()["content-type"]).toBe("image/png");
    expect(await response.body()).toEqual(polyglot.bytes);
    // Chromium shows an image in a document of its own making: no title, no script, no markup of ours.
    expect(await page.title()).not.toBe("polyglot ran");
    expect(await page.evaluate(() => document.querySelectorAll("script").length)).toBe(0);
    expect(hits).toEqual([]);
    await page.close();
  });
});

describe("a page that names an image", () => {
  const markup = (url) => `<!doctype html>${META}<img id="i" src="${url}"><script>
    window.blocked = [];
    document.addEventListener("securitypolicyviolation", (event) => blocked.push(event.violatedDirective));
    const image = new Image();
    image.onload = () => (window.result = "loaded " + image.naturalWidth);
    image.onerror = () => (window.result = "failed");
    image.src = ${JSON.stringify(url)} + "?again";
  </script>`;
  const outcome = async (url) => {
    const { page } = await open(url);
    await page.waitForFunction(() => window.result);
    const seen = await page.evaluate(() => ({ result: window.result, width: document.getElementById("i").naturalWidth, blocked }));
    await page.close();
    return seen;
  };

  it("cannot load it, though the same markup without the headers can", async () => {
    control.served.set("/page", { type: "text/html", body: markup(picture) });
    expect(await outcome(`${control.url}/page`)).toEqual({ result: "loaded 1", width: 1, blocked: [] });
    const published = await workers.publish(markup(picture));
    const seen = await outcome(`${new URL(picture).origin}/a/${published}`);
    expect(seen).toMatchObject({ result: "failed", width: 0 });
    expect(seen.blocked).toContain("img-src");
  });
});
