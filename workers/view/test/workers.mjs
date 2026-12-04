// Both real Workers in one local workerd, joined by the real service binding.
import { build } from "esbuild";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
export const KEY = "view-test-key";
export const VIEW_ORIGIN = "https://spectral-view.local.workers.dev";
export const API_ORIGIN = "https://spectral-api.local.workers.dev";

const options = {
  bundle: true,
  format: "esm",
  write: false,
  conditions: ["workerd", "worker", "browser"],
  external: ["cloudflare:*", "node:*", "async_hooks"],
};

/** Bundles a test's own Worker source, which may import the real modules. */
export async function bundleSource(contents) {
  const result = await build({ ...options, stdin: { contents, resolveDir: ROOT, loader: "js" } });
  return result.outputFiles[0].text;
}

const bundles = new Map();
async function bundle(worker) {
  if (!bundles.has(worker)) {
    const result = await build({ ...options, entryPoints: [`${ROOT}workers/${worker}/src/index.ts`] });
    bundles.set(worker, result.outputFiles[0].text);
  }
  return bundles.get(worker);
}

/**
 * `outbound` receives every outbound request (PostHog's, from the API);
 * `apiScript` replaces spectral-api for fault injection.
 */
export async function startWorkers({ outbound = () => new Response("no network", { status: 599 }), apiScript } = {}) {
  let output = "";
  const shared = { modules: true, compatibilityDate: "2026-11-01", outboundService: outbound };
  const instance = new Miniflare(
    convertV4MiniflareOptions({
      // Everything either Worker logs.
      handleStructuredLogs: (log) => (output += `${log.level} ${log.message}\n`),
      // The first worker answers on instance.ready.
      workers: [
        {
          ...shared,
          name: "spectral-api",
          script: apiScript ?? (await bundle("api")),
          unsafeDirectSockets: [{ port: 0 }],
          d1Databases: ["DB"],
          r2Buckets: ["ARTIFACTS"],
          bindings: {
            PUBLISH_KEY_HASHES: JSON.stringify({ e2e: createHash("sha256").update(KEY).digest("hex") }),
            VIEW_BASE: VIEW_ORIGIN,
            POSTHOG_PROJECT_TOKEN: "phc_test",
          },
        },
        {
          ...shared,
          name: "spectral-view",
          script: await bundle("view"),
          unsafeDirectSockets: [{ port: 0 }],
          bindings: { ARTIFACT_ORIGIN: VIEW_ORIGIN },
          serviceBindings: { API: { name: "spectral-api", entrypoint: "ViewResolver" } },
        },
      ],
    }),
  );
  await instance.ready;
  const origin = async (name) => (await instance.unsafeGetDirectURL(name)).origin;
  const urls = { api: await origin("spectral-api"), view: await origin("spectral-view") };

  let db;
  let bucket;
  if (!apiScript) {
    db = await instance.getD1Database("DB", "spectral-api");
    bucket = await instance.getR2Bucket("ARTIFACTS", "spectral-api");
    const sql = await readFile(`${ROOT}workers/api/migrations/0001_init.sql`, "utf8");
    for (const statement of sql.replace(/--.*$/gm, "").split(";")) {
      if (statement.trim()) await db.prepare(statement).run();
    }
  }

  /** Publishes over HTTP and returns the link id. */
  async function publish(html) {
    const response = await fetch(`${urls.api}/v1/artifacts`, {
      method: "POST",
      headers: { Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ title: "view test", html }),
    });
    const body = await response.json();
    if (response.status !== 201) throw new Error(`publish: ${response.status}`);
    return new URL(body.viewUrl).pathname.slice("/a/".length);
  }

  return { instance, urls, db, bucket, publish, output: () => output, dispose: () => instance.dispose() };
}
