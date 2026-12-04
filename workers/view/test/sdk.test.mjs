// The self-hosted UI SDK (R-0003 §4 and §7 Task C) in local workerd with the real
// asset serving: what is vendored, what /_sdk/ answers, and what publish refuses.
import { readdir, readFile } from "node:fs/promises";
import { request as httpRequest } from "node:http";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SDK_VERSIONS } from "../../../packages/core/src/sdk.ts";
import { SDK_FILES } from "../src/sdk-files.ts";
import viewer from "../src/index.ts";
import { KEY, startWorkers, VIEW_ORIGIN } from "./workers.mjs";

const path = (p) => fileURLToPath(new URL(p, import.meta.url));
const ASSETS = path("../assets");
const VERSION = "0.1.0-beta.23";
const SDK = `/_sdk/@ui-sdk/web@${VERSION}`;
const FILE = `${SDK}/browser/web.js`;
const encoded = (p) => p.split("/").map(encodeURIComponent).join("/");

// R-0003 §4, written out here so the test does not trust the _headers file.
const SDK_HEADERS = {
  "access-control-allow-origin": "*",
  "cross-origin-resource-policy": "cross-origin",
  "content-security-policy": "sandbox; default-src 'none'",
  "cache-control": "public, max-age=31536000, immutable",
  "x-content-type-options": "nosniff",
};
// What asset serving itself adds.
const ASSET_OWN = ["content-type", "etag", "cf-cache-status", "date", "connection", "keep-alive", "content-length", "transfer-encoding"];

const VIEW_CSP_START = "sandbox allow-scripts; default-src 'none';";

/** A request over a socket, so that the path arrives exactly as written. */
function send(base, method, target, headers = {}) {
  const { hostname, port } = new URL(base);
  return new Promise((resolve, reject) => {
    httpRequest({ hostname, port, method, path: target, headers }, (response) => {
      const chunks = [];
      response.on("data", (chunk) => chunks.push(chunk));
      response.on("end", () => resolve({ status: response.statusCode, headers: response.headers, body: Buffer.concat(chunks) }));
    })
      .on("error", reject)
      .end();
  });
}

/** The 404 every non-listed path gets: the viewer's own header set, no CORS. */
function isViewer404(response, what) {
  expect(response.status, what).toBe(404);
  expect(response.headers["content-security-policy"], what).toContain(VIEW_CSP_START);
  expect(response.headers["cache-control"], what).toBe("no-store");
  expect(response.headers["x-robots-tag"], what).toBe("noindex, nofollow");
  expect(response.headers.location, what).toBeUndefined();
  expect(Object.keys(response.headers).filter((h) => h.startsWith("access-control-")), what).toEqual([]);
}

async function files(dir, prefix = "") {
  const found = [];
  for (const entry of await readdir(`${dir}/${prefix}`, { withFileTypes: true })) {
    const name = `${prefix}${entry.name}`;
    if (entry.isDirectory()) found.push(...(await files(dir, `${name}/`)));
    else {
      expect(entry.isFile(), name).toBe(true);
      found.push(name);
    }
  }
  return found.sort();
}

let workers;
beforeAll(async () => {
  workers = await startWorkers();
});
afterAll(() => workers?.dispose());

