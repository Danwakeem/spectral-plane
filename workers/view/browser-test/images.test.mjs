// Preview images in Chromium (R-0005 §7, T-0040): a file that is a PNG and also holds
// HTML runs nothing when opened; a page shows its own picture (T-0084) and still cannot
// load one from another site, read /i/ bytes through a canvas or fetch them. Both
// Workers in local workerd, with the viewer's CSP naming the origin Chromium really loads.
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

let workers, browser, control, polyglot, picture, pictureOwner, sink;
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
  sink = `http://127.0.0.1:${server.address().port}`;
  control = { server, served, url: sink };

  const publish = async () => {
    const response = await fetch(`${workers.urls.api}/v1/artifacts`, {
      method: "POST",
      headers: { authorization: `Bearer ${KEY}`, "content-type": "application/json" },
      body: JSON.stringify({ title: "t", html: META }),
    });
    return (await response.json()).artifactId;
  };
  const add = async (bytes, artifactId) => {
    const response = await fetch(`${workers.urls.api}/v1/artifacts/${artifactId ?? (await publish())}/images`, {
      method: "POST",
      headers: { authorization: `Bearer ${KEY}`, "content-type": "application/json" },
      body: JSON.stringify({ imageBase64: bytes.toString("base64") }),
    });
    expect(response.status).toBe(201);
    return view + new URL((await response.json()).imageUrl).pathname;
  };
  pictureOwner = await publish();
  picture = await add(PIXEL, pictureOwner);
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

const api = (path, body = {}) =>
  fetch(`${workers.urls.api}${path}`, {
    method: "POST",
    headers: { authorization: `Bearer ${KEY}`, "content-type": "application/json" },
    body: JSON.stringify(body),
  });

describe("a page that shows a picture (T-0084)", () => {
  // The picture is named by its absolute address, which a page without the viewer's headers needs,
  // or by the address an agent writes: /i/<imageId>.
  const markup = (url) => `<!doctype html>${META}<img id="i" src="${url}" width="1" height="1"><script>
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
  const pathOf = (url) => new URL(url).pathname;
  const viewOf = async (html) => `${new URL(picture).origin}/a/${await workers.publish(html)}`;

  it("shows its own picture under the real headers, as the same markup does without them", async () => {
    control.served.set("/page", { type: "text/html", body: markup(picture) });
    expect(await outcome(`${control.url}/page`)).toEqual({ result: "loaded 1", width: 1, blocked: [] });
    const seen = await outcome(await viewOf(markup(pathOf(picture))));
    expect(seen).toEqual({ result: "loaded 1", width: 1, blocked: [] });
  });

  it("cannot load a picture from another site, though the same markup without the headers can", async () => {
    const other = `${sink}/ran-other.png`;
    for (const path of ["/ran-other.png", "/ran-other.png?again"]) control.served.set(path, { type: "image/png", body: PIXEL });
    control.served.set("/other", { type: "text/html", body: markup(other) });
    hits.length = 0;
    expect(await outcome(`${control.url}/other`)).toEqual({ result: "loaded 1", width: 1, blocked: [] });
    expect(hits).toContain("/ran-other.png");
    hits.length = 0;
    const seen = await outcome(await viewOf(markup(other)));
    expect(seen).toMatchObject({ result: "failed", width: 0 });
    expect(seen.blocked).toContain("img-src");
    expect(hits).toEqual([]);
  });

  // The pixels of a picture of its own origin are not the page's to read: its origin is null.
  const reading = (url) => `<!doctype html>${META}<canvas id="c" width="1" height="1"></canvas><script>
    const read = (src) => new Promise((resolve) => {
      const image = new Image();
      image.onload = () => {
        const context = document.getElementById("c").getContext("2d");
        context.drawImage(image, 0, 0);
        try { resolve("read " + context.getImageData(0, 0, 1, 1).data.length); } catch (error) { resolve("threw " + error.name); }
      };
      image.onerror = () => resolve("failed");
      image.src = src;
    });
    const attempts = async () => {
      let fetched;
      try { fetched = "fetched " + (await fetch(${JSON.stringify(url)})).status; } catch (error) { fetched = "blocked " + error.name; }
      return { data: await read("data:image/png;base64,${PIXEL.toString("base64")}"), picture: await read(${JSON.stringify(url)}), fetched };
    };
    attempts().then((seen) => (window.seen = seen));
  </script>`;

  it("cannot read the bytes of /i/ through a canvas, or fetch them", async () => {
    const { page } = await open(await viewOf(reading(pathOf(picture))));
    await page.waitForFunction(() => window.seen);
    // A data: picture is read (the attempt works); the /i/ one taints the canvas; fetch is outside connect-src.
    expect(await page.evaluate(() => window.seen)).toEqual({ data: "read 4", picture: "threw SecurityError", fetched: "blocked TypeError" });
    await page.close();
  });

  it("never redirects, and answers every request with no-store and nosniff", async () => {
    for (const method of ["GET", "HEAD"]) {
      const response = await fetch(picture, { method, redirect: "manual" });
      expect(response.status).toBe(200);
      expect(response.headers.get("cache-control")).toBe("no-store, no-transform");
      expect(response.headers.get("x-content-type-options")).toBe("nosniff");
      expect(response.headers.get("content-type")).toBe("image/png");
    }
    for (const path of ["/i/", `${pathOf(picture)}/`, `${pathOf(picture)}.png`, `${pathOf(picture)}/x`]) {
      const response = await fetch(new URL(path, picture), { redirect: "manual" });
      expect(response.status).toBe(404);
    }
  });

  it("follows its own page: a take-down makes it a 404 on the next request, inside another page too, and a put-back restores it", async () => {
    const mine = pictureOwner;
    // A second page shows the first page's picture: it is not the page that owns it.
    const theirs = await viewOf(markup(pathOf(picture)));
    expect(await outcome(theirs)).toEqual({ result: "loaded 1", width: 1, blocked: [] });
    const down = await api(`/v1/artifacts/${mine}/take-down`);
    expect(down.status).toBe(201);
    const { takedownId } = await down.json();
    expect((await fetch(picture)).status).toBe(404);
    expect(await outcome(theirs)).toMatchObject({ result: "failed", width: 0 });
    expect((await api(`/v1/artifacts/${mine}/put-back`, { takedownId })).status).toBe(200);
    expect((await fetch(picture)).status).toBe(200);
    expect(await outcome(theirs)).toEqual({ result: "loaded 1", width: 1, blocked: [] });
  });
});
