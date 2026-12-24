// Both real Workers in one local workerd, joined by the real service binding.
import { build } from "esbuild";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const require = createRequire(import.meta.url);
export const KEY = "view-test-key";
/** A key that is not `e2e`, for tests that need an agent's own page. */
export const AGENT_KEY = "view-agent-key";
/** The key that suspends accounts and takes down any page (R-0010 S2). */
export const FOUNDER_KEY = "view-founder-key";
export const VIEW_ORIGIN = "https://spectral-view.local.workers.dev";
export const API_ORIGIN = "https://spectral-api.local.workers.dev";
/** Stands in for the id the version metadata binding gives a deployed Worker. */
export const VERSION = "11111111-2222-4333-8444-555555555555";

/** The share metadata publishing requires, to put before a test page. */
export const META =
  '<title>t</title><meta name="description" content="d"><meta property="og:title" content="t"><meta property="og:description" content="d">';

const options = {
  bundle: true,
  format: "esm",
  write: false,
  conditions: ["workerd", "worker", "browser"],
  // "path": mimetext, inside the Agents SDK, imports the built-in by its bare name; workerd resolves it, as in Wrangler's bundle.
  external: ["cloudflare:*", "node:*", "async_hooks", "path"],
  // As Wrangler loads them (default rules, and "rules" in the API's config): the page preview's interface is an .html file read as text, and the look stylesheets it carries are .css files read as text.
  loader: { ".html": "text", ".css": "text" },
};

/** A Worker config's "alias", applied as Wrangler applies it: from the config's directory. */
function aliases(worker) {
  return {
    name: "alias",
    setup(plugin) {
      const config = readFile(`${ROOT}workers/${worker}/wrangler.jsonc`, "utf8").then(JSON.parse);
      plugin.onResolve({ filter: /.*/ }, async (args) => {
        const { alias = {} } = await config;
        return Object.hasOwn(alias, args.path) ? { path: require.resolve(alias[args.path], { paths: [`${ROOT}workers/${worker}`] }) } : null;
      });
    },
  };
}

/** The compatibility date a Worker deploys with, from its own config, so that a test runs under production's. */
export async function compatibilityDate(worker) {
  return JSON.parse(await readFile(`${ROOT}workers/${worker}/wrangler.jsonc`, "utf8")).compatibility_date;
}

/** Bundles a test's own Worker source, which may import the real modules. */
export async function bundleSource(contents) {
  const stdin = { contents, resolveDir: ROOT, loader: "js" };
  const result = await build({ ...options, stdin, plugins: [aliases("api")] });
  return result.outputFiles[0].text;
}

/** Every statement of every migration, in the order Wrangler applies them. */
export async function migrationStatements() {
  const dir = `${ROOT}workers/api/migrations`;
  const files = (await readdir(dir)).filter((name) => name.endsWith(".sql")).sort();
  const sql = await Promise.all(files.map((name) => readFile(`${dir}/${name}`, "utf8")));
  return sql
    .join("\n")
    .replace(/--.*$/gm, "")
    .split(";")
    .filter((statement) => statement.trim());
}

const bundles = new Map();
async function bundle(worker, entry = `workers/${worker}/src/index.ts`) {
  if (!bundles.has(entry)) {
    const result = await build({ ...options, entryPoints: [ROOT + entry], plugins: [aliases(worker)] });
    bundles.set(entry, result.outputFiles[0].text);
  }
  return bundles.get(entry);
}

/**
 * `outbound` receives every outbound request from the API;
 * `apiScript` replaces spectral-api for fault injection; `entries` bundles another
 * entry file for a Worker. `persist` keeps D1 and R2 in that directory, so that a
 * later instance (with `migrate: false`) finds them. `viewPort` fixes the viewer's
 * port, and `artifactOrigin` is the origin its CSP names.
 */