describe("the vendored files", () => {
  // npm ci checks the package against package-lock.json's integrity hash.
  const upstream = path("../../../node_modules/@ui-sdk/web");
  const vendored = `${ASSETS}${SDK}`;

  it("pins one exact version in package.json, the lock file, core and the directory", async () => {
    const pkg = JSON.parse(await readFile(path("../../../package.json"), "utf8"));
    const lock = JSON.parse(await readFile(path("../../../package-lock.json"), "utf8"));
    expect(pkg.devDependencies["@ui-sdk/web"]).toBe(VERSION);
    expect(lock.packages["node_modules/@ui-sdk/web"].version).toBe(VERSION);
    expect(SDK_VERSIONS).toEqual([VERSION]);
    expect(await readdir(`${ASSETS}/_sdk/@ui-sdk`)).toEqual([`web@${VERSION}`]);
    expect(await readdir(`${ASSETS}/_sdk`)).toEqual(["@ui-sdk"]);
    expect((await readdir(ASSETS)).sort()).toEqual(["_headers", "_sdk"]);
  });

  it("are byte for byte the package's browser build and LICENSE, and nothing else but NOTICE", async () => {
    const expected = ["LICENSE", ...(await files(upstream, "browser/"))];
    expect(await files(vendored)).toEqual([...expected, "NOTICE"].sort());
    for (const name of expected) {
      expect((await readFile(`${vendored}/${name}`)).equals(await readFile(`${upstream}/${name}`)), name).toBe(true);
    }
  });

  it("hold only allowed file types", async () => {
    for (const name of await files(`${ASSETS}/_sdk`)) {
      expect(name).toMatch(/(\.(js|mjs|css|woff2|map)|\/LICENSE|\/NOTICE)$/);
    }
  });

  it("are exactly the files the Worker lists", async () => {
    expect([...SDK_FILES].sort()).toEqual((await files(`${ASSETS}/_sdk`)).map((name) => `/_sdk/${name}`));
  });

  it("come with a NOTICE naming the package, version, integrity, source and licence", async () => {
    const lock = JSON.parse(await readFile(path("../../../package-lock.json"), "utf8"));
    const notice = await readFile(`${vendored}/NOTICE`, "utf8");
    for (const part of ["@ui-sdk/web", VERSION, lock.packages["node_modules/@ui-sdk/web"].integrity, "https://registry.npmjs.org/@ui-sdk/web/-/", "Apache-2.0"]) {
      expect(notice).toContain(part);
    }
    expect(await readFile(`${vendored}/LICENSE`, "utf8")).toContain("Apache License");
  });
});

