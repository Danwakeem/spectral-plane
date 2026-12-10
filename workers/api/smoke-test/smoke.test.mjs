// scripts/smoke (the deploy.yml smoke step) against the real code of both Workers
// in local workerd, and against the same Workers with deliberately broken responses.
import { execFile } from "node:child_process";
import { chmod, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SDK_VERSIONS } from "../../../packages/core/src/sdk.ts";
import { KEY, startWorkers, VERSION } from "../../view/test/workers.mjs";

const path = (p) => fileURLToPath(new URL(p, import.meta.url));
let workers;

beforeAll(async () => {
  // The origins the deployed configs name: smoke requires links and the CSP to name them.
  workers = await startWorkers({ outbound: posthog(() => false), production: true });
});
afterAll(() => workers?.dispose());

/** Stands in for PostHog: `enabled(distinctId)` decides spectral-example, `revise` spectral-revise, `images` spectral-preview-images. */
function posthog(enabled, seen = [], revise = () => true, images = () => true) {
  return async (request) => {
    const body = await request.json();
    seen.push({ url: request.url, headers: [...request.headers.keys()].sort(), body });
    return Response.json({
      flags: {
        "spectral-example": { enabled: enabled(body.distinct_id) },
        "spectral-revise": { enabled: revise(body.distinct_id) },
        "spectral-preview-images": { enabled: images(body.distinct_id) },
      },
      errorsWhileComputingFlags: false,
    });
  };
}

async function withWorker(outbound, run) {
  const instance = await startWorkers({ outbound, production: true });
  try {
    return await run(instance.urls);
  } finally {
    await instance.dispose();
  }
}

function smoke(urls, env = {}) {
  return new Promise((resolve) => {
    execFile(
      "bash",
      [path("../../../scripts/smoke")],
      {
        env: {
          PATH: process.env.PATH,
          TMPDIR: process.env.TMPDIR,
          E2E_PUBLISH_KEY: KEY,
          SMOKE_LOCAL_URL: urls.api,
          SMOKE_LOCAL_VIEW_URL: urls.view,
          SMOKE_LOCAL_VERSION: VERSION,
          SMOKE_RETRY_SECONDS: "0",
          // The largest-image step runs at its real size in one test only (CI time).
          SMOKE_LOCAL_IMAGE_BYTES: "64",
          ...env,
        },
      },
      (error, stdout, stderr) => resolve({ code: error ? error.code : 0, output: stdout + stderr }),
    );
  });
}

/**
 * Passes requests on to one Worker, letting `mutate` alter each response.
 * A request `answer` gives a reply to never reaches the Worker.
 */
