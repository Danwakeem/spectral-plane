// The self-hosted UI SDK (R-0003 §4 and §7 Task C) in local workerd with the real
// asset serving: what is vendored, what /_sdk/ answers, and what publish refuses.
import { readdir, readFile } from "node:fs/promises";
import { request as httpRequest } from "node:http";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SDK_VERSIONS, usesUnservedSdk } from "../../../packages/core/src/sdk.ts";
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
    ["the reviewer's TAB reference", "/_sdk/@ui-sdk/w&#9;eb@0.1.0-beta.24/browser/web.js"],
    ["the reviewer's range", `${CDN}@ui-sdk/web@0.1.0-beta.23%20%7C%7C%200.1.0-beta.24/browser/web.js`],
    ["a literal range", `${CDN}@ui-sdk/web@0.1.0-beta.23 || 0.1.0-beta.24/browser/web.js`],
    ["no slash after the version", `${CDN}@ui-sdk/web@0.1.0-beta.23`],
    ["a query after the version", `${CDN}@ui-sdk/web@0.1.0-beta.23?x=/`],
    ["dot segments to another version", `${FILE}/../../../web@0.0.1/browser/web.js`],
    ["a dot segment in the name", `${CDN}@ui-sdk/./web@0.0.1/x.js`],
    ["a parent segment in the name", `${CDN}@ui-sdk/x/../web@0.0.1/x.js`],
    ["another package under /_sdk/", "/_sdk/@ui-sdk/core@0.1.0-beta.23/x.js"],
    ["a relative _sdk/ path", "_sdk/other/x.js"],
    ["an upper-case _sdk/ path to something else", "/_SDK/Other/x.js"],
    ["encoding deeper than the bound", `/%${"25".repeat(8)}41`],
    ["a served and an unserved one", `${FILE}"></script><script src="${CDN}@ui-sdk/web@0.0.1`],
  ])("rejects %s", async (_name, src) => {
    const result = await http(script(src));
    expect(result.status).toBe(400);
    expect(result.body.error.message).toContain(supported);
  });

  it.each([
    ["the served reference", `<script src="${FILE}"></script>`],
    ["the served version in prose, with its slash", `<p>See @ui-sdk/web@${VERSION}/ for details.</p>`],
    ["a JSON-escaped served path", `<script>"${FILE.replaceAll("/", "\\/")}"</script>`],
    ["a name that only ends in _sdk", '<script src="https://cdn.example/stripe_sdk/x.js"></script>'],
    ["_sdk without a path", "<p>the _sdk folder</p>"],
    ["a lone percent sign", "<p>100% sure, &#99999999; &#1114112; &bogus; and %zz</p>"],
  ])("accepts %s on both", async (_name, html) => {
    expect((await http(html)).status).toBe(201);
    expect((await mcp(html)).isError).toBe(false);
  });
});

// Each way of writing a character, applied to chosen characters of a reference.
const hex = (c) => c.charCodeAt(0).toString(16).padStart(2, "0");
const percent = (c) => `%${hex(c)}`;
const NAMES = { "@": "&commat;", "/": "&sol;", ".": "&period;", _: "&lowbar;" };
const ENCODINGS = {
  "percent, lower case": percent,
  "percent, upper case": (c) => percent(c).toUpperCase(),
  "double percent": (c) => `%25${hex(c)}`,
  "triple percent": (c) => `%2525${hex(c)}`,
  "decimal reference": (c) => `&#${c.charCodeAt(0)};`,
  "decimal reference, zeros, no semicolon": (c) => `&#000${c.charCodeAt(0)}`,
  "hex reference": (c) => `&#x${hex(c)};`,
  "hex reference, upper case X": (c) => `&#X000${hex(c).toUpperCase()};`,
  "named reference": (c) => NAMES[c] ?? c,
  "reference to a percent sign": (c) => `&percnt;${hex(c)}`,
  "percent-encoded reference": (c) => [...`&#${c.charCodeAt(0)};`].map(percent).join(""),
  "reference to an encoded percent": (c) => `&#37;25${hex(c)}`,
  "literal tab before": (c) => `\t${c}`,
  "literal newline before": (c) => `\n${c}`,
  "CRLF before": (c) => `\r\n${c}`,
  "tab reference before": (c) => `&#9;${c}`,
  "&Tab; before": (c) => `&Tab;${c}`,
  "&NewLine; before": (c) => `&NewLine;${c}`,
  "hex CR reference before": (c) => `&#xd;${c}`,
  "percent-encoded tab before": (c) => `%09${c}`,
  "upper case": (c) => c.toUpperCase(),
};