export async function startWorkers({
  outbound = () => new Response("no network", { status: 599 }),
  apiScript,
  entries = {},
  production = false,
  /** False: the Worker has no GitHub client secret, so sign-in answers "not set up". */
  signIn = true,
  /** False: the Worker has no Google client id or secret, so /auth/google answers "not set up". */
  google = signIn,
  persist,
  migrate = true,
  viewPort = 0,
  /** The further hosts the viewer takes for its own (its DEV_HOSTS). */
  viewDevHosts = "127.0.0.1,localhost",
  artifactOrigin: origin_,
  /** The origin the API builds links on (its VIEW_BASE), if not `production`'s or the local default: the viewer's own, for a browser. */
  viewBase: viewBase_,
  // The Images binding, as Miniflare simulates it (sharp). Off unless asked for: the API then has no IMAGES.
  images = false,
  // The rate limits (T-0238) of both configs, as Miniflare simulates the bindings. Off unless asked for: a suite sends
  // far more from its one address than one caller may. A number scales each limit: 0.5 is half of what is deployed.
  limits = false,
} = {}) {
  let output = "";
  // Asset settings come from the real config, so a changed one changes the tests.
  const { assets, vars: viewVars, ratelimits: viewLimits } = JSON.parse(await readFile(`${ROOT}workers/view/wrangler.jsonc`, "utf8"));
  const { vars: apiVars, compatibility_flags: apiFlags = [], assets: apiAssets, ratelimits: apiLimits } = JSON.parse(await readFile(`${ROOT}workers/api/wrangler.jsonc`, "utf8"));
  // `production`: the origins the deployed configs name, so that the links and the
  // CSP are the ones prod serves. Otherwise a local one, that no test depends on.
  const viewBase = viewBase_ ?? (production ? apiVars.VIEW_BASE : VIEW_ORIGIN);
  const artifactOrigin = origin_ ?? (production ? viewVars.ARTIFACT_ORIGIN : VIEW_ORIGIN);
  const limiting = (declared) => limits && { ratelimits: Object.fromEntries(declared.map((r) => [r.name, { namespace_id: r.namespace_id, simple: { ...r.simple, limit: Math.floor(r.simple.limit * Number(limits)) } }])) };
  const shared = { modules: true, outboundService: outbound };
  const dates = { api: await compatibilityDate("api"), view: await compatibilityDate("view") };
  const instance = new Miniflare(
    convertV4MiniflareOptions({
      ...(persist && { resourcePersistencePath: persist }),
      // Everything either Worker logs.
      handleStructuredLogs: (log) => (output += `${log.level} ${log.message}\n`),
      // The first worker answers on instance.ready.
      workers: [
        {
          ...shared,
          compatibilityDate: dates.api,
          name: "spectral-api",
          script: apiScript ?? (await bundle("api", entries.api)),
          unsafeDirectSockets: [{ port: 0 }],
          // The flags the real config names (OAuth's client metadata documents need global_fetch_strictly_public).
          compatibilityFlags: apiFlags,
          d1Databases: ["DB"],
          r2Buckets: ["ARTIFACTS"],
          kvNamespaces: ["OAUTH_KV"],
          ...limiting(apiLimits),
          ...(images && { images: { binding: "IMAGES" } }),
          // The built React app (T-0107), as the real config names it. It is built before the tests (vitest.build-app.ts).
          assets: {
            directory: `${ROOT}workers/api/${apiAssets.directory}`,
            binding: apiAssets.binding,
            assetConfig: { html_handling: apiAssets.html_handling },
            routerConfig: { has_user_worker: true, invoke_user_worker_ahead_of_assets: apiAssets.run_worker_first },
          },
          bindings: {
            PUBLISH_KEY_HASHES: JSON.stringify({
              e2e: createHash("sha256").update(KEY).digest("hex"),
              "agent:view": createHash("sha256").update(AGENT_KEY).digest("hex"),
              founder: createHash("sha256").update(FOUNDER_KEY).digest("hex"),
            }),
            VIEW_BASE: viewBase,
            // The app's own host, as deployed: a test reaches it by sending that Host header.
            APP_ORIGIN: apiVars.APP_ORIGIN,
            // The API is reached on a loopback port, which it answers only when told to (T-0235).
            DEV_HOSTS: "127.0.0.1,localhost",
            GITHUB_CLIENT_ID: apiVars.GITHUB_CLIENT_ID,
            HOUSE_GITHUB_ID: apiVars.HOUSE_GITHUB_ID,
            ...(signIn && { GITHUB_CLIENT_SECRET: "smoke-test-client-secret" }),
            ...(google && { GOOGLE_CLIENT_ID: apiVars.GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET: "smoke-test-google-secret" }),
            CF_VERSION_METADATA: { id: VERSION, tag: "", timestamp: "2026-01-01T00:00:00.000Z" },
          },
        },
        {
          ...shared,
          compatibilityDate: dates.view,
          name: "spectral-view",
          ...limiting(viewLimits),
          script: await bundle("view", entries.view),
          unsafeDirectSockets: [{ port: viewPort }],
          // Reached on a loopback port, which it treats as its own host only when told to (T-0236). VIEW_ORIGIN stands in for its workers.dev host.
          bindings: { ARTIFACT_ORIGIN: artifactOrigin, APP_ORIGIN: viewVars.APP_ORIGIN, VIEW_ORIGIN, DEV_HOSTS: viewDevHosts },
          assets: {
            directory: `${ROOT}workers/view/${assets.directory}`,
            binding: assets.binding,
            assetConfig: { html_handling: assets.html_handling },
            routerConfig: { has_user_worker: true, invoke_user_worker_ahead_of_assets: assets.run_worker_first },
          },
          serviceBindings: { API: { name: "spectral-api", entrypoint: "ViewResolver" } },
        },
      ],
    }),
  );
  try {
    await instance.ready;
  } catch (error) {
    // A start that failed (a taken port) must not leave workerd running: the caller may try again.
    await instance.dispose().catch(() => {});
    throw error;
  }
  const origin = async (name) => (await instance.unsafeGetDirectURL(name)).origin;
  const urls = { api: await origin("spectral-api"), view: await origin("spectral-view") };

  let db;
  let bucket;
  if (!apiScript) {
    db = await instance.getD1Database("DB", "spectral-api");
    bucket = await instance.getR2Bucket("ARTIFACTS", "spectral-api");
    if (migrate) for (const statement of await migrationStatements()) await db.prepare(statement).run();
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