async function proxy(target, mutate, answer = () => undefined) {
  const drop = ["host", "connection", "content-length", "transfer-encoding", "keep-alive"];
  const keep = (entries) => Object.fromEntries(entries.filter(([name]) => !drop.includes(name)));
  const server = createServer(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const own = answer(request, Buffer.concat(chunks).toString());
    if (own?.drop) return request.socket.destroy();
    if (own) return response.writeHead(own.status, own.headers).end(own.body);
    const upstream = await fetch(target + request.url, {
      method: request.method,
      headers: keep(Object.entries(request.headers)),
      body: chunks.length ? Buffer.concat(chunks) : undefined,
    });
    // An image is bytes, one per character, so that it passes through unchanged.
    const encoding = upstream.headers.get("content-type")?.startsWith("image/") ? "latin1" : "utf8";
    const body = Buffer.from(await upstream.arrayBuffer()).toString(encoding);
    const reply = { status: upstream.status, headers: keep([...upstream.headers]), body };
    await mutate(reply, request);
    // `wire` replaces the whole response, byte for byte: Node refuses to write a malformed header.
    if (reply.wire) return request.socket.end(reply.wire, encoding);
    response.writeHead(reply.status, reply.headers).end(reply.body, encoding);
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { url: `http://127.0.0.1:${server.address().port}`, server };
}

/** Runs smoke through proxies that alter API (`api`) and viewer (`view`) responses. */
async function smokeAgainst({ api = () => {}, view = () => {}, answer }, env = {}) {
  const proxies = { api: await proxy(workers.urls.api, api, answer), view: await proxy(workers.urls.view, view) };
  try {
    return await smoke({ api: proxies.api.url, view: proxies.view.url }, env);
  } finally {
    for (const { server } of Object.values(proxies)) server.close();
  }
}

const OTHER_VERSION = "99999999-8888-4777-8666-555555555555";

const NO_SECRETS = [/\/a\/[0-9a-z]{26}/, /\/i\/[0-9a-z]{26}/, new RegExp(KEY)];

const SECURITY = [
  "content-security-policy",
  "referrer-policy",
  "x-content-type-options",
  "x-robots-tag",
  "cache-control",
  "cross-origin-opener-policy",
  "permissions-policy",
];
const unknown = (request) => request.url === `/a/${"0".repeat(26)}`;
// The origin smoke requires, and the one the Workers had before Task D.
const ORIGIN = "https://speck.page";
const OLD_ORIGIN = "https://spectral-view.spectral-plane.workers.dev";

async function expectFailure(mutations, message, env) {
  const { code, output } = await smokeAgainst(mutations, env);
  expect(output).toContain(message);
  expect(output).not.toContain("smoke: PASS");
  expect(code).toBe(1);
  for (const secret of NO_SECRETS) expect(output).not.toMatch(secret);
}

describe("scripts/smoke", () => {
  it.concurrent("passes against both Workers and prints no view URL or key", async () => {
    const { code, output } = await smoke(workers.urls);
    expect(output.split("\n").filter((line) => line.startsWith("smoke: ok: view "))).toEqual([
      "smoke: ok: view HTTP publish: 200, published bytes, header set",
      "smoke: ok: view as a browser: 200, published bytes, header set",
      "smoke: ok: view MCP publish: 200, published bytes, header set",
      "smoke: ok: view HEAD: 200, header set",
      "smoke: ok: view unknown link: 404, header set",
    ]);
    expect(output.split("\n").filter((line) => line.startsWith("smoke: ok: sdk "))).toEqual([
      "smoke: ok: sdk file: 200, vendored bytes, _headers set",
      "smoke: ok: sdk encoded path: 404, header set, no redirect",
      "smoke: ok: sdk unknown file: 404, header set, no redirect",
    ]);
    expect(output).toContain("smoke: ok: robots.txt: preview bots may fetch /a/ and /i/, others nothing");
    expect(output).toContain("smoke: PASS");
    expect(code).toBe(0);
    for (const secret of NO_SECRETS) expect(output).not.toMatch(secret);
  });

  const robots = (q) => q.url === "/robots.txt";
  it.concurrent.each([
    ["the robots.txt from before preview bots", () => "User-agent: *\nDisallow: /\n"],
    ["a preview bot allowed everywhere", (body) => body.replace("Allow: /a/", "Allow: /")],
    ["images allowed to everyone", (body) => body.replace("User-agent: *\nDisallow: /", "User-agent: *\nAllow: /i/\nDisallow: /")],
    ["the previous rules with a line more", (body) => body.replace("Allow: /i/\n", "") + "\n"],
    ["everyone allowed", (body) => body.replace("User-agent: *\nDisallow: /", "User-agent: *\nDisallow:")],
    ["a preview bot missing", (body) => body.replace("User-agent: Discordbot\n", "")],
  ])("fails on %s", async (_name, change) => {
    await expectFailure(
      { view: (r, q) => robots(q) && (r.body = change(r.body)) },
      "robots.txt: body differs from the expected rules",
    );
  });

  it.concurrent.each([
    ["an ACAO header", (r) => (r.headers["access-control-allow-origin"] = "*"), "forbidden header"],
    ["another Access-Control header", (r) => (r.headers["Access-Control-Allow-Credentials"] = "true"), "forbidden header"],
    ["a cookie", (r) => (r.headers["set-cookie"] = "a=1"), "forbidden header"],
    ["a Browser Integrity Check block", (r) => Object.assign(r, { status: 403, body: "error code: 1010" }), "(error code: 1010)"],
    ["publishing without a key", (r, q) => !q.headers.authorization && q.method === "POST" && q.url === "/v1/artifacts" && Object.assign(r, { status: 201 }), "without a key: status 201"],
    ["MCP publishing without a key", (r, q) => !q.headers.authorization && q.url === "/mcp" && (r.body = '{"result":{"isError":false}}'), "MCP publish without a key"],
    ["a view URL in metadata", (r, q) => q.method === "GET" && q.url.startsWith("/v1/artifacts/") && (r.body = r.body.replace("{", '{"viewUrl":"x",')), "no view URL"],
    ["a publish error", (r, q) => q.url === "/v1/artifacts" && q.headers.authorization && (r.status = 500), "HTTP publish: status 500"],
    ["a failing MCP tool", (r, q) => q.url === "/mcp" && q.headers.authorization && (r.body = r.body.replace('"isError":false', '"isError":true')), "MCP publish_artifact"],
    ["a placeholder Worker", (r) => (r.body = "Hello World"), "API version: unexpected response body"],
    ["links on the old workers.dev viewer", (r) => (r.body = r.body.replaceAll(ORIGIN, OLD_ORIGIN)), "HTTP publish: unexpected response body"],
    ["HTTP links on the old viewer only", (r, q) => q.url === "/v1/artifacts" && q.headers.authorization && (r.body = r.body.replaceAll(ORIGIN, OLD_ORIGIN)), "HTTP publish: unexpected response body"],
    ["MCP links on the old viewer only", (r, q) => q.url === "/mcp" && q.headers.authorization && (r.body = r.body.replaceAll(ORIGIN, OLD_ORIGIN)), "MCP publish_artifact: unexpected response body"],
    ["links on another viewer", (r) => (r.body = r.body.replaceAll(ORIGIN, "https://other.example")), "HTTP publish: unexpected response body"],
    ["links on a look-alike of the origin", (r) => (r.body = r.body.replaceAll(ORIGIN, "https://speck.page.evil.example")), "HTTP publish: unexpected response body"],
    ["links on a sub-domain of the origin", (r) => (r.body = r.body.replaceAll(ORIGIN, "https://www.speck.page")), "HTTP publish: unexpected response body"],
  ])("fails on %s without leaking secrets", async (_name, mutate, message) => {
    await expectFailure({ api: mutate }, message);
  });

  it.concurrent.each([
    ...SECURITY.map((name) => [`no ${name}`, (r) => delete r.headers[name], `header ${name} is missing or differs`]),
    ...SECURITY.map((name) => [`a changed ${name}`, (r) => (r.headers[name] += "x"), `header ${name} is missing or differs`]),
    ["a CSP naming the old workers.dev origin", (r) => (r.headers["content-security-policy"] = r.headers["content-security-policy"].replaceAll(ORIGIN, OLD_ORIGIN)), "viewer ready: header content-security-policy"],
    ["a CSP naming both origins", (r) => (r.headers["content-security-policy"] += ` ${OLD_ORIGIN}/_sdk/`), "header content-security-policy"],
    ["a CSP whose script-src alone names the old origin", (r) => (r.headers["content-security-policy"] = r.headers["content-security-policy"].replace(`script-src 'unsafe-inline' ${ORIGIN}/_sdk/`, `script-src 'unsafe-inline' ${OLD_ORIGIN}/_sdk/`)), "header content-security-policy"],
    ["a weaker CSP", (r) => (r.headers["content-security-policy"] = r.headers["content-security-policy"].replace("connect-src 'none'", "connect-src *")), "header content-security-policy"],
    ["a second Cache-Control line", (r) => (r.headers["cache-control"] = ["no-store", "public"]), "header cache-control"],
    ["an ACAO header", (r) => (r.headers["access-control-allow-origin"] = "*"), "viewer ready: response carries a forbidden header"],
    ["a cookie", (r) => (r.headers["set-cookie"] = "a=1"), "viewer ready: response carries a forbidden header"],
    ["a cookie on the 404 only", (r, q) => unknown(q) && (r.headers["set-cookie"] = "a=1"), "view unknown link: response carries a forbidden header"],
    ["changed bytes", (r, q) => q.method === "GET" && (r.body += " "), "body differs"],
    ["a server error", (r) => (r.status = 500), "viewer ready: status 500"],
    ["the placeholder Worker", (r) => Object.assign(r, { status: 200, headers: {}, body: "Hello World" }), "viewer ready: body differs"],
    ["a HEAD without the headers", (r, q) => q.method === "HEAD" && delete r.headers["referrer-policy"], "view HEAD: header referrer-policy"],
    ["a 404 without the headers", (r, q) => unknown(q) && delete r.headers["x-robots-tag"], "view unknown link: header x-robots-tag"],
    ["an unknown link answering 200", (r, q) => unknown(q) && (r.status = 200), "view unknown link: status 200"],
    ["artifact bytes in the 404", (r, q) => unknown(q) && (r.body = "<p>smoke mcp</p>"), "carries artifact bytes"],
  ])("fails on a viewer with %s without leaking secrets", async (_name, mutate, message) => {
    await expectFailure({ view: mutate }, message);
  });

  // T-0026. Cloudflare's proxy added a script to the page for browser requests
  // only. This stand-in does the same: on an Accept naming text/html, before </body>.
  const BEACON = '<script src="https://static.cloudflareinsights.com/beacon.min.js"></script>';
  const asBrowser = (q) => q.method === "GET" && Boolean(q.headers.accept?.includes("text/html")) && q.url.startsWith("/a/");
  const inject = (r) => (r.body = r.body.replace("</body>", `${BEACON}</body>`));
  const ALTERED = "view as a browser: body differs from the published bytes: the page was altered on the way";

  it.concurrent("fails when only the browser-like request gets an altered page, without printing it", async () => {
    const seen = [];
    const view = (r, q) => {
      if (!asBrowser(q)) return;
      seen.push(q.headers);
      inject(r);
    };
    const { code, output } = await smokeAgainst({ view }, { SMOKE_LOCAL_STALE_SECONDS: "30" });
    expect(output).toContain(`smoke: FAIL: ${ALTERED}`);
    expect(output).toContain("smoke: ok: view HTTP publish:");
    expect(output).not.toContain("smoke: PASS");
    expect(output).not.toContain("cloudflareinsights");
    expect(output).not.toContain("<p>");
    expect(code).toBe(1);
    // Judged at once, and asked the way a browser navigates.
    expect(seen).toHaveLength(1);
    expect(seen[0]["user-agent"]).toMatch(/^Mozilla\/5\.0 .*Chrome\//);
    expect(seen[0]).toMatchObject({ "sec-fetch-dest": "document", "sec-fetch-mode": "navigate", "sec-fetch-site": "none", "sec-fetch-user": "?1" });
  });

  // A deploy takes a moment to reach every request. One gate, before any viewer
  // check, waits for the previous version (right but for Cache-Control: no-store).
  /** Alters the responses to the first `times` matching requests, and counts them all. */
  const first = (times, matches, mutate) => {
    const seen = { count: 0 };
    seen.mutate = async (reply, request) => {
      if (matches(request) && ++seen.count <= times) await mutate(reply);
    };
    return seen;
  };
  const isHttp = (q) => q.method === "POST" && q.url === "/v1/artifacts" && Boolean(q.headers.authorization);
  const isMcp = (q) => q.url === "/mcp" && Boolean(q.headers.authorization);
  const isView = (q) => q.method === "GET" && /^\/a\/(?!0{26})/.test(q.url);
  const oldLink = (r) => (r.body = r.body.replaceAll(ORIGIN, OLD_ORIGIN));
  const oldCache = (r) => (r.headers["cache-control"] = "no-store");
  const BUDGET = { SMOKE_LOCAL_STALE_SECONDS: "30" };
  const SPENT = (seconds) => `smoke: FAIL: viewer ready: no 3 responses in a row with no-transform within the ${seconds} s stale budget`;
  /** Answers viewer response `n` (0-based) as the previous version where `old(n)`, and records each request. */
  const versions = (old) => {
    const seen = [];
    const view = (r, q) => {
      if (old(seen.length)) oldCache(r);
      seen.push({ method: q.method, url: q.url, browser: asBrowser(q) });
    };
    return { seen, view };
  };

  it.concurrent.each([
    ["at once", [], 3],
    ["after two old answers", [0, 1], 5],
    ["only after 3 new answers in a row", [0, 3], 7],
    ["after an old answer that follows two new ones", [2], 6],
  ])("opens the gate %s", async (_name, old, polls) => {
    const { seen, view } = versions((n) => old.includes(n));
    const { code, output } = await smokeAgainst({ view }, BUDGET);
    expect(output).toContain("smoke: ok: viewer ready");
    expect(output).toContain("smoke: PASS");
    expect(code).toBe(0);
    // The gate polls the plain view of the HTTP artifact and nothing else; the
    // first check then asks for it once, and the browser view follows.
    const http = { method: "GET", url: seen[0].url, browser: false };
    expect(seen.slice(0, polls + 1)).toEqual(Array(polls + 1).fill(http));
    expect(seen[polls + 1]).toEqual({ ...http, browser: true });
  });

  it.each([
    ["every answer is old", () => true],
    ["every third answer is old", (n) => n % 3 === 2],
  ])("fails when the budget runs out while %s", async (_name, old) => {
    const { seen, view } = versions(old);
    // The pauses count in the API gate too: its two need 2 of the 5 seconds.
    await expectFailure({ view }, SPENT(5), { SMOKE_LOCAL_STALE_SECONDS: "5", SMOKE_RETRY_SECONDS: "1" });
    expect(seen.length).toBeGreaterThan(1);
    expect(seen.length).toBeLessThan(7);
    expect(new Set(seen.map((q) => q.url)).size).toBe(1);
  }, 30_000);

  const later = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  it.each([
    ["the third new answer arrives after the limit", 8000],
    ["a request does not answer, at the limit and not at curl's own 20 seconds", 25_000],
  ])("fails when %s", async (_name, delay) => {
    let n = 0;
    const view = async () => {
      if (n++ === 2) await later(delay);
    };
    const started = Date.now();
    await expectFailure({ view }, SPENT(5), { SMOKE_LOCAL_STALE_SECONDS: "5" });
    expect(n).toBe(3);
    expect(Date.now() - started).toBeLessThan(20_000);
  }, 60_000);

  // Each is the previous version's answer with one more thing wrong, once.
  it.concurrent.each([
    ["an altered body", (r) => (r.body += " "), "body differs from the published bytes"],
    ["a cookie", (r) => (r.headers["set-cookie"] = "a=1"), "response carries a forbidden header"],
    ["an ACAO header", (r) => (r.headers["access-control-allow-origin"] = "*"), "response carries a forbidden header"],
    ["an SDK-only header", (r) => (r.headers["cross-origin-resource-policy"] = "cross-origin"), "response carries a forbidden header"],
    ["status 503", (r) => (r.status = 503), "status 503, want 200"],
    ["status 404", (r) => (r.status = 404), "status 404, want 200"],
    ["another header missing", (r) => delete r.headers["referrer-policy"], "header referrer-policy is missing or differs"],
  ].flatMap((row) => [0, 2].map((at) => [...row, at])))(
    "does not wait for an old answer with %s (poll %#)",
    async (_name, wrong, message, at) => {
      let n = 0;
      const view = (r) => {
        if (n <= at) oldCache(r);
        if (n++ === at) wrong(r);
      };
      await expectFailure({ view }, `smoke: FAIL: viewer ready: ${message}`, BUDGET);
      expect(n).toBe(at + 1);
    },
  );

  // After the gate every viewer request is asked once. Found by position (the
  // request count test below pins the list), so that one added to smoke is covered.
  const AFTER_GATE = [
    "view HTTP publish",
    "view as a browser",
    "view MCP publish",
    "view HEAD",
    "view unknown link",
    // A gate of its own: 3 answers in a row with the new rules.
    "robots.txt",
    "robots.txt",
    "robots.txt",
    "sdk file",
    "sdk encoded path",
    "sdk unknown file",
    "revise: view the same link",
    "revise: view after restore",
    "take-down: view the link",
    "take-down: view after put-back",
    "image: view",
    "image: view HEAD",
  ];
  const WRONG = [
    ["nothing else wrong", () => {}],
    ["a cookie", (r) => (r.headers["set-cookie"] = "a=1")],
    ["an ACAO header", (r) => (r.headers["access-control-allow-origin"] = "null")],
    ["a Location", (r) => (r.headers.location = "/x")],
    ["status 503", (r) => (r.status = 503)],
    ["another body", (r) => (r.body = "<p>smoke mcp</p>")],
  ];
  /** Spoils viewer response `at` alone: every other one, a repeat included, is healthy. */
  const spoil = (at, wrong) => {
    const seen = { count: 0 };
    seen.view = (r) => {
      if (seen.count++ === at) wrong(r);
    };
    return seen;
  };

  it.concurrent("asks the viewer 3 times for the gate and then once per check", async () => {
    const seen = spoil(-1);
    expect((await smokeAgainst({ view: seen.view })).code).toBe(0);
    // And the largest image, which is read back but not judged.
    expect(seen.count).toBe(3 + AFTER_GATE.length + 1);
  });

  // The take-down and image views are judged by the same functions as the rest, as are the 2nd
  // and 3rd robots.txt answers: one wrong answer each, for CI time.
  const few = (label, i) => /^(take-down|image)/.test(label) || AFTER_GATE.indexOf(label) !== i;
  it.concurrent.each(AFTER_GATE.flatMap((label, i) => (few(label, i) ? WRONG.slice(0, 1) : WRONG).map(([name, wrong]) => [label, name, 3 + i, wrong])))(
    "judges %s once: old Cache-Control with %s fails",
    async (label, _name, at, wrong) => {
      const seen = spoil(at, (r) => (oldCache(r), wrong(r)));
      await expectFailure({ view: seen.view }, `smoke: FAIL: ${label}: `, BUDGET);
      expect(seen.count).toBe(at + 1);
    },
  );

  // Review round 1: each of these passed, because the bad answer was retried away.
  it.concurrent.each([
    ["an unknown link with artifact bytes", unknown, (r) => (r.body = "<p>smoke mcp</p>"), "view unknown link"],
    ["a missing SDK path with ACAO", (q) => q.url === "/_sdk/unknown.js", (r) => (r.headers["access-control-allow-origin"] = "*"), "sdk unknown file"],
    ["a missing SDK path with a Location", (q) => q.url === "/_sdk/unknown.js", (r) => (r.headers.location = "/x"), "sdk unknown file"],
    ["an encoded SDK path with ACAO", (q) => q.url.startsWith("/_sdk/%40"), (r) => (r.headers["access-control-allow-origin"] = "*"), "sdk encoded path"],
  ])("fails on %s and the old Cache-Control, although the next answer is healthy", async (_name, matches, wrong, label) => {
    const seen = first(1, matches, (r) => (oldCache(r), wrong(r)));
    await expectFailure({ view: seen.mutate }, `smoke: FAIL: ${label}: `, BUDGET);
    expect(seen.count).toBe(1);
  });

  const json = (change) => (r) => {
    const event = r.body.startsWith("{") ? null : r.body.match(/^data: (\{.*\})$/m)[1];
    const document = JSON.parse(event ?? r.body);
    change(document);
    r.body = event ? r.body.replace(event, () => JSON.stringify(document)) : JSON.stringify(document);
  };
  const oldBut = (change) => (r) => {
    oldLink(r);
    json(change)(r);
  };
  const onThirdHost = (r) => (r.body = r.body.replaceAll(ORIGIN, "https://third.example"));
  const HTTP_BODY = "HTTP publish: unexpected response body";
  const MCP_BODY = "MCP publish_artifact: unexpected response body";
  const VIEW_CSP = "viewer ready: header content-security-policy";
  const VIEW_CACHE = "viewer ready: header cache-control";
  // Each is judged on the first answer, although there is a budget to wait in.
  // The next answer would be healthy, so a retry would pass the smoke.
  it.concurrent.each([
    ["HTTP 201 with invalid JSON", isHttp, (r) => (r.body = "{"), HTTP_BODY],
    ["HTTP 201 with a stale link and trailing junk", isHttp, (r) => (oldLink(r), (r.body += "x")), HTTP_BODY],
    ["HTTP 201 with two stale documents", isHttp, (r) => (oldLink(r), (r.body += r.body)), HTTP_BODY],
    ["HTTP 201 with a stale link and another version", isHttp, oldBut((d) => (d.version = 2)), HTTP_BODY],
    ["HTTP 201 with a stale link and no artifactId", isHttp, oldBut((d) => delete d.artifactId), HTTP_BODY],
    ["HTTP 201 with a short link on the old host", isHttp, oldBut((d) => (d.viewUrl = d.viewUrl.slice(0, -1))), HTTP_BODY],
    ["HTTP 200 with a stale link", isHttp, (r) => (oldLink(r), (r.status = 200)), "HTTP publish: status 200"],
    ["an HTTP 503", isHttp, (r) => (r.status = 503), "HTTP publish: status 503"],
    ["an HTTP link on a third host", isHttp, onThirdHost, HTTP_BODY],
    ["an MCP tool error", isMcp, (r) => (r.body = '{"jsonrpc":"2.0","id":1,"result":{"isError":true}}'), MCP_BODY],
    ["an MCP JSON-RPC error", isMcp, (r) => (r.body = '{"jsonrpc":"2.0","id":1,"error":{"code":-32603}}'), MCP_BODY],
    ["an MCP tool error carrying a stale link", isMcp, oldBut((d) => (d.result.isError = true)), MCP_BODY],
    ["a JSON-RPC error beside a stale result", isMcp, oldBut((d) => (d.error = { code: 1 })), MCP_BODY],
    ["a stale MCP result of another version", isMcp, oldBut((d) => (d.result.structuredContent.version = 2)), MCP_BODY],
    ["an MCP link on a third host", isMcp, onThirdHost, MCP_BODY],
    ["a view 500", isView, (r) => (r.status = 500), "viewer ready: status 500"],
    ["a view 404", isView, (r) => (r.status = 404), "viewer ready: status 404"],
    ["a link on the old host", isHttp, oldLink, HTTP_BODY],
    ["the old Cache-Control with other bytes", isView, (r) => (oldCache(r), (r.body += " ")), "viewer ready: body differs"],
    ["the old Cache-Control with another header missing", isView, (r) => (oldCache(r), delete r.headers["referrer-policy"]), "viewer ready: header referrer-policy"],
    ["the old Cache-Control with a weakened CSP", isView, (r) => (oldCache(r), (r.headers["content-security-policy"] += "; x")), VIEW_CSP],
    ["the old Cache-Control on another status", isView, (r) => (oldCache(r), (r.status = 500)), "viewer ready: status 500"],
    ["no-store dropped", isView, (r) => (r.headers["cache-control"] = "no-transform"), VIEW_CACHE],
    ["a weaker Cache-Control", isView, (r) => (r.headers["cache-control"] = "no-transform, max-age=60"), VIEW_CACHE],
    ["a missing Cache-Control", isView, (r) => delete r.headers["cache-control"], VIEW_CACHE],
    ["a CSP naming a third origin", isView, (r) => (r.headers["content-security-policy"] = r.headers["content-security-policy"].replaceAll(ORIGIN, "https://third.example")), VIEW_CSP],
  ])("does not retry %s", async (_name, matches, mutate, message) => {
    const seen = first(1, matches, mutate);
    await expectFailure({ [matches === isView ? "view" : "api"]: seen.mutate }, `smoke: FAIL: ${message}`, BUDGET);
    expect(seen.count).toBe(1);
  });

  const SDK_FILE = (q) => q.url === "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web.js";
  const ENCODED = (q) => q.url.startsWith("/_sdk/%40");
  const UNKNOWN_SDK = (q) => q.url === "/_sdk/unknown.js";
  const SDK_NAMES = [
    "access-control-allow-origin",
    "cross-origin-resource-policy",
    "content-security-policy",
    "cache-control",
    "x-content-type-options",
  ];
  const only = (matches, mutate) => (r, q) => matches(q) && mutate(r);
  it.concurrent.each([
    ...SDK_NAMES.map((name) => [`no ${name}`, only(SDK_FILE, (r) => delete r.headers[name]), `sdk file: header ${name} is missing or differs`]),
    ...SDK_NAMES.map((name) => [`a changed ${name}`, only(SDK_FILE, (r) => (r.headers[name] += "x")), `sdk file: header ${name} is missing or differs`]),
    ["a second CORS header", only(SDK_FILE, (r) => (r.headers["access-control-allow-credentials"] = "true")), "sdk file: response carries a forbidden header"],
    ["a cookie", only(SDK_FILE, (r) => (r.headers["set-cookie"] = "a=1")), "sdk file: response carries a forbidden header"],
    ["a Location header", only(SDK_FILE, (r) => (r.headers.location = "/x")), "sdk file: has a Location header"],
    ["changed bytes", only(SDK_FILE, (r) => (r.body += " ")), "sdk file: body differs from the vendored file"],
    ["a redirect", only(SDK_FILE, (r) => Object.assign(r, { status: 307 })), "sdk file: status 307"],
    ["a missing file", only(SDK_FILE, (r) => Object.assign(r, { status: 404 })), "sdk file: status 404"],
    ["a redirecting encoded path", only(ENCODED, (r) => Object.assign(r, { status: 307 })), "sdk encoded path: status 307"],
    ["an encoded path that serves", only(ENCODED, (r) => Object.assign(r, { status: 200 })), "sdk encoded path: status 200"],
    ["CORS on an unknown file", only(UNKNOWN_SDK, (r) => (r.headers["access-control-allow-origin"] = "*")), "sdk unknown file: response carries a forbidden header"],
    ["a bare 404", only(UNKNOWN_SDK, (r) => delete r.headers["content-security-policy"]), "sdk unknown file: header content-security-policy"],
    ["a 404 with a Location", only(UNKNOWN_SDK, (r) => (r.headers.location = "/x")), "sdk unknown file: has a Location header"],
  ])("fails on an SDK response with %s", async (_name, view, message) => {
    await expectFailure({ view }, message);
  });

  it.concurrent("names the SDK version that core and the viewer serve", async () => {
    const source = await readFile(path("../../../scripts/smoke"), "utf8");
    expect(SDK_VERSIONS).toHaveLength(1);
    expect(source.match(/web(@|%40)[0-9][0-9a-z.-]*/g)).toEqual([`web@${SDK_VERSIONS[0]}`, `web%40${SDK_VERSIONS[0]}`]);
  });

  it.concurrent("fails when the two links serve each other's bytes", async () => {
    let first;
    await expectFailure(
      {
        view: (r, q) => {
          first ??= r.body;
          if (q.method === "GET" && r.status === 200) r.body = first;
        },
      },
      "view MCP publish: body differs",
    );
  });

  const API = "https://spectral-api.example-sub.workers.dev";
  const VIEW = "https://spectral-view.example-sub.workers.dev";
  const entry = (worker_name, targets, version_id = VERSION) =>
    JSON.stringify({ type: "deploy", worker_name, targets, version_id });

  // Deployed mode with a stand-in curl: the two public hosts are answered by the
  // local Workers, and every request is logged with its host and whether it carries the key.
  it.concurrent("reaches the viewer at https://speck.page, the API at its workers.dev URL, and sends the key to the API only", async () => {
    const dir = await mkdtemp(`${tmpdir()}/smoke-output.`);
    const file = `${dir}/out.ndjson`;
    // The viewer's workers.dev entry is no longer needed, and is ignored if present.
    await writeFile(file, `${entry("spectral-api", [API])}\n${entry("spectral-view", [VIEW], OTHER_VERSION)}\n`);
    const real = await new Promise((resolve, reject) =>
      execFile("sh", ["-c", "command -v curl"], (error, stdout) => (error ? reject(error) : resolve(stdout.trim()))),
    );
    // The viewer answers once as the previous version: deployed mode must wait it
    // out, although the loopback-only budget override (0 here) is set.
    // So does the API: its first answer to the version gate names an older version.
    const health = [];
    const api = await proxy(workers.urls.api, (reply, request) => {
      if (request.url !== "/healthz") return;
      if (health.push(request.headers.authorization ? "e2e" : "guest") === 1) {
        reply.body = reply.body.replace(VERSION, OTHER_VERSION);
      }
    });
    let views = 0;
    const view = await proxy(workers.urls.view, (reply, request) => {
      if (request.url.startsWith("/a/") && views++ === 0) reply.headers["cache-control"] = "no-store";
    });
    const stub = [
      "#!/bin/sh",
      'url=; for a; do url=$a; done',
      `case $url in`,
      `  ${ORIGIN}*) kind=view; target=${view.url}\${url#${ORIGIN}} ;;`,
      `  ${API}*) kind=api; target=${api.url}\${url#${API}} ;;`,
      `  *) echo "other $url" >>'${dir}/calls'; exit 7 ;;`,
      "esac",
      "auth=no; for a; do case $a in @*) auth=yes ;; esac; done",
      `echo "$kind $auth" >>'${dir}/calls'`,
      "n=$#; i=0; for a; do i=$((i+1)); [ $i -eq $n ] && a=$target; set -- \"$@\" \"$a\"; done; shift $n",
      `exec '${real}' "$@"`,
    ].join("\n");
    await writeFile(`${dir}/curl`, stub);
    await chmod(`${dir}/curl`, 0o755);
    try {
      const { code, output } = await smoke(
        { api: "", view: "" },
        { PATH: `${dir}:${process.env.PATH}`, WRANGLER_OUTPUT_FILE_PATH: file, SMOKE_LOCAL_STALE_SECONDS: "0" },
      );
      expect(output).toContain("smoke: PASS");
      expect(code).toBe(0);
      const calls = (await readFile(`${dir}/calls`, "utf8")).trim().split("\n");
      expect(calls.filter((call) => call.startsWith("other"))).toEqual([]);
      expect(calls.filter((call) => call.startsWith("view")).length).toBeGreaterThan(5);
      expect(calls.filter((call) => call.startsWith("view") && call !== "view no")).toEqual([]);
      expect(calls.filter((call) => call === "api yes").length).toBeGreaterThan(3);
      expect(views).toBe(13); // the gate (one old answer, then 3), seven checks and the two take-down views
      expect(health).toEqual(["e2e", "e2e", "e2e", "e2e", "guest"]); // one old answer, 3 new, and the guest
    } finally {
      api.server.close();
      view.server.close();
      await rm(dir, { recursive: true });
    }
  });

  const apiEntry = (version_id) => entry("spectral-api", [API], version_id);
  it.concurrent.each([
    ["no version id", [JSON.stringify({ type: "deploy", worker_name: "spectral-api", targets: [API] })]],
    ["a null version id", [apiEntry(null)]],
    ["a version id that is not one", [apiEntry("latest")]],
    ["two deploys of the API", [apiEntry(VERSION), apiEntry(OTHER_VERSION)]],
  ])("sends nothing anywhere given %s", async (_name, lines) => {
    const dir = await mkdtemp(`${tmpdir()}/smoke-output.`);
    const file = `${dir}/out.ndjson`;
    await writeFile(file, `${lines.join("\n")}\n`);
    await writeFile(`${dir}/curl`, `#!/bin/sh\necho "$@" >>'${dir}/curl-calls'\nexit 7\n`);
    await chmod(`${dir}/curl`, 0o755);
    try {
      const { code, output } = await smoke(
        { api: "", view: "" },
        // The loopback-only override must not stand in for the deploy's own report.
        { PATH: `${dir}:${process.env.PATH}`, WRANGLER_OUTPUT_FILE_PATH: file, SMOKE_LOCAL_VERSION: VERSION },
      );
      expect(code).toBe(1);
      // Two entries for one Worker are first seen as two URLs.
      expect(output).toMatch(/smoke: FAIL: deploy reported no single spectral-api (version id|workers\.dev URL)/);
      await expect(readFile(`${dir}/curl-calls`)).rejects.toThrow("ENOENT");
    } finally {
      await rm(dir, { recursive: true });
    }
  });

  it.concurrent.each([
    ["another API host", ["https://evil.example"], "spectral-api"],
    ["a look-alike API host", [`${API}.evil.example`], "spectral-api"],
    ["no API deploy entry", [], "spectral-api"],
    ["two API URLs", [API, "https://spectral-api.other.workers.dev"], "spectral-api"],
  ])("sends nothing anywhere given %s", async (_name, api, worker) => {
    const dir = await mkdtemp(`${tmpdir()}/smoke-output.`);
    const file = `${dir}/out.ndjson`;
    await writeFile(file, `${entry("spectral-api", api)}\n${entry("spectral-view", [VIEW])}\n`);
    // A stand-in curl, so that nothing can reach the network even if smoke is broken.
    await writeFile(`${dir}/curl`, `#!/bin/sh\necho "$@" >>'${dir}/curl-calls'\nexit 7\n`);
    await chmod(`${dir}/curl`, 0o755);
    try {
      const { code, output } = await smoke(
        { api: "", view: "" },
        { PATH: `${dir}:${process.env.PATH}`, WRANGLER_OUTPUT_FILE_PATH: file },
      );
      expect(code).toBe(1);
      expect(output).toContain(`smoke: FAIL: deploy reported no single ${worker} workers.dev URL`);
      await expect(readFile(`${dir}/curl-calls`)).rejects.toThrow("ENOENT");
    } finally {
      await rm(dir, { recursive: true });
    }
  });
});

// R-0005 Task A: the previous API version is healthy too, so only its version
// tells it apart.
// Several of these wait out a budget of seconds, more than the default test limit allows.
describe("scripts/smoke waits for the API version it deployed", { timeout: 30_000 }, () => {
  const SPENT = "smoke: FAIL: API version: no 3 responses in a row from the deployed version within the";
  const previous = {
    "another version": (r) => (r.body = r.body.replace(VERSION, OTHER_VERSION)),
    "no version, as before this change": (r) => (r.body = '{"status":"ok"}'),
  };

  /**
   * Alters /healthz answers: `old(n)` for the nth as e2e, `oldGuest(n)` for the
   * nth as a guest. Records every API request.
   */
  function gate(old, change, oldGuest = () => false) {
    const seen = { e2e: 0, guest: 0, requests: [] };
    seen.api = async (reply, request) => {
      seen.requests.push(`${request.method} ${request.url}`);
      if (request.url !== "/healthz") return;
      if (request.headers.authorization) {
        if (old(seen.e2e++)) await change(reply);
      } else if (oldGuest(seen.guest++)) await change(reply);
    };
    return seen;
  }
  const onlyHealthz = (seen) => expect(seen.requests.filter((request) => request !== "GET /healthz")).toEqual([]);

  it.concurrent.each(Object.entries(previous))("waits out %s, then wants 3 new answers in a row", async (_name, change) => {
    // Two old, two new, one old: the count starts again.
    const seen = gate((n) => n < 2 || n === 4, change);
    const { code, output } = await smokeAgainst({ api: seen.api });
    expect(output).toContain("smoke: ok: API version: the deployed one answered 3 times in a row as e2e");
    expect(output).toContain("smoke: PASS");
    expect(code).toBe(0);
    expect([seen.e2e, seen.guest]).toEqual([8, 1]);
    // Nothing asks about health again once the gate is open.
    expect(seen.requests.lastIndexOf("GET /healthz")).toBe(8);
  });

  it.concurrent.each(Object.entries(previous))("goes back to waiting when the guest gets %s", async (_name, change) => {
    const seen = gate(() => false, change, (n) => n === 0);
    const { code, output } = await smokeAgainst({ api: seen.api });
    expect(output).toContain("smoke: PASS");
    expect(code).toBe(0);
    expect([seen.e2e, seen.guest]).toEqual([6, 2]);
  });

  const BUDGET = { SMOKE_LOCAL_STALE_SECONDS: "3" };
  it.each(
    Object.entries(previous).flatMap(([name, change]) => [
      [`${name} for e2e, though the guest gets the new one`, change, () => true, () => false],
      [`${name} for the guest, though e2e gets the new one`, change, () => false, () => true],
    ]),
  )("fails after the limit on %s, having judged nothing", async (_name, change, old, oldGuest) => {
    const seen = gate(old, change, oldGuest);
    const started = Date.now();
    const { code, output } = await smokeAgainst({ api: seen.api }, BUDGET);
    expect(output).toContain(`${SPENT} 3 s stale budget`);
    expect(output).not.toContain("smoke: PASS");
    expect(code).toBe(1);
    // It did wait, asked again meanwhile, and went no further.
    expect(Date.now() - started).toBeGreaterThanOrEqual(2000);
    expect(seen.e2e).toBeGreaterThan(1);
    onlyHealthz(seen);
  });

  it("fails against an old version for good: the expected id is another one", async () => {
    const { code, output } = await smoke(workers.urls, { SMOKE_LOCAL_VERSION: OTHER_VERSION, ...BUDGET });
    expect(output).toContain(`${SPENT} 3 s stale budget`);
    expect(code).toBe(1);
  });

  it("does not accept 3 new answers that took longer than the limit, pauses included", async () => {
    const seen = gate(() => false);
    const { code, output } = await smokeAgainst(
      { api: seen.api },
      { SMOKE_LOCAL_STALE_SECONDS: "1", SMOKE_RETRY_SECONDS: "1.2" },
    );
    expect(output).toContain(`${SPENT} 1 s stale budget`);
    expect(code).toBe(1);
    expect(seen.e2e).toBeLessThan(3);
    onlyHealthz(seen);
  });

  const later = (ms) => () => new Promise((resolve) => setTimeout(resolve, ms));
  it.each([
    ["the third new answer", (n) => n === 2, () => false],
    ["the guest's new answer", () => false, () => true],
  ])("does not accept %s when it arrives after the limit", async (_name, old, oldGuest) => {
    const seen = gate(old, later(8000), oldGuest);
    const { code, output } = await smokeAgainst({ api: seen.api }, { SMOKE_LOCAL_STALE_SECONDS: "5" });
    expect(output).toContain(`${SPENT} 5 s stale budget`);
    expect(code).toBe(1);
    onlyHealthz(seen);
  });

  it("stops a request that does not answer at the limit, not at curl's own 20 seconds", async () => {
    const seen = gate(() => true, later(25_000));
    const started = Date.now();
    const { code, output } = await smokeAgainst({ api: seen.api }, { SMOKE_LOCAL_STALE_SECONDS: "1" });
    expect(Date.now() - started).toBeLessThan(15_000);
    expect(output).toContain(`${SPENT} 1 s stale budget`);
    expect(code).toBe(1);
  }, 60_000);

  it.concurrent("limits the wait to 60 seconds when deployed", async () => {
    const source = await readFile(path("../../../scripts/smoke"), "utf8");
    expect(source).toMatch(/^stale_budget=60$/m);
    expect(source.match(/stale_budget=.*/g)).toEqual(["stale_budget=60", "stale_budget=${SMOKE_LOCAL_STALE_SECONDS:-$stale_budget}"]);
  });

  it.concurrent("asks again while a new version does not serve yet", async () => {
    const seen = gate((n) => n < 3, (r) => (r.status = 503));
    const { code, output } = await smokeAgainst({ api: seen.api });
    expect(output).toContain("smoke: PASS");
    expect(code).toBe(0);
    expect(seen.e2e).toBe(6);
  });

  it.concurrent.each([
    ["a 500", (r) => (r.status = 500), "status 500"],
    ["a 503", (r) => (r.status = 503), "status 503"],
    ["another body", (r) => (r.body = "Hello World"), "unexpected response body"],
  ])("does not wait out %s after a healthy answer", async (_name, change, message) => {
    const seen = gate((n) => n === 1, change);
    await expectFailure({ api: seen.api }, `smoke: FAIL: API version: ${message}`);
    expect(seen.e2e).toBe(2);
    const guest = gate(() => false, change, () => true);
    await expectFailure({ api: guest.api }, `smoke: FAIL: healthz: ${message}`);
    expect(guest.guest).toBe(1);
  });
});

describe("scripts/smoke finds its page by link and reads it back", () => {
  it.concurrent("keeps every link out of API addresses", async () => {
    const requests = [];
    const bodies = [];
    const { code, output } = await smokeAgainst({
      api: (reply, request) => {
        requests.push(request.url);
        bodies.push(reply.body);
      },
    });
    expect(code).toBe(0);
    expect(requests).toContain("/v1/artifacts/lookup");
    const links = bodies.join().match(/(?<=\/a\/)[0-9a-z]{26}/g);
    expect(links.length).toBeGreaterThan(0);
    for (const link of links) expect(requests.join()).not.toContain(link);
    for (const line of [
      "smoke: ok: HTTP find by link",
      "smoke: ok: HTTP read: published bytes",
      "smoke: ok: MCP find by link",
      "smoke: ok: MCP read: published bytes",
    ]) {
      expect(output.split("\n")).toContain(line);
    }
  });

  const isLookup = (q) => q.url === "/v1/artifacts/lookup";
  const isRead = (q) => q.url.endsWith("/versions/1");
  // The tool a request called, read from the reply: only these answers have these fields.
  const mcpFound = (r, q) => q.url === "/mcp" && r.body.includes('"versions"');
  const mcpRead = (r, q) => q.url === "/mcp" && r.body.includes('"html"');
  const edit = (from, to) => (r) => (r.body = r.body.replaceAll(from, to));
  const missing = (r) => Object.assign(r, { status: 404 });
  it.concurrent.each([
    ["no lookup route", (_r, q) => isLookup(q), missing, "HTTP find by link: status 404"],
    ["another artifact found", (_r, q) => isLookup(q), edit(/"artifactId":"[^"]+"/g, '"artifactId":"x"'), "HTTP find by link: unexpected response body"],
    ["a link in the lookup answer", (_r, q) => isLookup(q), edit('"createdBy":"e2e"', '"createdBy":"/a/x"'), "HTTP find by link: unexpected response body"],
    ["no history", (_r, q) => isLookup(q), edit('"versions":[', '"old":['), "HTTP find by link: unexpected response body"],
    ["no read route", (_r, q) => isRead(q), missing, "HTTP read: status 404"],
    ["other bytes over HTTP", (_r, q) => isRead(q), edit("smoke http é", "smoke http e"), "HTTP read: html differs"],
    ["an added byte order mark", (_r, q) => isRead(q), edit('"html":"', '"html":"\\ufeff'), "HTTP read: html differs"],
    ["an added newline", (_r, q) => isRead(q), edit("</html>", "</html>\\n"), "HTTP read: html differs"],
    ["another artifact found over MCP", mcpFound, edit(/artifactId\\?":\\?"[0-9a-f]/g, (m) => `${m}0`), "MCP find by link: unexpected response body"],
    ["a failing get_artifact", mcpFound, edit('"isError":false', '"isError":true'), "MCP find by link: unexpected response body"],
    ["a failing read_artifact", mcpRead, edit('"isError":false', '"isError":true'), "MCP read: html differs"],
    ["other bytes over MCP", mcpRead, edit("smoke http é", "smoke http e"), "MCP read: html differs"],
  ])("fails on %s", async (_name, matches, change, message) => {
    await expectFailure({ api: (r, q) => matches(r, q) && change(r) }, `smoke: FAIL: ${message}`);
  });
});

describe("scripts/smoke updates its page at the same link", () => {
  const OFF = "smoke: revise: OFF, not checked";
  const STEPS = [
    "smoke: ok: revise: update",
    "smoke: ok: revise: view the same link: 200, published bytes, header set",
    "smoke: ok: revise: conflict",
    "smoke: ok: revise: repeat",
    "smoke: ok: revise: restore",
    "smoke: ok: revise: view after restore: 200, published bytes, header set",
    "smoke: ok: revise: history",
  ];
  const isRevision = (q) => q.method === "POST" && /^\/v1\/artifacts\/[^/]+\/versions$/.test(q.url);
  const reviseLines = (output) => output.split("\n").filter((line) => line.includes("revise"));

  it.concurrent("runs every step, changing only the page this run published", async () => {
    const published = [];
    const changed = [];
    const { code, output } = await smokeAgainst({
      api: (reply, request) => {
        if (request.method === "POST" && request.url === "/v1/artifacts" && reply.status === 201) {
          published.push(JSON.parse(reply.body).artifactId);
        }
        if (isRevision(request)) changed.push(request.url.split("/")[3]);
        // The one revision made over MCP, known by its answer.
        const viaMcp = request.url === "/mcp" && /"currentVersion":3/.test(reply.body);
        if (viaMcp) changed.push(reply.body.match(/"artifactId":"([0-9a-f-]{36})"/)[1]);
      },
    });
    expect(reviseLines(output)).toEqual(STEPS);
    expect(output).toContain("smoke: PASS");
    expect(code).toBe(0);
    expect(published).toHaveLength(1);
    expect(changed).toEqual(Array(4).fill(published[0]));
  });

  it.concurrent.each([
    ["the flag is off", posthog(() => false, [], () => false)],
    ["the flag is on for guests only", posthog(() => false, [], (id) => id === "guest")],
    ["the flag does not exist", () => Response.json({ flags: {}, errorsWhileComputingFlags: false })],
    ["PostHog is down", () => new Response("down", { status: 503 })],
  ])("says it checked nothing, after 5 attempts, and passes when %s", async (_name, outbound) => {
    const instance = await startWorkers({ outbound, production: true });
    try {
      const { code, output } = await smoke(instance.urls);
      expect(reviseLines(output)).toEqual(["smoke: revise: update: 5 attempts", OFF]);
      expect(output).toContain("smoke: PASS");
      expect(code).toBe(0);
      expect(await instance.db.prepare("SELECT MAX(version) AS n FROM versions").first("n")).toBe(1);
    } finally {
      await instance.dispose();
    }
  });

  const edit = (from, to) => (r) => (r.body = r.body.replace(from, to));
  const status = (code) => (r) => (r.status = code);
  /** Alters the nth revision over HTTP: the update, the conflict, the repeat. */
  const revision = (n, change) => {
    let seen = 0;
    return { api: (r, q) => isRevision(q) && seen++ === n && change(r) };
  };
  const restore = (change) => ({ api: (r, q) => q.url === "/mcp" && r.body.includes('"currentVersion"') && change(r) });
  const history = (change) => ({
    api: (r, q) => q.method === "GET" && /^\/v1\/artifacts\/[^/]+$/.test(q.url) && r.body.includes('"version":3') && change(r),
  });
  /** Gives the nth view of the link after the update another body. */
  const view = (marker, body) => ({ view: (r) => r.body.includes(marker) && (r.body = body(r.body)) });

  it.concurrent.each([
    ["no update route", revision(0, (r) => Object.assign(r, { status: 404, body: '{"error":{"code":"not_found","message":"no such route"}}' })), "revise: update: status 404"],
    ["a 404 for the update that does not say switched off", revision(0, status(404)), "revise: update: status 404"],
    ["a failing update", revision(0, status(500)), "revise: update: status 500"],
    ["an update of another artifact", revision(0, edit(/"artifactId":"[^"]+"/, '"artifactId":"x"')), "revise: update: unexpected response body"],
    ["an update that is not current", revision(0, edit('"currentVersion":2', '"currentVersion":3')), "revise: update: unexpected response body"],
    ["an update that is not shown", revision(0, edit('"live":true', '"live":false')), "revise: update: unexpected response body"],
    ["a link that still shows the old page", view("smoke revised", (b) => b.replace("smoke revised", "smoke http")), "revise: view the same link: body differs"],
    ["a stale update that is saved", revision(1, status(201)), "revise: conflict: status 201"],
    ["a refusal that is not a conflict", revision(1, edit('"code":"conflict"', '"code":"invalid_request"')), "revise: conflict: unexpected response body"],
    ["a repeat that is a conflict", revision(2, status(409)), "revise: repeat: status 409"],
    ["a repeat that adds a version", revision(2, edit('"version":2', '"version":3')), "revise: repeat: unexpected response body"],
    ["a failing restore", restore(edit('"isError":false', '"isError":true')), "revise: restore: unexpected response body"],
    ["a restore of the wrong number", restore(edit('"version":3', '"version":2')), "revise: restore: unexpected response body"],
    ["a version too many", history(edit('"versions":[', '"versions":[{"version":4},')), "revise: history: unexpected response body"],
  ])("fails on %s", async (_name, mutations, message) => {
    await expectFailure(mutations, `smoke: FAIL: ${message}`);
  });

  // "Switched off" as each adapter says it, byte for byte ("the stand-ins are what
  // the Worker sends" holds these to the real one). The stand-in answers for the
  // API, so that, like the real refusal, it saves nothing.
  const REFUSAL = { error: { code: "not_found", message: "updating pages is switched off right now" } };
  const JSON_HEADERS = { "content-type": "application/json", "cache-control": "no-store" };
  const SSE_HEADERS = { "content-type": "text/event-stream", "cache-control": "no-cache, no-transform" };
  const reply = (value, status = 404, headers = JSON_HEADERS) => ({
    status,
    headers,
    body: typeof value === "string" ? value : JSON.stringify(value),
  });
  const HTTP_OFF = reply(REFUSAL);
  const TOOL_ERROR = { content: [{ type: "text", text: JSON.stringify(REFUSAL) }], structuredContent: REFUSAL, isError: true };
  const ENVELOPE = { result: TOOL_ERROR, jsonrpc: "2.0", id: 1 };
  /** One server-sent message holding `value`. */
  const rpc = (value, status = 200, headers = SSE_HEADERS) =>
    reply(`event: message\ndata: ${typeof value === "string" ? value : JSON.stringify(value)}\n\n`, status, headers);
  const MCP_OFF = rpc(ENVELOPE);

  /** The update steps in the order smoke sends them: three over HTTP, then one over MCP. */
  const SENT = ["update", "conflict", "repeat", "restore"];

  /**
   * Gives `instead` in place of the first `times` sendings of `step`; a list gives
   * its entries in turn. Counts what each step sent, and records each body.
   */
  function refusing(step, times, instead = step === "restore" ? MCP_OFF : HTTP_OFF) {
    const seen = { count: 0, at: [], bodies: new Set(), versions: [] };
    let current = 0;
    let given = 0;
    let previous;
    seen.answer = (request, body) => {
      const viaMcp = request.url === "/mcp" && body.includes('"revise_artifact"');
      if (!viaMcp && !isRevision(request)) return undefined;
      // A new step begins with another request than the one before.
      if (previous !== undefined && body !== previous) current++;
      previous = body;
      if (SENT[current] !== step) return undefined;
      seen.count++;
      seen.at.push(Date.now());
      seen.bodies.add(body);
      const n = given++;
      return Array.isArray(instead) ? instead[n] : n < times ? instead : undefined;
    };
    seen.api = (r, q) => {
      if (q.method === "GET" && r.body.includes('"versions"')) {
        seen.versions = JSON.parse(r.body).versions.map((v) => v.version);
      }
    };
    return seen;
  }

  it.concurrent.each(SENT)("runs every check when %s is switched off 4 times, and adds no version", async (step) => {
    const seen = refusing(step, 4);
    const { code, output } = await smokeAgainst(seen);
    const attempts = `smoke: revise: ${step}: 5 attempts`;
    expect(reviseLines(output).filter((line) => line !== attempts)).toEqual(STEPS);
    expect(reviseLines(output)).toContain(attempts);
    expect(output).toContain("smoke: PASS");
    expect(code).toBe(0);
    expect([seen.count, seen.bodies.size]).toEqual([5, 1]);
    expect(seen.versions).toEqual([3, 2, 1]);
  });

  it("pauses between attempts, prints how many it took, and passes an unchecked first update", async () => {
    const seen = refusing("update", Infinity);
    const { code, output } = await smokeAgainst(seen, { SMOKE_RETRY_SECONDS: "0.2" });
    expect(reviseLines(output)).toEqual(["smoke: revise: update: 5 attempts", OFF]);
    expect(output).toContain("smoke: PASS");
    expect(code).toBe(0);
    expect(seen.count).toBe(5);
    expect(seen.at.at(-1) - seen.at[0]).toBeGreaterThanOrEqual(800);
  });

  it.concurrent.each([
    ["conflict", "revise: conflict: status 404"],
    ["repeat", "revise: repeat: status 404"],
    ["restore", "revise: restore: unexpected response body"],
  ])("fails when %s stays switched off", async (step, message) => {
    const seen = refusing(step, Infinity);
    await expectFailure(seen, `smoke: FAIL: ${message}`);
    expect(seen.count).toBe(5);
  });

  // Near the refusal and not it. The next answer would be the real API's, so one
  // repeat would hide each of these.
  const TWICE =
    '{"error":{"code":"internal","message":"update failed"},"error":{"code":"not_found","message":"updating pages is switched off right now"}}';
  const CONTRADICTING = { content: [{ type: "text", text: '{"error":{"code":"internal","message":"update failed"}}' }] };
  it.concurrent.each([
    ["a member given twice", "update", reply(TWICE), "revise: update: status 404"],
    ["the refusal with another status", "update", reply(REFUSAL, 503), "revise: update: status 503"],
    ["a field more", "update", reply({ ...REFUSAL, live: true }), "revise: update: status 404"],
    ["an internal error", "repeat", reply({ error: { code: "internal", message: "internal error" } }, 500), "revise: repeat: status 500"],
    ["a reply to another request", "restore", rpc({ ...ENVELOPE, id: 99 }), "revise: restore: unexpected response body"],
    ["another JSON-RPC version", "restore", rpc({ ...ENVELOPE, jsonrpc: "1.0" }), "revise: restore: unexpected response body"],
    ["text that says something else", "restore", rpc({ ...ENVELOPE, result: { ...TOOL_ERROR, ...CONTRADICTING } }), "revise: restore: unexpected response body"],
    ["a batch", "restore", rpc([ENVELOPE]), "revise: restore: unexpected response body"],
    ["the refusal before a success", "restore", reply(`${MCP_OFF.body}data: {"jsonrpc":"2.0","id":1,"result":{"isError":false}}\n\n`, 200, SSE_HEADERS), "revise: restore: unexpected response body"],
  ])("judges %s at once", async (_name, step, near, message) => {
    const seen = refusing(step, 1, near);
    await expectFailure(seen, `smoke: FAIL: ${message}`);
    expect(seen.count).toBe(1);
  });

  it.concurrent.each([
    ["a forbidden header", "update", [HTTP_OFF, { ...HTTP_OFF, headers: { ...JSON_HEADERS, "set-cookie": "a=1" } }], "revise: update: response carries a forbidden header (Set-Cookie, Access-Control-* or SDK-only) (attempt 2)"],
    ["no answer", "conflict", [HTTP_OFF, HTTP_OFF, { drop: true }], "revise: conflict: request failed (attempt 3)"],
    ["a reply to another request", "restore", [MCP_OFF, rpc({ ...ENVELOPE, id: 2 })], "revise: restore: unexpected response body (attempt 2)"],
    ["another status", "repeat", [HTTP_OFF, reply(REFUSAL, 503)], "revise: repeat: status 503, want 201 (attempt 2)"],
    ["the refusal every time", "conflict", Array(5).fill(HTTP_OFF), "revise: conflict: status 404, want 409 (attempt 5)"],
  ])("names the attempt that failed with %s", async (_name, step, replies, message) => {
    const seen = refusing(step, 0, replies);
    await expectFailure(seen, `smoke: FAIL: ${message}\n`);
    expect(seen.count).toBe(replies.length);
  });

  it.concurrent("names no attempt for a failure after the step that needed one has passed", async () => {
    const seen = refusing("repeat", 1);
    const { output } = await smokeAgainst({
      answer: seen.answer,
      view: (r) => r.body.includes("smoke http") && seen.count > 0 && (r.body += " "),
    });
    expect(output).toContain("smoke: revise: repeat: 2 attempts");
    expect(output).toContain("smoke: FAIL: revise: view after restore: body differs from the published bytes\n");
  });

  it.concurrent("the stand-ins are what the Worker sends", async () => {
    const instance = await startWorkers({ outbound: posthog(() => false, [], () => false), production: true });
    try {
      await instance.publish("<title>t</title><meta name=description content=d><meta property=og:title content=t><meta property=og:description content=d>");
      const id = await instance.db.prepare("SELECT id FROM artifacts").first("id");
      const send = async (path, body) => {
        const response = await fetch(instance.urls.api + path, {
          method: "POST",
          headers: { authorization: `Bearer ${KEY}`, "content-type": "application/json", accept: "application/json, text/event-stream" },
          body,
        });
        const headers = Object.fromEntries(Object.keys(JSON_HEADERS).map((name) => [name, response.headers.get(name)]));
        return { status: response.status, headers, body: await response.text() };
      };
      expect(await send(`/v1/artifacts/${id}/versions`, '{"baseVersion":1,"fromVersion":1}')).toEqual(HTTP_OFF);
      const call = { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "revise_artifact", arguments: { artifactId: id, baseVersion: 1, fromVersion: 1 } } };
      expect(await send("/mcp", JSON.stringify(call))).toEqual(MCP_OFF);
    } finally {
      await instance.dispose();
    }
  });

  // The definition alone, taken from the script: many near misses, no smoke run each.
  async function judged(adapter, { status, headers, body }) {
    const dir = await mkdtemp(`${tmpdir()}/smoke-off.`);
    const lines = Object.entries(headers).flatMap(([name, value]) => [value].flat().map((v) => `${name}: ${v}\r\n`));
    await writeFile(`${dir}/headers`, `HTTP/1.1 ${status} X\r\n${lines.join("")}\r\n`);
    await writeFile(`${dir}/body`, body);
    const parts = ["header_matches", "is_only", "off_over_http", "off_over_mcp"]
      .map((name) => `eval "$(sed -n '/^${name}() {/,/^}$/p' "$1")"`)
      .join("; ");
    const script = `${parts}; eval "$(grep '^refusal=' "$1")"; tmp=$2; status=$3; if off_over_$4; then echo off; else echo judge; fi`;
    try {
      return await new Promise((resolve, reject) =>
        execFile("bash", ["-c", script, "_", path("../../../scripts/smoke"), dir, String(status), adapter], (error, stdout, stderr) =>
          error ? reject(error) : resolve(stdout + stderr),
        ),
      );
    } finally {
      await rm(dir, { recursive: true });
    }
  }
  const withHeaders = (answer, change) => ({ ...answer, headers: { ...answer.headers, ...change } });
  const withBody = (answer, body) => ({ ...answer, body });
  const inResult = (change) => rpc({ ...ENVELOPE, result: { ...TOOL_ERROR, ...change } });
  const detail = { error: { code: "not_found", detail: REFUSAL.error.message } };

  it.concurrent("takes exactly the Worker's two replies for switched off", async () => {
    expect([await judged("http", HTTP_OFF), await judged("mcp", MCP_OFF)]).toEqual(["off\n", "off\n"]);
  });

  it.concurrent.each([
    ["status 200", reply(REFUSAL, 200)],
    ["status 201", reply(REFUSAL, 201)],
    ["status 403", reply(REFUSAL, 403)],
    ["a member given twice", reply(TWICE)],
    ["the same member twice", reply('{"error":{"code":"not_found","code":"not_found","message":"updating pages is switched off right now"}}')],
    ["a field more inside", reply({ error: { ...REFUSAL.error, retry: false } })],
    ["another code", reply({ error: { ...REFUSAL.error, code: "invalid_request" } })],
    ["another message", reply({ error: { code: "not_found", message: "no such artifact" } })],
    ["the text in another field", reply(detail)],
    ["a batch", reply([REFUSAL])],
    ["two documents", withBody(HTTP_OFF, HTTP_OFF.body.repeat(2))],
    ["a newline after it", withBody(HTTP_OFF, `${HTTP_OFF.body}\n`)],
    ["other spacing", reply(JSON.stringify(REFUSAL, null, 1))],
    ["a byte order mark", withBody(HTTP_OFF, `\uFEFF${HTTP_OFF.body}`)],
    ["no body", withBody(HTTP_OFF, "")],
    ["another content type", withHeaders(HTTP_OFF, { "content-type": "text/html" })],
    ["a second content type", withHeaders(HTTP_OFF, { "content-type": ["application/json", "text/html"] })],
    ["a response that may be stored", withHeaders(HTTP_OFF, { "cache-control": "public, max-age=60" })],
    ["no cache-control", { ...HTTP_OFF, headers: { "content-type": "application/json" } }],
  ])("does not take %s for switched off over HTTP", async (_name, near) => {
    expect(await judged("http", near)).toBe("judge\n");
  });

  it.concurrent.each([
    ["status 404", rpc(ENVELOPE, 404)],
    ["status 202", rpc(ENVELOPE, 202)],
    ["another id", rpc({ ...ENVELOPE, id: 99 })],
    ["the id as text", rpc({ ...ENVELOPE, id: "1" })],
    ["no id", rpc({ result: TOOL_ERROR, jsonrpc: "2.0" })],
    ["another version", rpc({ ...ENVELOPE, jsonrpc: "1.0" })],
    ["a field more outside", rpc({ ...ENVELOPE, note: "x" })],
    ["a field more in the result", inResult({ _meta: {} })],
    ["an error beside the result", rpc({ ...ENVELOPE, error: { code: 1 } })],
    ["no tool error", inResult({ isError: false })],
    ["text that says something else", inResult(CONTRADICTING)],
    ["no text", inResult({ content: [] })],
    ["a second text", inResult({ content: [...TOOL_ERROR.content, ...TOOL_ERROR.content] })],
    ["the refusal only as text", inResult({ structuredContent: {} })],
    ["the text in another field", inResult({ structuredContent: detail })],
    ["a member given twice", rpc(JSON.stringify(ENVELOPE).replace('"id":1', '"id":99,"id":1'))],
    ["a batch", rpc([ENVELOPE])],
    ["two replies in one message", rpc(JSON.stringify(ENVELOPE).repeat(2))],
    ["two messages", withBody(MCP_OFF, MCP_OFF.body.repeat(2))],
    ["no end of message", withBody(MCP_OFF, MCP_OFF.body.slice(0, -1))],
    ["another event", withBody(MCP_OFF, MCP_OFF.body.replace("event: message", "event: error"))],
    ["JSON without the message around it", withBody(MCP_OFF, JSON.stringify(ENVELOPE))],
    ["another content type", withHeaders(MCP_OFF, { "content-type": "application/json" })],
  ])("does not take %s for switched off over MCP", async (_name, near) => {
    expect(await judged("mcp", near)).toBe("judge\n");
  });

  it.concurrent("rides out a PostHog that fails 4 lookups in a row", async () => {
    let lookups = 0;
    const answers = posthog(() => false);
    const flapping = async (request) => {
      const { flag_keys_to_evaluate: keys } = await request.clone().json();
      return keys[0] === "spectral-revise" && lookups++ < 4 ? new Response("down", { status: 503 }) : answers(request);
    };
    await withWorker(flapping, async (urls) => {
      const { code, output } = await smoke(urls);
      expect(reviseLines(output)).toEqual(["smoke: revise: update: 5 attempts", ...STEPS]);
      expect(code).toBe(0);
    });
  });

  it.concurrent("fails when the link still shows the update after the restore", async () => {
    let updated;
    await expectFailure(
      {
        view: (r) => {
          if (r.body.includes("smoke revised")) updated = r.body;
          else if (updated && r.status === 200 && r.body.includes("smoke http")) r.body = updated;
        },
      },
      "smoke: FAIL: revise: view after restore: body differs",
    );
  });
});

// One fixture per response smoke receives, found by position, so that a response
// added to smoke is covered or the count below fails.
describe("scripts/smoke checks every response for forbidden headers", () => {
  const KINDS = [
    "API version",
    "API version",
    "API version",
    "healthz",
    "HTTP publish",
    "HTTP get",
    "HTTP find by link",
    "HTTP read",
    "MCP publish",
    "MCP find by link",
    "MCP read",
    "HTTP publish without a key",
    "MCP publish without a key",
    "viewer ready",
    "viewer ready",
    "viewer ready",
    "view HTTP publish",
    "view as a browser",
    "view MCP publish",
    "view HEAD",
    "view unknown link",
    "robots.txt",
    "robots.txt",
    "robots.txt",
    "sdk file",
    "sdk encoded path",
    "sdk unknown file",
    "revise: update",
    "revise: view the same link",
    "revise: conflict",
    "revise: repeat",
    "revise: restore",
    "revise: view after restore",
    "revise: history",
    // Task D. fetch() checks every response, and the test above shows it is the only caller of
    // curl, so these five are counted here and not run once per forbidden header (CI time).
    "take-down: find the page",
    "take-down",
    "take-down: view the link",
    "put-back",
    "take-down: view after put-back",
    // Task E, counted likewise.
    "image: add",
    "image: view",
    "image: view HEAD",
    "image: add largest",
    "image: view largest",
  ];
  const FORBIDDEN = ["Access-Control-Allow-X1", "access-control-allow-origin", "ACCESS-CONTROL-MAX-AGE", "Set-Cookie", "set-cookie2", "Cross-Origin-Resource-Policy"];

  /** Adds `header` to the nth response, counted across both Workers. */
  function nth(n, header) {
    const seen = [];
    const mutate = (reply, request) => {
      seen.push(`${request.method} ${reply.status}`);
      if (seen.length - 1 === n) reply.headers[header] = "1";
    };
    return { seen, api: mutate, view: mutate };
  }

  it.concurrent("makes exactly these requests, HEAD and non-200 included", async () => {
    const { seen, api, view } = nth(-1);
    expect((await smokeAgainst({ api, view })).code).toBe(0);
    expect(seen).toHaveLength(KINDS.length);
    expect(seen).toContain("HEAD 200");
    expect(seen).toContain("POST 401");
    expect(seen).toContain("GET 404");
  });

  // On the one SDK file ACAO is expected, and a change to it is a header mismatch
  // (covered above); every other forbidden name is refused there too.
  it.concurrent.each(
    KINDS.flatMap((kind, n) =>
      n < KINDS.length - 10 ? FORBIDDEN.map((header) => [header, kind, n]) : [],
    ).filter(
      // CORP on the SDK file is its own header too (a changed value is covered above).
      // The 2nd and 3rd answers of the robots.txt gate go through the same function (CI time).
      ([header, kind, n]) =>
        !(kind === "sdk file" && ["access-control-allow-origin", "Cross-Origin-Resource-Policy"].includes(header)) &&
        !(kind === "robots.txt" && KINDS.indexOf(kind) !== n),
    ),
  )(
    "fails on %s on the response to: %s",
    async (header, kind, n) => {
      const { api, view } = nth(n, header);
      await expectFailure({ api, view }, `smoke: FAIL: ${kind}: response carries a forbidden header`);
    },
  );

  // Responses smoke retries past are still responses.
  it.concurrent.each([
    ["API version", "api", (q) => q.url === "/healthz"],
    ["viewer ready", "view", (q) => q.url.startsWith("/a/")],
  ])("fails on a forbidden header on a failed attempt at %s", async (label, worker, matches) => {
    let first = true;
    await expectFailure(
      {
        [worker]: (r, q) => {
          if (!first || !matches(q)) return;
          first = false;
          Object.assign(r, { status: 503 });
          r.headers["Access-Control-Allow-X1"] = "1";
        },
      },
      `${label}: response carries a forbidden header`,
    );
  });

  // The reviewer's cases, and the values only /_sdk/ may give a shared header.
  it.concurrent.each([
    ["CORP on an API response", "api", (q) => q.url === "/healthz", "cross-origin-resource-policy", "cross-origin", "API version"],
    ["CORP on a viewer 404", "view", (q) => unknown(q), "cross-origin-resource-policy", "cross-origin", "view unknown link"],
    ["CORP on a /a/ 200", "view", (q) => q.method === "GET" && /^\/a\/(?!0{26})/.test(q.url), "cross-origin-resource-policy", "same-site", "viewer ready"],
    ["the public cache lifetime on the API", "api", (q) => q.url === "/healthz", "cache-control", "public, max-age=31536000, immutable", "API version"],
    ["the file sandbox on the API", "api", (q) => q.url === "/healthz", "content-security-policy", "sandbox; default-src 'none'", "API version"],
    ["CORP on a missing SDK path", "view", (q) => q.url === "/_sdk/unknown.js", "cross-origin-resource-policy", "cross-origin", "sdk unknown file"],
  ])("fails on %s", async (_name, worker, matches, header, value, label) => {
    await expectFailure(
      { [worker]: (r, q) => matches(q) && (r.headers[header] = value) },
      `${label}: response carries a forbidden header`,
    );
  });

  it.concurrent("fetches nowhere but through the checking function", async () => {
    const source = await readFile(path("../../../scripts/smoke"), "utf8");
    expect(source.match(/^[^#\n]*\bcurl /gm)).toHaveLength(1);
  });

  // The /_sdk/ exemption is for that prefix only.
  it.concurrent.each([
    ["/a/_sdk/x.js", "Access-Control-Allow-Origin: *", "forbidden"],
    ["/v1/_sdk/x", "Access-Control-Allow-Origin: *", "forbidden"],
    ["/_sdk", "Access-Control-Allow-Origin: *", "forbidden"],
    ["/_sdk/x.js", "Cross-Origin-Resource-Policy: cross-origin", "allowed"],
    ["/a/x", "CROSS-ORIGIN-RESOURCE-POLICY: cross-origin", "forbidden"],
    ["/a/x", "Cache-Control: no-store, no-transform", "allowed"],
    ["/a/x", "Cache-Control: Public, max-age=31536000, immutable", "forbidden"],
    ["/a/x", "X-Content-Type-Options: nosniff", "allowed"],
    ["/_sdk/x.js", "Access-Control-Allow-Origin: *", "allowed"],
    ["/_sdk/x.js", "Set-Cookie: a=1", "forbidden"],
    ["/_sdkx", "Access-Control-Allow-Origin: *", "forbidden"],
    ["/a/x", "Access-Control-Allow-X1: 1", "forbidden"],
    ["/a/x", "X-Access-Control-Note: 1", "allowed"],
  ])("judges %s with %s: %s", async (requestPath, header, verdict) => {
    const dir = await mkdtemp(`${tmpdir()}/smoke-headers.`);
    await writeFile(`${dir}/headers`, `HTTP/1.1 200 OK\r\n${header}\r\n\r\n`);
    const parts = ["security_headers=(", "load_sdk_only() {", "sdk_only_header() {", "forbidden_headers() {"]
      .map((start) => `eval "$(sed -n '/^${start.replace("(", "[(]")}/,/^[)}]$/p' "$1")"`)
      .join("; ");
    const script = `sdk=x; ${parts}; load_sdk_only "$(dirname "$1")/../workers/view/assets/_headers"; if forbidden_headers "$2" "$3"; then echo forbidden; else echo allowed; fi`;
    try {
      const output = await new Promise((resolve, reject) =>
        execFile("bash", ["-c", script, "_", path("../../../scripts/smoke"), requestPath, `${dir}/headers`], (error, stdout) =>
          error ? reject(error) : resolve(stdout),
        ),
      );
      expect(output).toBe(`${verdict}\n`);
    } finally {
      await rm(dir, { recursive: true });
    }
  });
});

describe("feature flags in workerd with real outbound fetch", () => {
  it.concurrent.each([
    ["off", () => false, "off", "off"],
    ["on for e2e only", (id) => id === "e2e", "off", "on"],
    ["on for everyone", () => true, "on", "on"],
  ])("smoke passes and reports the flag %s", async (_name, enabled, guest, e2e) => {
    await withWorker(posthog(enabled), async (urls) => {
      const { code, output } = await smoke(urls);
      expect(output).toContain(`smoke: flag spectral-example for guest: ${guest}`);
      expect(output).toContain(`smoke: flag spectral-example for e2e: ${e2e}`);
      expect(output).toContain("smoke: PASS");
      expect(code).toBe(0);
    });
  });

  const LATENCY = /^smoke: flag spectral-example for e2e: (?:on|off)\nsmoke: healthz as e2e took (\d+) ms \(includes flag evaluation\)$/m;

  it.concurrent("prints how long healthz as e2e took, next to the flag line", async () => {
    const { code, output } = await smoke(workers.urls);
    expect(output).toMatch(LATENCY);
    expect(output.match(/ took \d+ ms/g)).toHaveLength(1);
    expect(code).toBe(0);
  });

  it("times that request and no other, and does not fail on a slow one", async () => {
    const slow = (matches) => async (_reply, request) => {
      if (matches(request)) await new Promise((resolve) => setTimeout(resolve, 1500));
    };
    const healthz = (authorized) => (q) => q.url === "/healthz" && Boolean(q.headers.authorization) === authorized;
    const timed = await smokeAgainst({ api: slow(healthz(true)) });
    expect(Number(LATENCY.exec(timed.output)[1])).toBeGreaterThanOrEqual(1500);
    expect(timed.output).toContain("smoke: PASS");
    expect(timed.code).toBe(0);
    const other = await smokeAgainst({ api: slow(healthz(false)) });
    expect(Number(LATENCY.exec(other.output)[1])).toBeLessThan(1500);
    expect(other.code).toBe(0);
  }, 30_000);

  it.concurrent("smoke passes with the flag off when PostHog is failing", async () => {
    await withWorker(() => new Response("down", { status: 503 }), async (urls) => {
      const { code, output } = await smoke(urls);
      expect(output).toContain("smoke: flag spectral-example for e2e: off");
      expect(code).toBe(0);
    });
  });

  it.concurrent("sends PostHog no header or field taken from the caller", async () => {
    const seen = [];
    await withWorker(posthog(() => true, seen), async ({ api: url }) => {
      const headers = {
        authorization: `Bearer ${KEY}`,
        cookie: "session=private",
        "user-agent": "private-agent/1",
        "x-forwarded-for": "203.0.113.9",
        referer: "https://speck.page/a/abcdefghijklmnopqrstuvwxyz",
      };
      const response = await fetch(`${url}/healthz?link=private`, { headers });
      expect(await response.json()).toEqual({ status: "ok", version: VERSION, example: true });
      await fetch(`${url}/healthz`, { headers });
    });
    // One request, not repeated for the cached call, and no event capture.
    expect(seen).toHaveLength(1);
    expect(seen[0].url).toBe("https://us.i.posthog.com/flags?v=2");
    for (const name of ["authorization", "cookie", "user-agent", "x-forwarded-for", "referer", "cf-connecting-ip"]) {
      expect(seen[0].headers).not.toContain(name);
    }
    expect(seen[0].body).toEqual({
      api_key: "phc_test",
      distinct_id: "e2e",
      person_properties: { distinct_id: "e2e" },
      flag_keys_to_evaluate: ["spectral-example"],
      geoip_disable: true,
    });
  });

  it("gives up on a slow PostHog and answers with the flag off", async () => {
    const slow = async () => {
      await new Promise((resolve) => setTimeout(resolve, 3000));
      return Response.json({ flags: { "spectral-example": { enabled: true } }, errorsWhileComputingFlags: false });
    };
    await withWorker(slow, async ({ api: url }) => {
      const started = Date.now();
      const response = await fetch(`${url}/healthz`);
      expect(await response.json()).toEqual({ status: "ok", version: VERSION });
      expect(response.status).toBe(200);
      expect(Date.now() - started).toBeLessThan(2000);
    });
  });
});

describe("scripts/smoke takes its own page down and puts it back", () => {
  const STEPS = [
    "smoke: ok: take-down: find the page",
    "smoke: ok: take-down",
    "smoke: ok: take-down: view the link: 404 as an unknown link, header set",
    "smoke: ok: put-back",
    "smoke: ok: take-down: view after put-back: 200, published bytes, header set",
  ];
  const takedownLines = (output) => output.split("\n").filter((line) => line.includes("take-down") || line.includes("put-back"));
  const isTakeDown = (q) => q.method === "POST" && /^\/v1\/artifacts\/[^/]+\/take-down$/.test(q.url);
  const isPutBack = (q) => q.method === "POST" && /^\/v1\/artifacts\/[^/]+\/put-back$/.test(q.url);

  it.concurrent("runs every step on the page this run published over MCP, and no other", async () => {
    const published = [];
    const changed = [];
    const { code, output } = await smokeAgainst({
      api: (reply, request) => {
        if (request.url === "/mcp" && reply.body.includes('"viewUrl"')) {
          published.push(reply.body.match(/artifactId\\?":\\?"([0-9a-f-]{36})/)[1]);
        }
        if (isTakeDown(request) || isPutBack(request)) changed.push(request.url.split("/")[3]);
      },
    });
    expect(takedownLines(output)).toEqual(STEPS);
    expect(output).toContain("smoke: PASS");
    expect(code).toBe(0);
    expect(published).toHaveLength(1);
    expect(changed).toEqual([published[0], published[0]]);
  });

  it.concurrent.each([["PostHog is down", () => new Response("down", { status: 503 })]])("is not switched off, and passes, when %s", async (_name, outbound) => {
    const instance = await startWorkers({ outbound, production: true });
    try {
      const { code, output } = await smoke(instance.urls);
      expect(takedownLines(output)).toEqual(STEPS);
      expect(code).toBe(0);
    } finally {
      await instance.dispose();
    }
  }, 60_000);

  it.concurrent("takes down nothing when the MCP publish answer names another run's page, whose link and ID agree", async () => {
    // A first run leaves a real page behind; the second is told that page is the one it published.
    const earlier = [];
    const first = await smokeAgainst({
      api: (reply, request) => {
        if (request.url === "/mcp" && reply.body.includes('"viewUrl"')) earlier.push(reply.body.match(/artifactId\\?":\\?"([0-9a-f-]{36})/)[1]);
      },
    });
    expect(first.code).toBe(0);
    const seen = [];
    const { code, output } = await smokeAgainst({
      api: (reply, request) => {
        seen.push(`${request.method} ${request.url.replace(/[0-9a-f-]{36}/, "ID")}`);
        if (request.url === "/mcp" && reply.body.includes('"viewUrl"')) {
          reply.body = reply.body.replace(/(artifactId\\?":\\?")[0-9a-f-]{36}/g, `$1${earlier[0]}`);
        }
      },
    });
    expect(output).toContain("smoke: FAIL: take-down: find the page: unexpected response body");
    expect(output).not.toContain("smoke: PASS");
    expect(code).toBe(1);
    expect(seen.filter((r) => r.includes("take-down") || r.includes("put-back"))).toEqual([]);
    // The earlier page is as the first run left it: its link shows it, and it was not taken down by this run.
    expect(await workers.db.prepare("SELECT COUNT(*) AS n FROM takedowns WHERE artifact_id = ?").bind(earlier[0]).first("n")).toBe(1);
  });

  const edit = (from, to) => (r) => (r.body = r.body.replace(from, to));
  const status = (code) => (r) => (r.status = code);
  it.concurrent.each([
    ["no take-down route", isTakeDown, status(404), "take-down: status 404"],
    ["a take-down of another page", isTakeDown, edit(/"artifactId":"[^"]+"/, '"artifactId":"x"'), "take-down: unexpected response body"],
    ["a put-back that conflicts", isPutBack, status(409), "put-back: status 409"],
    ["a put-back of another number", isPutBack, edit(/"takedownId":(\d+)/, '"takedownId":9$1'), "put-back: unexpected response body"],
  ])("fails on %s", async (_name, matches, change, message) => {
    await expectFailure({ api: (r, q) => matches(q) && change(r) }, `smoke: FAIL: ${message}`);
  });

  /** Changes the viewer's answer to the nth request for the MCP page's link after the gate. */
  const afterGate = (skip, change) => {
    let seen = 0;
    return { view: (r, q) => /^\/a\/(?!0{26})/.test(q.url) && q.method === "GET" && seen++ === skip && change(r) };
  };
  // Viewer GETs of a link before the take-down's own view: the gate's 3, the HTTP, browser and MCP views, and the 2 revise views.
  const FIRST = 3 + 3 + 2;
  it.concurrent.each([
    ["a page that is still shown", afterGate(FIRST, (r) => Object.assign(r, { status: 200, body: "<p>smoke mcp</p>" })), "view the link: status 200, want 404"],
    ["a 404 with another text", afterGate(FIRST, edit("Not found\n", "Gone\n")), "view the link: the answer differs from an unknown link's"],
    ["a page that is not back", afterGate(FIRST + 1, status(404)), "view after put-back: status 404, want 200"],
  ])("fails on %s", async (_name, mutations, message) => {
    await expectFailure(mutations, `smoke: FAIL: take-down: ${message}`);
  });
});

describe("scripts/smoke waits for the viewer that serves images", { timeout: 30_000 }, () => {
  const PREVIOUS = (body) => body.replace("Allow: /i/\n", "");
  const SPENT = "smoke: FAIL: robots.txt: no 3 responses in a row with the new rules within the";
  /** Answers robots.txt request `n` (0-based) as the previous version where `old(n)`. */
  const versions = (old, change = PREVIOUS) => {
    const seen = { count: 0 };
    seen.view = (r, q) => {
      if (q.url === "/robots.txt" && old(seen.count++)) r.body = change(r.body);
    };
    return seen;
  };

  it.concurrent.each([
    ["after two previous answers", [0, 1], 5],
    ["only after 3 new answers in a row", [0, 3], 7],
  ])("opens %s, and only then checks an image", async (_name, old, polls) => {
    const seen = versions((n) => old.includes(n));
    const { code, output } = await smokeAgainst({ view: seen.view });
    expect(output).toContain("smoke: ok: image: view: 200, the bytes added, image/png, header set");
    expect(code).toBe(0);
    expect(seen.count).toBe(polls);
  });

  it("fails after the limit on a viewer that stays the previous one", async () => {
    const seen = versions(() => true);
    await expectFailure({ view: seen.view }, `${SPENT} 3 s stale budget`, { SMOKE_LOCAL_STALE_SECONDS: "3", SMOKE_RETRY_SECONDS: "0.2" });
    expect(seen.count).toBeGreaterThan(1);
  });

  it.concurrent("waits for nothing but the previous text exactly", async () => {
    const seen = versions((n) => n === 0, (body) => `${PREVIOUS(body)}\n`);
    await expectFailure({ view: seen.view }, "smoke: FAIL: robots.txt: body differs from the expected rules");
    expect(seen.count).toBe(1);
  });
});

describe("scripts/smoke adds an image to its own page and reads it back", () => {
  const imageLines = (output) => output.split("\n").filter((line) => /^smoke: (ok: )?image:/.test(line));
  const CHECKED = [
    "smoke: ok: image: add",
    "smoke: ok: image: view: 200, the bytes added, image/png, header set",
    "smoke: ok: image: view HEAD: 200, image/png, header set",
  ];
  const LARGEST = /^smoke: image: largest allowed \((\d+) bytes\), not judged: (.*)$/;
  const isAdd = (q) => q.method === "POST" && /^\/v1\/artifacts\/[^/]+\/images$/.test(q.url);
  const isView = (method) => (q) => q.method === method && q.url.startsWith("/i/");

  it("reads back the largest image at its real size, and prints no address", async () => {
    const added = [];
    const { code, output } = await smokeAgainst(
      { api: (reply, request) => isAdd(request) && added.push(request.url.split("/")[3]) },
      { SMOKE_LOCAL_IMAGE_BYTES: "" },
    );
    expect(imageLines(output).slice(0, 3)).toEqual(CHECKED);
    expect(LARGEST.exec(imageLines(output)[3]).slice(1)).toEqual([
      "500000",
      expect.stringMatching(/^add: status 200 after [0-9.]+ s; read: status 200, the bytes added$/),
    ]);
    expect(output).toContain("smoke: PASS");
    expect(code).toBe(0);
    for (const secret of NO_SECRETS) expect(output).not.toMatch(secret);
    // On the page the take-down checks proved to be this run's own.
    expect(added).toHaveLength(1);
    // The small image and the largest, both on one page: the one that was taken down and put back.
    const row = await workers.db
      .prepare("SELECT (SELECT COUNT(*) FROM images WHERE artifact_id = ?1) AS images, (SELECT COUNT(*) FROM takedowns WHERE artifact_id = ?1) AS takedowns")
      .bind(added[0])
      .first();
    expect(row).toEqual({ images: 2, takedowns: 1 });
  });

  it.concurrent.each([
    ["off", () => new Response("never"), false],
    ["unreachable", () => new Response("down", { status: 503 }), true],
  ])("passes, saying it did not check, when the flag is %s", async (_name, down, unreachable) => {
    const outbound = unreachable ? down : posthog(() => false, [], () => true, () => false);
    await withWorker(outbound, async (urls) => {
      const { code, output } = await smoke(urls);
      expect(imageLines(output)).toEqual(["smoke: image: add: 5 attempts", "smoke: image: OFF, not checked"]);
      expect(output).toContain("smoke: PASS");
      expect(code).toBe(0);
    });
  });

  const add = (change) => ({ api: (r, q) => isAdd(q) && change(r) });
  const view = (method, change) => ({ view: (r, q) => isView(method)(q) && change(r) });
  const edit = (from, to) => (r) => (r.body = r.body.replace(from, to));
  const status = (code) => (r) => (r.status = code);
  it.concurrent.each([
    ["no image route", add((r) => Object.assign(r, { status: 404, body: '{"error":{"code":"not_found","message":"no such route"}}' })), "image: add: status 404"],
    ["the update's switched-off answer", add((r) => Object.assign(r, { status: 404, body: '{"error":{"code":"not_found","message":"updating pages is switched off right now"}}' })), "image: add: status 404"],
    ["a failing add", add(status(500)), "image: add: status 500"],
    ["an answer with a field more", add(edit("{", '{"extra":1,')), "image: add: unexpected response body"],
    ["two answers", add((r) => (r.body += r.body)), "image: add: unexpected response body"],
    ["an address on another host", add(edit("https://speck.page/i/", "https://evil.example/i/")), "image: add: the address is not an image on the deployed viewer"],
    ["an address that is a page", add(edit("/i/", "/a/")), "image: add: the address is not an image on the deployed viewer"],
    ["a viewer without /i/", view("GET", status(404)), "image: view: status 404, want 200"],
    ["another run's picture", view("GET", edit(/s[0-9a-f]{32}/, "s".padEnd(33, "0"))), "image: view: body differs from the bytes added"],
    ["a picture with a byte more", view("GET", (r) => (r.body += "x")), "image: view: body differs from the bytes added"],
    ["another type", view("GET", (r) => (r.headers["content-type"] = "text/html")), "image: view: header content-type is missing or differs"],
    ["no sandbox", view("GET", (r) => delete r.headers["content-security-policy"]), "image: view: header content-security-policy is missing or differs"],
    ["no HEAD", view("HEAD", status(404)), "image: view HEAD: status 404, want 200"],
    ["a HEAD of another type", view("HEAD", (r) => (r.headers["content-type"] = "text/plain")), "image: view HEAD: header content-type is missing or differs"],
  ])("fails on %s", async (_name, mutations, message) => {
    await expectFailure(mutations, `smoke: FAIL: ${message}`);
  });

  // On the wire, as only a raw socket can send it. Each puts something else into the image's Content-Type.
  it.concurrent.each([
    ["folded onto a second line", "image/png\r\n ; charset=text/html"],
    ["folded with a tab", "image/png\r\n\ttext/html"],
    ["broken by a bare CR", "image/\rpng"],
  ])("fails on an image whose Content-Type is %s", async (_name, type) => {
    const wire = (r, q) => {
      if (!isView("GET")(q)) return;
      const headers = Object.entries({ ...r.headers, "content-type": type, "content-length": r.body.length, connection: "close" });
      r.wire = `HTTP/1.1 200 OK\r\n${headers.map(([name, value]) => `${name}: ${value}\r\n`).join("")}\r\n${r.body}`;
    };
    // curl differs by version here. Where it hands the lines on as they came, the bad one spoils every
    // header, so the first one compared fails. The CI runner's curl joins a folded line to the one
    // before it, and the joined Content-Type is then not the one expected.
    const { code, output } = await smokeAgainst({ view: wire });
    expect(output).toMatch(/smoke: FAIL: image: view: header (content-security-policy|content-type) is missing or differs/);
    expect(output).not.toContain("smoke: PASS");
    expect(code).toBe(1);
  });

  it.concurrent("fails on an image whose Content-Type is in an interim response only", async () => {
    const wire = (r, q) => {
      if (!isView("GET")(q)) return;
      const { "content-type": type, ...rest } = r.headers;
      const headers = Object.entries({ ...rest, "content-length": r.body.length, connection: "close" });
      r.wire =
        `HTTP/1.1 103 Early Hints\r\ncontent-type: ${type}\r\n\r\n` +
        `HTTP/1.1 200 OK\r\n${headers.map(([name, value]) => `${name}: ${value}\r\n`).join("")}\r\n${r.body}`;
    };
    await expectFailure({ view: wire }, "smoke: FAIL: image: view: header content-type is missing or differs");
  });

  const HINTS = "HTTP/1.1 103 Early Hints\r\ncontent-type: image/png\r\n\r\n";
  const GOOD = "HTTP/1.1 100 Continue\r\n\r\nHTTP/2 200 \r\ncontent-type: image/png\r\nx-a:b\r\n\r\n";
  it.concurrent.each([
    ["two well-formed blocks", GOOD, "yes"],
    ["a continuation of another header", GOOD.replace("x-a:b", "x-a:b\r\n c"), "no"],
    ["a line without a colon", GOOD.replace("x-a:b", "junk"), "no"],
    ["a space before the colon", GOOD.replace("x-a:b", "x-a : b"), "no"],
    ["a CR inside another header", GOOD.replace("x-a:b", "x-a:b\rc"), "no"],
    ["two CRs at a line end", GOOD.replace("image/png", "image/png\r"), "no"],
    ["the header in an interim block only", `${HINTS}HTTP/2 200 \r\nx-a:b\r\n\r\n`, "no"],
    ["another value in an interim block", HINTS.replace("image/png", "text/html") + GOOD, "yes"],
    ["the header in a trailer only", "HTTP/1.1 200 OK\r\nx-a:b\r\n\r\ncontent-type: image/png\r\n", "no"],
  ])("judges the header lines of %s", async (_name, headers, verdict) => {
    const dir = await mkdtemp(`${tmpdir()}/smoke-lines.`);
    await writeFile(`${dir}/headers`, headers);
    const script = `eval "$(sed -n '/^header_matches() {/,/^}$/p' "$1")"; tmp=$2; if header_matches 'content-type: image/png'; then echo yes; else echo no; fi`;
    try {
      const output = await new Promise((resolve, reject) =>
        execFile("bash", ["-c", script, "_", path("../../../scripts/smoke"), dir], (error, stdout) => (error ? reject(error) : resolve(stdout))),
      );
      expect(output).toBe(`${verdict}\n`);
    } finally {
      await rm(dir, { recursive: true });
    }
  });

  it.concurrent.each([
    ["refused", (r) => (r.body = "error code: 1102") && (r.status = 503), "add: status 503 after [0-9.]+ s, no image address"],
    ["read back wrong", null, "add: status 200 after [0-9.]+ s; read: status 200, other bytes"],
  ])("prints, without judging it, that the largest image was %s", async (_name, change, outcome) => {
    let views = 0;
    const mutations = change
      ? { api: (r, q) => q.url === "/mcp" && r.body.includes("imageUrl") && change(r) }
      : { view: (r, q) => isView("GET")(q) && views++ === 1 && (r.body += "x") };
    const { code, output } = await smokeAgainst(mutations);
    expect(imageLines(output).slice(0, 3)).toEqual(CHECKED);
    expect(LARGEST.exec(imageLines(output)[3])[2]).toMatch(new RegExp(`^${outcome}$`));
    expect(output).toContain("smoke: PASS");
    expect(code).toBe(0);
  });
});
