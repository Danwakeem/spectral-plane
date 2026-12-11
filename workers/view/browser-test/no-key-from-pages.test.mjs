// T-0043: the network may add a publish key to every request a session's browser makes
// to the API (R-0003 §1.5 G1). A page in Chromium must still not publish, take down or
// look up with it. Both Workers under local 'npm run dev'.
import { createServer } from "node:http";
import { chromium } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { KEY, startStack } from "./stack.mjs";

let stack, browser, page, pageServer, pageUrl, artifactId, link;
const seen = [];

const asKey = { Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" };
const post = (path, body) => fetch(stack.api + path, { method: "POST", headers: asKey, body: JSON.stringify(body) });

beforeAll(async () => {
  stack = await startStack();
  const html = '<!doctype html><title>t</title><meta name="description" content="d"><meta property="og:title" content="t"><meta property="og:description" content="d">';
  const published = await (await post("/v1/artifacts", { title: "victim", html })).json();
  artifactId = published.artifactId;
  link = new URL(published.viewUrl).pathname.replace("/a/", "");

  // A page on another origin, as any site opened in the session would be.
  pageServer = createServer((_request, response) => response.writeHead(200, { "Content-Type": "text/html" }).end("<!doctype html><title>page</title>"));
  await new Promise((resolve) => pageServer.listen(0, "127.0.0.1", resolve));
  pageUrl = `http://127.0.0.1:${pageServer.address().port}/`;

  browser = await chromium.launch();
  const context = await browser.newContext();
  // What the cloud environment's network does: adds the key to the request on its way out.
  // 'strip' also removes the headers a page cannot remove, to show the key alone is enough.
  await context.route(`${stack.api}/**`, async (route) => {
    const headers = { ...route.request().headers(), authorization: `Bearer ${KEY}` };
    const stripped = Boolean(seen.strip);
    if (stripped) for (const name of Object.keys(headers)) if (name === "origin" || name.startsWith("sec-fetch-")) delete headers[name];
    const response = await route.fetch({ headers });
    seen.push({ path: new URL(route.request().url()).pathname, origin: headers.origin, status: response.status(), body: await response.text() });
    await route.fulfill({ response });
  });
  page = await context.newPage();
  await page.goto(pageUrl);
}, 120_000);

afterAll(async () => {
  await browser?.close();
  pageServer?.close();
  await stack?.stop();
});

/** The page sends a no-cors POST, the one kind of request it can make to any address. */
async function send(path, body) {
  seen.length = 0;
  await page.evaluate(
    ([url, text]) => fetch(url, { method: "POST", mode: "no-cors", headers: { "Content-Type": "text/plain" }, body: text }).catch(() => {}),
    [stack.api + path, JSON.stringify(body)],
  );
  return seen.slice();
}

const requests = () => [
  ["/v1/artifacts", { title: "from a page", html: "<p>x</p>" }],
  ["/v1/artifacts/lookup", { link }],
  [`/v1/artifacts/${artifactId}/take-down`, {}],
];

describe("a key added to a web page's request", () => {
  it("is not honoured: nothing is published, found or taken down", async () => {
    for (const [path, body] of requests()) {
      const [answer, ...rest] = await send(path, body);
      expect(rest).toEqual([]);
      expect(answer.origin, "Chromium adds Origin itself").toBe(new URL(pageUrl).origin);
      expect([answer.status, JSON.parse(answer.body).error.code], path).toEqual([401, "unauthorized"]);
    }
    const state = await (await fetch(`${stack.api}/v1/artifacts/${artifactId}`, { headers: asKey })).json();
    expect(state.takedown).toBeNull();
  });

  it("is honoured once the headers a page cannot remove are gone (the key reaches the API)", async () => {
    seen.strip = true;
    try {
      const [answer] = await send("/v1/artifacts/lookup", { link });
      expect([answer.origin, answer.status, JSON.parse(answer.body).artifactId]).toEqual([undefined, 200, artifactId]);
    } finally {
      seen.strip = false;
    }
  });

  it("still works from a non-browser client with the same key", async () => {
    expect((await post("/v1/artifacts/lookup", { link })).status).toBe(200);
  });
});