describe("the publish check reads encoded references", () => {
  const REFERENCES = ["/_sdk/@ui-sdk/web@V/x.js", "https://cdn.jsdelivr.net/npm/@ui-sdk/web@V/x.js"];
  const NAME = /_sdk\/|ui-sdk\/web@/g;
  /** Every variant of a reference with one character of a name, or all of them, rewritten. */
  function variants(reference, encode) {
    const marked = new Set();
    for (const match of reference.matchAll(NAME)) {
      for (let i = match.index; i < match.index + match[0].length; i++) marked.add(i);
    }
    const write = (chosen) => [...reference].map((c, i) => (chosen(i) ? encode(c) : c)).join("");
    return [...[...marked].map((at) => write((i) => i === at)), write((i) => marked.has(i))];
  }

  it.each(Object.keys(ENCODINGS))("%s: refuses another version and a range, wherever it is used", (name) => {
    for (const reference of REFERENCES) {
      for (const bad of ["0.1.0-beta.24", "0.1.0-beta.23 || 0.1.0-beta.24"]) {
        for (const src of variants(reference.replace("V", bad), ENCODINGS[name])) {
          expect(usesUnservedSdk(`<script src="${src}"></script>`), JSON.stringify(src)).toBe(true);
        }
      }
      // The same rewriting of the served reference is accepted: the test can tell.
      // A leading tab or newline inside "_sdk/" is also read as written, which is
      // still the served path once dropped.
      for (const src of variants(reference.replace("V", VERSION), ENCODINGS[name])) {
        if (/[\t\r\n]|%09|&#9;|&Tab;|&NewLine;|&#xd;/.test(src)) continue;
        // "@" with no semicolon before the version's "0" is character 640.
        if (src.includes("&#000640")) continue;
        expect(usesUnservedSdk(`<script src="${src}"></script>`), JSON.stringify(src)).toBe(false);
      }
    }
  });
});

describe("encoded references are refused over HTTP and MCP", () => {
  const auth = { Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" };
  const publish = async (html) => {
    const params = { name: "publish_artifact", arguments: { title: "enc", html } };
    const [http, mcp] = await Promise.all([
      fetch(`${workers.urls.api}/v1/artifacts`, { method: "POST", headers: auth, body: JSON.stringify(params.arguments) }),
      fetch(`${workers.urls.api}/mcp`, {
        method: "POST",
        headers: { ...auth, Accept: "application/json, text/event-stream" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params }),
      }),
    ]);
    const text = await mcp.text();
    const result = JSON.parse(text.startsWith("{") ? text : /^data: (.*)$/m.exec(text)[1]).result;
    return [http.status, result.isError];
  };
  const whole = (encode) => "/_sdk/@ui-sdk/web@0.1.0-beta.24/x.js".replace(/[_@/.w]/g, encode);
  const mixed = [...Object.values(ENCODINGS)];

  it.each([
    ...Object.entries(ENCODINGS).map(([name, encode]) => [name, whole(encode)]),
    ["all of them mixed", [..."/_sdk/@ui-sdk/web@0.1.0-beta.24/x.js"].map((c, i) => mixed[i % mixed.length](c)).join("")],
    ["double references", "/_sdk/&amp;#64;ui-sdk/web@0.1.0-beta.24/x.js"],
  ])("%s", async (_name, src) => {
    expect(await publish(`<script src="${src}"></script>`)).toEqual([400, true]);
  });
});

// Dot segments, judged against the real WHATWG URL parser: what a browser would
// fetch for a src decides whether it must be refused.
describe("dot segments after any segment content", () => {
  const BAD = "0.1.0-beta.24";
  const REVIEWER = [
    `/_sdk/@ui-sdk/web@${VERSION}/x y/../../web@${BAD}/browser/web.js`,
    `https://cdn.jsdelivr.net/npm/@ui-sdk/x y/../web@${BAD}/browser/web.js`,
  ];
  const CONTENT = {
    "a space": "x y",
    "a tab": "x\ty",
    "a double quote": 'x"y',
    "a single quote": "x'y",
    "<": "x<y",
    ">": "x>y",
    "a backtick": "x`y",
    "%20": "x%20y",
    "an encoded slash": "x%2Fy",
    "an encoded ?": "x%3Fy",
    "an encoded #": "x%23y",
    "a quote reference": "x&quot;y",
  };
  const variants = Object.entries(CONTENT).flatMap(([name, segment]) =>
    REVIEWER.map((src, i) => [`${name}, input ${i + 1}`, src.replace("x y", segment)]),
  );
  const attribute = (src) => `<script src=${src.includes('"') ? `'${src}'` : `"${src}"`}></script>`;

  it.each([...REVIEWER.map((src, i) => [`reviewer input ${i + 1}`, src]), ...variants])(
    "refuses %s over HTTP and MCP",
    async (_name, src) => {
      const auth = { Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" };
      const args = { title: "dots", html: attribute(src) };
      const http = await fetch(`${workers.urls.api}/v1/artifacts`, { method: "POST", headers: auth, body: JSON.stringify(args) });
      const mcp = await fetch(`${workers.urls.api}/mcp`, {
        method: "POST",
        headers: { ...auth, Accept: "application/json, text/event-stream" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "publish_artifact", arguments: args } }),
      });
      const text = await mcp.text();
      expect(http.status).toBe(400);
      expect(JSON.parse(text.startsWith("{") ? text : /^data: (.*)$/m.exec(text)[1]).result.isError).toBe(true);
    },
  );

  it.each([
    ["a later .. that would remove the reference again", `${attribute(REVIEWER[1])}<p>/../../../../../..</p>`],
    ["the same inside one URL", attribute(`${REVIEWER[1]}/../../../..`)],
    ["encoded dots", attribute(`/npm/@ui-sdk/x y/.%2E/web@${BAD}/a.js`)],
    ["referenced dots", attribute(`/npm/@ui-sdk/x y/&period;&#46;/web@${BAD}/a.js`)],
    ["backslashes", attribute(`https://cdn.example/npm/@ui-sdk\\x y\\..\\web@${BAD}\\a.js`)],
    ["dots only a decoding server would see", attribute(`/npm/@ui-sdk/x%2F..%2Fweb@${BAD}/a.js`)],
    ["leaving the package but not /_sdk/", attribute(`/_sdk/@ui-sdk/web@${VERSION}/a b/../../../other.js`)],
    ["an empty segment removed", attribute(`/npm/@ui-sdk/x//../../web@${BAD}/a.js`)],
    ["a query before it", `<a href="?q">q</a>${attribute(REVIEWER[1])}`],
  ])("refuses %s", (_name, html) => {
    expect(usesUnservedSdk(html)).toBe(true);
  });

  it("accepts the served version reached through dot segments, and unrelated ones", () => {
    for (const src of [`/_sdk/@ui-sdk/web@${VERSION}/x y/../browser/web.js`, "../a b/../c.js", "/a/..?next=../.."]) {
      expect(usesUnservedSdk(attribute(src)), src).toBe(false);
    }
  });

  // Cost must stay linear in the document: a long segment before many short ones.
  it("judges a 1 MiB document built to repeat work in a few seconds", () => {
    const html = `${"b".repeat(500_000)}/${"x/../".repeat(100_000)}`;
    const started = performance.now();
    expect(usesUnservedSdk(html)).toBe(false);
    expect(performance.now() - started).toBeLessThan(10_000);
  }, 120_000);

  // Seeded, so that a failure repeats.
  it("refuses every generated path the URL parser resolves to another version", () => {
    let seed = 19;
    const pick = (list) => list[(seed = (seed * 48271) % 2147483647) % list.length];
    const SEGMENTS = ["@ui-sdk", "_sdk", `web@${BAD}`, "web", "a b", 'q"', "<", "`", "%20", "a%2Fb", "%3F", "", ".", "%2e", "..", "..", "%2E.", ".%2e"];
    const target = /ui-sdk\/web(?!@0\.1\.0-beta\.23\/)/;
    let bad = 0;
    for (let i = 0; i < 40_000; i++) {
      const parts = Array.from({ length: 1 + pick([1, 2, 3, 4, 5, 6, 7]) }, () => pick(SEGMENTS));
      const src = `/npm/${parts.join(pick(["/", "/", "\\"]))}/f.js`;
      const fetched = decodeURIComponent(new URL(src, VIEW_ORIGIN).pathname).replace(/\/{2,}/g, "/");
      if (!target.test(fetched)) continue;
      bad++;
      expect(usesUnservedSdk(attribute(src)), src).toBe(true);
    }
    expect(bad).toBeGreaterThan(500);
  });
});
