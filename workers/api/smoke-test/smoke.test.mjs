// scripts/smoke (the deploy.yml smoke step) against the real code of both Workers
// in local workerd, and against the same Workers with deliberately broken responses.
import { execFile } from "node:child_process";
import { chmod, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { KEY, startWorkers } from "../../view/test/workers.mjs";

const path = (p) => fileURLToPath(new URL(p, import.meta.url));
let workers;

beforeAll(async () => {
  workers = await startWorkers({ outbound: posthog(() => false) });
});
afterAll(() => workers?.dispose());

/** Stands in for PostHog: `enabled(distinctId)` decides spectral-example. */
function posthog(enabled, seen = []) {
  return async (request) => {
    const body = await request.json();
    seen.push({ url: request.url, headers: [...request.headers.keys()].sort(), body });
    return Response.json({
      flags: { "spectral-example": { enabled: enabled(body.distinct_id) } },
      errorsWhileComputingFlags: false,
    });
  };
}

async function withWorker(outbound, run) {
  const instance = await startWorkers({ outbound });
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
          SMOKE_RETRY_SECONDS: "0",
          ...env,
        },
      },
      (error, stdout, stderr) => resolve({ code: error ? error.code : 0, output: stdout + stderr }),
    );
  });
}

/** Passes requests on to one Worker, letting `mutate` alter each response. */
async function proxy(target, mutate) {
  const drop = ["host", "connection", "content-length", "transfer-encoding", "keep-alive"];
  const keep = (entries) => Object.fromEntries(entries.filter(([name]) => !drop.includes(name)));
  const server = createServer(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const upstream = await fetch(target + request.url, {
      method: request.method,
      headers: keep(Object.entries(request.headers)),
      body: chunks.length ? Buffer.concat(chunks) : undefined,
    });
    const reply = { status: upstream.status, headers: keep([...upstream.headers]), body: await upstream.text() };
    mutate(reply, request);
    response.writeHead(reply.status, reply.headers).end(reply.body);
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { url: `http://127.0.0.1:${server.address().port}`, server };
}

/** Runs smoke through proxies that alter API (`api`) and viewer (`view`) responses. */
async function smokeAgainst({ api = () => {}, view = () => {} }) {
  const proxies = { api: await proxy(workers.urls.api, api), view: await proxy(workers.urls.view, view) };
  try {
    return await smoke({ api: proxies.api.url, view: proxies.view.url });
  } finally {
    for (const { server } of Object.values(proxies)) server.close();
  }
}

const NO_SECRETS = [/\/a\/[0-9a-z]{26}/, new RegExp(KEY)];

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

async function expectFailure(mutations, message) {
  const { code, output } = await smokeAgainst(mutations);
  expect(output).toContain(message);
  expect(output).not.toContain("smoke: PASS");
  expect(code).toBe(1);
  for (const secret of NO_SECRETS) expect(output).not.toMatch(secret);
}

describe("scripts/smoke", () => {
  it("passes against both Workers and prints no view URL or key", async () => {
    const { code, output } = await smoke(workers.urls);
    expect(output.split("\n").filter((line) => line.startsWith("smoke: ok: view "))).toEqual([
      "smoke: ok: view HTTP publish: 200, published bytes, header set",
      "smoke: ok: view MCP publish: 200, published bytes, header set",
      "smoke: ok: view HEAD: 200, header set",
      "smoke: ok: view unknown link: 404, header set",
    ]);
    expect(output).toContain("smoke: PASS");
    expect(code).toBe(0);
    for (const secret of NO_SECRETS) expect(output).not.toMatch(secret);
  });

  it.each([
    ["an ACAO header", (r) => (r.headers["access-control-allow-origin"] = "*"), "forbidden header"],
    ["another Access-Control header", (r) => (r.headers["Access-Control-Allow-Credentials"] = "true"), "forbidden header"],
    ["a cookie", (r) => (r.headers["set-cookie"] = "a=1"), "forbidden header"],
    ["a Browser Integrity Check block", (r) => Object.assign(r, { status: 403, body: "error code: 1010" }), "(error code: 1010)"],
    ["publishing without a key", (r, q) => !q.headers.authorization && q.method === "POST" && q.url === "/v1/artifacts" && Object.assign(r, { status: 201 }), "without a key: status 201"],
    ["MCP publishing without a key", (r, q) => !q.headers.authorization && q.url === "/mcp" && (r.body = '{"result":{"isError":false}}'), "MCP publish without a key"],
    ["a view URL in metadata", (r, q) => q.method === "GET" && q.url.startsWith("/v1/artifacts/") && (r.body = r.body.replace("{", '{"viewUrl":"x",')), "no view URL"],
    ["a publish error", (r, q) => q.url === "/v1/artifacts" && q.headers.authorization && (r.status = 500), "HTTP publish: status 500"],
    ["a failing MCP tool", (r, q) => q.url === "/mcp" && q.headers.authorization && (r.body = r.body.replace('"isError":false', '"isError":true')), "MCP publish_artifact"],
    ["a placeholder Worker", (r) => (r.body = "Hello World"), "healthz"],
    ["links on another viewer", (r) => (r.body = r.body.replaceAll("https://spectral-view.local.", "https://spectral-view.other.")), "view HTTP publish: the view URL is not on the deployed viewer"],
  ])("fails on %s without leaking secrets", async (_name, mutate, message) => {
    await expectFailure({ api: mutate }, message);
  });

  it.each([
    ...SECURITY.map((name) => [`no ${name}`, (r) => delete r.headers[name], `header ${name} is missing or differs`]),
    ...SECURITY.map((name) => [`a changed ${name}`, (r) => (r.headers[name] += "x"), `header ${name} is missing or differs`]),
    ["a weaker CSP", (r) => (r.headers["content-security-policy"] = r.headers["content-security-policy"].replace("connect-src 'none'", "connect-src *")), "header content-security-policy"],
    ["a second Cache-Control line", (r) => (r.headers["cache-control"] = ["no-store", "public"]), "header cache-control"],
    ["an ACAO header", (r) => (r.headers["access-control-allow-origin"] = "*"), "view HTTP publish: response carries a forbidden header"],
    ["a cookie", (r) => (r.headers["set-cookie"] = "a=1"), "view HTTP publish: response carries a forbidden header"],
    ["a cookie on the 404 only", (r, q) => unknown(q) && (r.headers["set-cookie"] = "a=1"), "view unknown link: response carries a forbidden header"],
    ["changed bytes", (r, q) => q.method === "GET" && (r.body += " "), "body differs"],
    ["a server error", (r) => (r.status = 500), "view HTTP publish: status 500"],
    ["the placeholder Worker", (r) => Object.assign(r, { status: 200, headers: {}, body: "Hello World" }), "view HTTP publish: header content-security-policy"],
    ["a HEAD without the headers", (r, q) => q.method === "HEAD" && delete r.headers["referrer-policy"], "view HEAD: header referrer-policy"],
    ["a 404 without the headers", (r, q) => unknown(q) && delete r.headers["x-robots-tag"], "view unknown link: header x-robots-tag"],
    ["an unknown link answering 200", (r, q) => unknown(q) && (r.status = 200), "view unknown link: status 200"],
    ["artifact bytes in the 404", (r, q) => unknown(q) && (r.body = "<p>smoke mcp</p>"), "carries artifact bytes"],
  ])("fails on a viewer with %s without leaking secrets", async (_name, mutate, message) => {
    await expectFailure({ view: mutate }, message);
  });

  it("fails when the two links serve each other's bytes", async () => {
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
  it.each([
    ["another API host", ["https://evil.example"], [VIEW], "spectral-api"],
    ["a look-alike API host", [`${API}.evil.example`], [VIEW], "spectral-api"],
    ["no API deploy entry", [], [VIEW], "spectral-api"],
    ["no viewer deploy entry", [API], [], "spectral-view"],
    ["a look-alike viewer host", [API], [`${VIEW}.evil.example`], "spectral-view"],
    ["two viewer URLs", [API], [VIEW, "https://spectral-view.other.workers.dev"], "spectral-view"],
  ])("sends nothing anywhere given %s", async (_name, api, view, worker) => {
    const dir = await mkdtemp(`${tmpdir()}/smoke-output.`);
    const file = `${dir}/out.ndjson`;
    const entry = (worker_name, targets) => JSON.stringify({ type: "deploy", worker_name, targets });
    await writeFile(file, `${entry("spectral-api", api)}\n${entry("spectral-view", view)}\n`);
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

describe("feature flags in workerd with real outbound fetch", () => {
  it.each([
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

  it("smoke passes with the flag off when PostHog is failing", async () => {
    await withWorker(() => new Response("down", { status: 503 }), async (urls) => {
      const { code, output } = await smoke(urls);
      expect(output).toContain("smoke: flag spectral-example for e2e: off");
      expect(code).toBe(0);
    });
  });

  it("sends PostHog no header or field taken from the caller", async () => {
    const seen = [];
    await withWorker(posthog(() => true, seen), async ({ api: url }) => {
      const headers = {
        authorization: `Bearer ${KEY}`,
        cookie: "session=private",
        "user-agent": "private-agent/1",
        "x-forwarded-for": "203.0.113.9",
        referer: "https://spectral-view.local.workers.dev/a/abcdefghijklmnopqrstuvwxyz",
      };
      const response = await fetch(`${url}/healthz?link=private`, { headers });
      expect(await response.json()).toEqual({ status: "ok", example: true });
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
      expect(await response.json()).toEqual({ status: "ok" });
      expect(response.status).toBe(200);
      expect(Date.now() - started).toBeLessThan(2000);
    });
  });
});