describe("/_sdk/ serving", () => {
  it("answers every listed file with its bytes and exactly the _headers set, without a redirect", async () => {
    for (const file of SDK_FILES) {
      const response = await send(workers.urls.view, "GET", file);
      expect(response.status, file).toBe(200);
      expect(response.body.equals(await readFile(ASSETS + file)), file).toBe(true);
      const own = Object.fromEntries(Object.entries(response.headers).filter(([name]) => !ASSET_OWN.includes(name)));
      expect(own, file).toEqual(SDK_HEADERS);
    }
  }, 60_000);

  it.each([
    [".js", "browser/web.js", "text/javascript; charset=utf-8"],
    [".css", "browser/web.css", "text/css; charset=utf-8"],
  ])("serves %s with its media type", async (_ext, name, type) => {
    expect((await send(workers.urls.view, "GET", `${SDK}/${name}`)).headers["content-type"]).toBe(type);
  });

  // Script and styles must never come out as a document type.
  it("serves no file as HTML, SVG or XML", async () => {
    for (const file of SDK_FILES) {
      const type = (await send(workers.urls.view, "HEAD", file)).headers["content-type"] ?? "";
      expect(type, file).not.toMatch(/html|svg|xml/i);
    }
  }, 60_000);

  it("answers HEAD with the same headers and no body", async () => {
    const response = await send(workers.urls.view, "HEAD", FILE);
    expect(response.status).toBe(200);
    expect(response.body).toHaveLength(0);
    expect(response.headers).toMatchObject(SDK_HEADERS);
  });

  it("ignores a query and does not honour conditional or range requests", async () => {
    const etag = (await send(workers.urls.view, "GET", FILE)).headers.etag;
    for (const [target, headers] of [[`${FILE}?v=1`, {}], [FILE, { "If-None-Match": etag }], [FILE, { Range: "bytes=0-1" }]]) {
      const response = await send(workers.urls.view, "GET", target, headers);
      expect(response.status).toBe(200);
      expect(response.headers).toMatchObject(SDK_HEADERS);
    }
  });

  const swap = (from, to) => FILE.replace(from, to);
  it.each([
    ["/_sdk/"],
    ["/_sdk"],
    [SDK],
    [`${SDK}/`],
    [`${SDK}/browser`],
    [`${SDK}/browser/`],
    [`${SDK}/browser/index.html`],
    ["/_sdk/index.html"],
    [`${FILE}/`],
    [`${SDK}/browser/unknown.js`],
    [`${SDK}/package.json`],
    ["/_sdk/@ui-sdk/web@0.1.0-beta.24/browser/web.js"],
    ["/_sdk/@ui-sdk/web/browser/web.js"],
    ["/_headers"],
    ["/_redirects"],
    // The encodings asset serving would answer with a 307.
    [encoded(FILE)],
    [swap("@ui-sdk", "%40ui-sdk")],
    [swap("web@", "web%40")],
    [swap("web.js", "%77eb.js")],
    [swap("web.js", "web%2Ejs")],
    [swap("/_sdk", "//_sdk")],
    [swap("/_sdk/", "/_sdk//")],
    [swap("/browser/", "/browser//")],
    [swap("/_sdk", "/%5Fsdk")],
    [swap("/_sdk", "/%5fsdk")],
    [swap("/browser/", "%2Fbrowser/")],
    [swap("/browser/", "/browser%2f")],
    [swap("/browser/", "/browser%5C")],
    [swap("/_sdk", "/_SDK")],
    [swap("web.js", "WEB.js")],
    [`${FILE}%00`],
    [`${FILE};x`],
  ])("answers %s with the viewer's 404: no redirect, no file", async (target) => {
    for (const method of ["GET", "HEAD"]) {
      const response = await send(workers.urls.view, method, target);
      isViewer404(response, `${method} ${target}`);
      expect(response.body.toString(), target).toBe(method === "HEAD" ? "" : "Not found\n");
    }
  });

  it.each(["POST", "PUT", "DELETE", "OPTIONS"])("answers %s on a file with 405 and the viewer's headers", async (method) => {
    const response = await send(workers.urls.view, method, FILE, { "Access-Control-Request-Method": "GET", Origin: "null" });
    expect(response.status).toBe(405);
    expect(response.headers["content-security-policy"]).toContain(VIEW_CSP_START);
    expect(Object.keys(response.headers).filter((h) => h.startsWith("access-control-"))).toEqual([]);
  });

  // The runtime's URL parser resolves dot segments and backslashes before the
  // Worker runs, so these arrive as the listed path itself and cannot be told
  // apart from it. Pinned so that a change is noticed.
  it.each([
    swap("/browser/", "/browser/x/../"),
    swap("/browser/", "/browser/x/%2e%2e/"),
    swap("/browser/", "/./browser/"),
    swap("/browser/", "\\browser\\"),
    "/a/.." + FILE,
  ])("serves %s as the file itself, with its headers and no redirect", async (target) => {
    const response = await send(workers.urls.view, "GET", target);
    expect(response.status).toBe(200);
    expect(response.headers.location).toBeUndefined();
    expect(response.headers).toMatchObject(SDK_HEADERS);
    expect(response.body.equals(await readFile(ASSETS + FILE))).toBe(true);
  });

  it("sends ACAO on /_sdk/ files only", async () => {
    const link = await workers.publish("<p>x</p>");
    for (const target of [`/a/${link}`, "/a/x", "/", "/robots.txt", "/_sdk/x.js"]) {
      const response = await send(workers.urls.view, "GET", target, { Origin: "null" });
      expect(response.headers["access-control-allow-origin"], target).toBeUndefined();
    }
  });
});

