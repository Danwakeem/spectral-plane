// The planet in a page's tab (T-0117). A browser applies a page's `img-src` to its own request for the tab's icon, so the page
// policy names the planet's two exact addresses. Shown here in Chromium with the viewer's real headers: a page can load
// those two as images, and still not `/a/…`, another path of this origin, or another site's picture. Whether the tab itself
// shows the icon is looked at in a headed browser (work/tasks/T-0117-favicon-policy/result.md): headless Chromium never asks.
import { createServer } from "node:http";
import { chromium } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { KEY, META, startWorkers } from "../test/workers.mjs";
import { freePort } from "./stack.mjs";

let workers, browser, view, sink, link, otherLink;
const hits = [];

// A real 1x1 PNG, so that "it did not load" cannot mean "it is not a picture".
const PIXEL = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWpl6QAAAABJRU5ErkJggg==",
  "base64",
);

beforeAll(async () => {
  const port = await freePort();
  view = `http://127.0.0.1:${port}`;
  workers = await startWorkers({ viewPort: port, artifactOrigin: view });
  sink = createServer((request, response) => {
    hits.push(request.url);
    response.writeHead(200, { "content-type": "image/png" }).end(PIXEL);
  });
  await new Promise((resolve) => sink.listen(0, "127.0.0.1", resolve));
  otherLink = await workers.publish(`${META}<p>another page</p>`);
  link = await workers.publish(`${META}<p>a page</p>`);
  browser = await chromium.launch();
}, 60_000);

afterAll(async () => {
  await browser?.close();
  sink?.close();
  await workers?.dispose();
});

/** What the page reports for each address it tries to load as an image: loaded (its width) or failed, and which directives blocked it. */
async function attempt(addresses) {
  const html = `<!doctype html>${META}<p>icons</p><script>
    window.blocked = [];
    document.addEventListener("securitypolicyviolation", (event) => blocked.push(event.violatedDirective + " " + event.blockedURI));
    window.results = Promise.all(${JSON.stringify(addresses)}.map((src) => new Promise((resolve) => {
      const image = new Image();
      image.onload = () => resolve("loaded");
      image.onerror = () => resolve("failed");
      image.src = src;
    })));
  </script>`;
  const id = await workers.publish(html);
  const page = await browser.newPage();
  const response = await page.goto(`${view}/a/${id}`);
  const policy = response.headers()["content-security-policy"];
  const results = await page.evaluate(() => window.results);
  const blocked = await page.evaluate(() => window.blocked);
  await page.close();
  return { policy, results, blocked };
}

describe("a page and the planet", () => {
  it("names the two icon addresses and nothing else new in its img-src", async () => {
    const { policy } = await attempt([]);
    expect(policy.split("; ").find((directive) => directive.startsWith("img-src"))).toBe(
      `img-src data: blob: ${view}/_sdk/ ${view}/i/ ${view}/favicon.ico ${view}/favicon.svg`,
    );
  });

  it("loads /favicon.ico and /favicon.svg as images, with no policy violation", async () => {
    const seen = await attempt(["/favicon.ico", "/favicon.svg"]);
    expect(seen.results).toEqual(["loaded", "loaded"]);
    expect(seen.blocked).toEqual([]);
  });

  it("cannot load any other path of its origin as an image, nor an image of another site", async () => {
    hits.length = 0;
    const others = [
      `/a/${otherLink}`,
      `/a/${otherLink}/preview.jpg`,
      `/a/${link}`,
      `/s/${link}`,
      "/robots.txt",
      "/favicon",
      "/favicon.png",
      "/Favicon.ico",
      "/favicon.ico/",
      "/favicon.ico/x.png",
      "/favicon.svg/x",
      "/x/favicon.ico",
      "//127.0.0.1/favicon.ico/",
      `${sink.address ? `http://127.0.0.1:${sink.address().port}` : ""}/ran-other.png`,
      `http://localhost:${new URL(view).port}/favicon.ico`,
    ];
    const seen = await attempt(others);
    expect(seen.results).toEqual(others.map(() => "failed"));
    expect(seen.blocked).toHaveLength(others.length);
    for (const entry of seen.blocked) expect(entry).toMatch(/^img-src /);
    expect(hits).toEqual([]);
  });
});
