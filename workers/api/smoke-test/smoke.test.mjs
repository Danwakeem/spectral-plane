// scripts/smoke (the deploy.yml smoke step) against the real Worker code in
// local workerd, and against the same Worker with deliberately broken responses.
import { build } from "esbuild";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const path = (p) => fileURLToPath(new URL(p, import.meta.url));
const KEY = "smoke-test-key";
let mf;
let workerUrl;

beforeAll(async () => {
  const bundle = await build({
    entryPoints: [path("../src/index.ts")],
    bundle: true,
    format: "esm",
    write: false,
    conditions: ["workerd", "worker", "browser"],
    external: ["cloudflare:*", "node:*"],
  });
  mf = new Miniflare(convertV4MiniflareOptions({
    modules: true,
    script: bundle.outputFiles[0].text,
    compatibilityDate: "2026-11-01",
    d1Databases: ["DB"],
    r2Buckets: ["ARTIFACTS"],
    bindings: {
      PUBLISH_KEY_HASHES: JSON.stringify({ e2e: createHash("sha256").update(KEY).digest("hex") }),
      VIEW_BASE: "https://spectral-view.local.workers.dev",
    },
  }));
  workerUrl = (await mf.ready).origin;
  const db = await mf.getD1Database("DB");
  const sql = await readFile(path("../migrations/0001_init.sql"), "utf8");
  for (const statement of sql.replace(/--.*$/gm, "").split(";")) {
    if (statement.trim()) await db.prepare(statement).run();
  }
});
afterAll(() => mf?.dispose());

function smoke(url, env = {}) {
  return new Promise((resolve) => {
    execFile(
      "bash",
      [path("../../../scripts/smoke")],
      { env: { PATH: process.env.PATH, TMPDIR: process.env.TMPDIR, E2E_PUBLISH_KEY: KEY, SMOKE_LOCAL_URL: url, SMOKE_RETRY_SECONDS: "0", ...env } },
      (error, stdout, stderr) => resolve({ code: error ? error.code : 0, output: stdout + stderr }),
    );
  });
}

/** Serves the Worker through a proxy that can alter each response. */
async function smokeAgainst(mutate) {
  const proxy = createServer(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const upstream = await fetch(workerUrl + request.url, {
      method: request.method,
      headers: Object.fromEntries(Object.entries(request.headers).filter(([k]) => !["host", "connection", "content-length"].includes(k))),
      body: chunks.length ? Buffer.concat(chunks) : undefined,
    });
    const reply = {
      status: upstream.status,
      headers: { "content-type": upstream.headers.get("content-type") ?? "text/plain" },
      body: await upstream.text(),
    };
    mutate(reply, request);
    response.writeHead(reply.status, reply.headers).end(reply.body);
  });
  await new Promise((resolve) => proxy.listen(0, "127.0.0.1", resolve));
  try {
    return await smoke(`http://127.0.0.1:${proxy.address().port}`);
  } finally {
    proxy.close();
  }
}

const NO_SECRETS = [/\/a\/[0-9a-z]{26}/, new RegExp(KEY)];

describe("scripts/smoke", () => {
  it("passes against the Worker and prints no view URL or key", async () => {
    const { code, output } = await smoke(workerUrl);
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
  ])("fails on %s without leaking secrets", async (_name, mutate, message) => {
    const { code, output } = await smokeAgainst(mutate);
    expect(output).toContain(message);
    expect(code).toBe(1);
    for (const secret of NO_SECRETS) expect(output).not.toMatch(secret);
  });

  it.each([
    ["another host", "https://evil.example"],
    ["a look-alike host", "https://spectral-api.x.workers.dev.evil.example"],
    ["no deploy entry", null],
  ])("refuses to send the key to %s", async (_name, target) => {
    const { writeFile, mkdtemp, rm } = await import("node:fs/promises");
    const { tmpdir } = await import("node:os");
    const dir = await mkdtemp(`${tmpdir()}/smoke-output.`);
    const file = `${dir}/out.ndjson`;
    await writeFile(file, target ? JSON.stringify({ type: "deploy", worker_name: "spectral-api", targets: [target] }) : "{}");
    try {
      const { code, output } = await smoke("", { WRANGLER_OUTPUT_FILE_PATH: file });
      expect(code).toBe(1);
      expect(output).toContain("no single spectral-api workers.dev URL");
    } finally {
      await rm(dir, { recursive: true });
    }
  });
});