// The pass-through is the only response without the viewer's headers, so what it
// asks asset serving for, and what it lets back, are checked directly.
describe("the asset pass-through", () => {
  async function call(url, { method = "GET", asset = () => new Response("file"), headers } = {}) {
    const requests = [];
    const env = {
      ARTIFACT_ORIGIN: VIEW_ORIGIN,
      API: { resolve: async () => null },
      ASSETS: {
        fetch: async (request) => {
          requests.push(request);
          return asset(request);
        },
      },
    };
    const response = await viewer.fetch(new Request(VIEW_ORIGIN + url, { method, headers }), env);
    return { response, requests };
  }

  it("asks for the canonical encoding of a listed path, passing nothing else on", async () => {
    const { requests } = await call(`${FILE}?q=1`, { headers: { Authorization: "Bearer x", Range: "bytes=0-1", "If-None-Match": "*" } });
    expect(requests.map((r) => [r.method, r.url])).toEqual([[
      "GET",
      `${VIEW_ORIGIN}/_sdk/%40ui-sdk/web%400.1.0-beta.23/browser/web.js`,
    ]]);
    expect([...requests[0].headers]).toEqual([]);
  });

  it.each([
    "/_sdk/x.js",
    "/_sdk/",
    `${SDK}/browser`,
    `${SDK}/browser/web.j`,
    `${FILE}x`,
    `${FILE}/`,
    `/x${FILE}`,
    `/a${FILE}`,
    encoded(FILE),
    FILE.replace("web.js", "%77eb.js"),
    FILE.replace("web.js", "WEB.JS"),
    FILE.replace("/_sdk", "//_sdk"),
    "/_headers",
    "/",
    "/a/x",
  ])("never reaches asset serving for %s", async (url) => {
    const { response, requests } = await call(url);
    expect(requests).toEqual([]);
    expect(response.headers.get("content-security-policy")).toContain(VIEW_CSP_START);
  });

  it("never reaches asset serving for a method other than GET and HEAD", async () => {
    for (const method of ["POST", "PUT", "PATCH", "DELETE", "OPTIONS"]) {
      const { response, requests } = await call(FILE, { method });
      expect(requests).toEqual([]);
      expect(response.status).toBe(405);
    }
  });

  it.each([201, 204, 206, 301, 302, 304, 307, 308, 404, 500])("turns an asset %s into the viewer's 404", async (status) => {
    const asset = () => new Response(null, { status, headers: { Location: "/elsewhere", "Access-Control-Allow-Origin": "*" } });
    const { response } = await call(FILE, { asset });
    expect(response.status).toBe(404);
    expect(response.headers.get("location")).toBeNull();
    expect(response.headers.get("access-control-allow-origin")).toBeNull();
    expect(response.headers.get("content-security-policy")).toContain(VIEW_CSP_START);
  });

  it("turns a failing asset fetch into the fixed 500 with the viewer's headers", async () => {
    const { response } = await call(FILE, {
      asset: () => {
        throw new Error("boom");
      },
    });
    expect(response.status).toBe(500);
    expect(await response.text()).toBe("Internal error\n");
    expect(response.headers.get("content-security-policy")).toContain(VIEW_CSP_START);
  });
});

