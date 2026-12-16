// No header meant only for /_sdk/ files is on any other response, of either
// Worker (R-0003 §4). The set is derived from assets/_headers.
import { readFile } from "node:fs/promises";
import { request as httpRequest } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { newLinkId } from "../../../packages/core/src/ids.ts";
import { SDK_FILES } from "../../../packages/core/src/sdk-files.ts";
import { sdkLeaks, sdkOnly } from "./sdk-only.ts";
import { KEY, META, startWorkers } from "./workers.mjs";

const rules = sdkOnly(await readFile(new URL("../assets/_headers", import.meta.url), "utf8"));
const leaks = (headers) => sdkLeaks(Object.entries(headers), rules);

describe("the derived set", () => {
  it("is what the /_sdk/* block adds to the viewer's headers", () => {
    expect(rules).toEqual([
      { name: "access-control-allow-origin", value: null },
      { name: "cross-origin-resource-policy", value: null },
      { name: "content-security-policy", value: "sandbox; default-src 'none'" },
      { name: "cache-control", value: "public, max-age=31536000, immutable" },
    ]);
  });

  it("picks up a header added to the block, and refuses an empty block", () => {
    expect(sdkOnly("/_sdk/*\n  Timing-Allow-Origin: *\n")).toEqual([{ name: "timing-allow-origin", value: null }]);
    expect(() => sdkOnly("/_sdk/*\n  X-Content-Type-Options: nosniff\n")).toThrow("no SDK-only header");
  });

  it.each([
    ["CORP on an API response", { "cache-control": "no-store", "cross-origin-resource-policy": "cross-origin" }],
    ["CORP on a viewer 404", { "content-type": "text/plain", "cross-origin-resource-policy": "same-site" }],
    ["CORP on a /a/ 200", { "content-type": "text/html", "Cross-Origin-Resource-Policy": "cross-origin" }],
    ["ACAO", { "access-control-allow-origin": "null" }],
    ["the public cache lifetime", { "cache-control": "no-store, public, max-age=31536000, immutable" }],
    ["the file sandbox", { "content-security-policy": "sandbox; default-src 'none'" }],
  ])("finds %s", (_name, headers) => {
    expect(leaks(headers)).toHaveLength(1);
  });

  it("leaves the headers both sets share alone", () => {
    expect(leaks({ "x-content-type-options": "nosniff", "cache-control": "no-store" })).toEqual([]);
  });
});

describe("every route and status of both Workers", () => {
  let workers;
  beforeAll(async () => {
    workers = await startWorkers();
  });
  afterAll(() => workers?.dispose());

  function send(base, method, path, headers = {}, body) {
    const { hostname, port } = new URL(base);
    return new Promise((resolve, reject) => {
      const request = httpRequest({ hostname, port, method, path, headers }, (response) => {
        response.resume();
        response.on("end", () => resolve(response));
      }).on("error", reject);
      request.end(body);
    });
  }

  /**
   * Sends each request as a web page would (with `Origin`), checks its status (so the route is the
   * one meant) and its headers. A key that arrives with `Origin` is not accepted (T-0043), so a row
   * with a key names the status a page gets, 401 unless given, and is also sent without `Origin`.
   */
  async function check(base, requests) {
    for (const [method, path, status, headers = {}, body, fromPage = 401] of requests) {
      const keyed = "Authorization" in headers;
      const sends = keyed ? [[headers, status], [{ Origin: "null", ...headers }, fromPage]] : [[{ Origin: "null", ...headers }, status]];
      for (const [sent, expected] of sends) {
        const response = await send(base, method, path, sent, body);
        const what = `${method} ${path}${"Origin" in sent ? " from a page" : ""}`;
        expect(response.statusCode, what).toBe(expected);
        expect(leaks(response.headers), what).toEqual([]);
      }
    }
  }

  it("on the API and the viewer, success and failure", async () => {
    const link = await workers.publish(`${META}<p>x</p>`);
    const auth = { Authorization: `Bearer ${KEY}`, "Content-Type": "application/json", Accept: "application/json, text/event-stream" };
    const publish = JSON.stringify({ title: "t", html: META });
    const published = await fetch(`${workers.urls.api}/v1/artifacts`, { method: "POST", headers: auth, body: publish });
    const { artifactId } = await published.json();
    expect(sdkLeaks(published.headers, rules)).toEqual([]);
    const rpc = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} });
    const api = [
      ["GET", "/healthz", 200],
      ["GET", "/healthz", 200, auth, undefined, 200],
      ["POST", "/v1/artifacts", 201, auth, publish],
      ["POST", "/v1/artifacts", 400, auth, "{}"],
      ["POST", "/v1/artifacts", 401, {}, publish],
      ["POST", "/v1/artifacts", 413, auth, "x".repeat(8 * 1024 * 1024), 413],
      ["GET", `/v1/artifacts/${artifactId}`, 200, auth],
      ["GET", `/v1/artifacts/${artifactId}`, 401],
      ["GET", "/v1/artifacts/none", 404, auth],
      ["POST", "/mcp", 200, auth, rpc, 200],
      ["GET", "/mcp", 405, auth, undefined, 405],
      ["OPTIONS", "/v1/artifacts", 404],
      ["GET", `/a/${link}`, 404],
      ["GET", "/_sdk/x.js", 404],
    ];
    await check(workers.urls.api, api);
    const viewer = [
      ["GET", `/a/${link}`, 200],
      ["HEAD", `/a/${link}`, 200],
      ["GET", `/a/${newLinkId()}`, 404],
      ["GET", "/a/x", 404],
      ["GET", "/", 302],
      ["GET", "/index.html", 404],
      ["GET", "/robots.txt", 200],
      ["POST", `/a/${link}`, 405],
      ["OPTIONS", `/a/${link}`, 405],
      ["GET", "/_sdk/", 404],
      ["GET", "/_sdk/unknown.js", 404],
      ["POST", SDK_FILES[0], 405],
    ];
    await check(workers.urls.view, viewer);

    // The two 500s: stored bytes gone for the viewer, tables gone for the API.
    const { objects } = await workers.bucket.list();
    await workers.bucket.delete(objects.map((o) => o.key));
    await check(workers.urls.view, [["GET", `/a/${link}`, 500], ["HEAD", `/a/${link}`, 500]]);
    await workers.db.exec("DROP TABLE links");
    await workers.db.exec("DROP TABLE versions");
    await workers.db.exec("DROP TABLE artifacts");
    await check(workers.urls.api, [["POST", "/v1/artifacts", 500, auth, publish]]);
  });

  it("while a real SDK file does carry them, so the check can tell", async () => {
    const response = await send(workers.urls.view, "GET", SDK_FILES[0]);
    expect(leaks(response.headers)).toHaveLength(rules.length);
  });
});