describe("publishing refuses SDK versions that are not served (HTTP and MCP)", () => {
  const auth = { Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" };
  const http = async (html) => {
    const response = await fetch(`${workers.urls.api}/v1/artifacts`, { method: "POST", headers: auth, body: JSON.stringify({ title: "sdk", html }) });
    return { status: response.status, body: await response.json() };
  };
  const mcp = async (html) => {
    const params = { name: "publish_artifact", arguments: { title: "sdk", html } };
    const response = await fetch(`${workers.urls.api}/mcp`, {
      method: "POST",
      headers: { ...auth, Accept: "application/json, text/event-stream" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params }),
    });
    const text = await response.text();
    return JSON.parse(text.startsWith("{") ? text : /^data: (.*)$/m.exec(text)[1]).result;
  };
  const script = (src) => `<!doctype html><script type="module" src="${src}"></script>`;
  const supported = "the only supported one is @ui-sdk/web@0.1.0-beta.23";

  it.each([
    ["an unserved version by /_sdk/ path", "/_sdk/@ui-sdk/web@0.1.0-beta.24/browser/web.js"],
    ["an unserved version by jsDelivr URL", "https://cdn.jsdelivr.net/npm/@ui-sdk/web@0.1.0-beta.24/browser/web.js"],
  ])("rejects %s on both", async (_name, src) => {
    const overHttp = await http(script(src));
    expect(overHttp.status).toBe(400);
    expect(overHttp.body.error.code).toBe("invalid_request");
    expect(overHttp.body.error.message).toContain(supported);
    const overMcp = await mcp(script(src));
    expect(overMcp.isError).toBe(true);
    expect(overMcp.structuredContent.error).toEqual(overHttp.body.error);
  });

  it.each([
    ["the served version by relative path", FILE],
    ["the served version by absolute path", VIEW_ORIGIN + FILE],
  ])("accepts %s on both", async (_name, src) => {
    expect((await http(script(src))).status).toBe(201);
    expect((await mcp(script(src))).isError).toBe(false);
  });

  const CDN = "https://cdn.jsdelivr.net/npm/";
  it.each([
    ["another version", "/_sdk/@ui-sdk/web@0.0.1/browser/web.js"],
    ["latest", `${CDN}@ui-sdk/web@latest/browser/web.js`],
    ["a dist-tag", `${CDN}@ui-sdk/web@beta`],
    ["a caret range", `${CDN}@ui-sdk/web@^0.1.0-beta.23/browser/web.js`],
    ["a partial version", `${CDN}@ui-sdk/web@0/browser/web.js`],
    ["a longer version", `${CDN}@ui-sdk/web@0.1.0-beta.230/browser/web.js`],
    ["a suffixed version", `${CDN}@ui-sdk/web@0.1.0-beta.23.1/browser/web.js`],
    ["a build suffix", `${CDN}@ui-sdk/web@0.1.0-beta.23-x/browser/web.js`],
    ["an empty version", `${CDN}@ui-sdk/web@/browser/web.js`],
    ["a version in another case", "/_sdk/@ui-sdk/web@0.1.0-BETA.23/browser/web.js"],
    ["no version on jsDelivr", `${CDN}@ui-sdk/web/browser/web.js`],
    ["no version and no path", "https://esm.sh/@ui-sdk/web"],
    ["no version and a query", "https://esm.sh/@ui-sdk/web?bundle"],
    ["no version under /_sdk/", "/_sdk/@ui-sdk/web/browser/web.js"],
    ["unpkg", "https://unpkg.com/@ui-sdk/web@0.0.1"],
    ["esm.sh", "https://esm.sh/@ui-sdk/web@0.0.1"],
    ["an unheard-of host", "//mirror.example/x/@ui-sdk/web@0.0.1/y.js"],
    ["an upper-case name", `${CDN}@UI-SDK/Web@0.0.1`],
    ["an encoded @", `${CDN}%40ui-sdk/web%400.0.1/browser/web.js`],
    ["an encoded slash", `${CDN}@ui-sdk%2Fweb@0.0.1`],
    ["lower-case escapes of letters", `${CDN}@%75i-sdk/%77eb@0.0.1`],
    ["double encoding", `${CDN}%2540ui-sdk%252Fweb%25400.0.1`],
    ["decimal entities", `${CDN}&#64;ui-sdk&#47;web&#064;0.0.1`],
    ["hex entities", `${CDN}&#x40;ui-sdk&#x2F;web&#x040;0.0.1`],
    ["named entities", `${CDN}&commat;ui-sdk&sol;web&commat;0&period;0.1`],
    ["backslashes", "https:\\\\cdn.jsdelivr.net\\npm\\@ui-sdk\\web@0.0.1"],
    ["a doubled slash", `${CDN}@ui-sdk//web@0.0.1`],
    ["a served and an unserved one", `${FILE}"></script><script src="${CDN}@ui-sdk/web@0.0.1`],
  ])("rejects %s", async (_name, src) => {
    const result = await http(script(src));
    expect(result.status).toBe(400);
    expect(result.body.error.message).toContain(supported);
  });

  it.each([
    ["the package name in prose", "<p>Built with @ui-sdk/web, install @ui-sdk/web today.</p>"],
    ["an import specifier", '<pre>import "@ui-sdk/web/popover"</pre>'],
    ["the version ending a sentence", `<p>Uses @ui-sdk/web@${VERSION}.</p>`],
    ["the version in parentheses", `<p>(@ui-sdk/web@${VERSION}), or '@ui-sdk/web@${VERSION}'</p>`],
    ["an encoded served path", `<script src="${encoded(FILE)}"></script>`],
    ["a JSON-escaped served path", `<script>"${FILE.replaceAll("/", "\\/")}"</script>`],
    ["another package", '<script src="https://cdn.example/npm/@ui-sdk/web-extras@1/x.js"></script>'],
    ["a lone percent sign", "<p>100% sure, &#999999999; and %zz</p>"],
  ])("accepts %s", async (_name, html) => {
    expect((await http(html)).status).toBe(201);
  });
});
