// Both Workers under local 'npm run dev', wired by the real service binding.
// Local only: no credential, no Cloudflare call.
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { getPlatformProxy } from "wrangler";
import { writeApiTestConfig } from "../test/api-test-config.mjs";
import { META, migrationStatements } from "../test/workers.mjs";

const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
/** The API's config without its `browser` binding: no browser test may start a Chrome or call Browser Run (T-0110). */
const API_CONFIG = writeApiTestConfig(ROOT);
export const KEY = "browser-test-key";
/** The founder key of a stack that has a GitHub stand-in: it makes the personal keys of the people who sign in (T-0064). */
export const FOUNDER_KEY = "browser-test-founder-key";

export async function freePort() {
  const server = createServer();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  await new Promise((resolve) => server.close(resolve));
  return port;
}

/** A start-up failure that means the port was taken (Node's `listen`, or Miniflare's `ERR_ADDRESS_IN_USE`). */
export const isPortTaken = (error) =>
  ["EADDRINUSE", "ERR_ADDRESS_IN_USE"].includes(error?.code) || /address already in use/i.test(String(error?.message));

/**
 * Starts something that needs a port named beforehand (a viewer's origin goes into its own CSP): `start(port)` is called with a
 * free port, and when it fails because that port was taken in the gap before it bound, again on a new one, up to three tries (T-0191).
 * `pickPort`: how a port is chosen (a scratch harness may make the first choice a taken one).
 */
export async function onFreePort(start, { pickPort = freePort, tries = 3 } = {}) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await start(await pickPort());
    } catch (error) {
      if (!isPortTaken(error) || attempt >= tries) throw error;
    }
  }
}

/** A `node:http` server already listening on a port the system gave it: no gap between choosing and binding. */
export async function listenOnFreePort(server, host = "127.0.0.1") {
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, host, resolve);
  });
  return server;
}

/** Creates the local D1 tables in the directory 'wrangler dev --persist-to' will read. */
async function migrate(state) {
  const platform = await getPlatformProxy({
    configPath: API_CONFIG,
    persist: { path: `${state}/v3` },
    remoteBindings: false,
  });
  for (const statement of await migrationStatements()) await platform.env.DB.prepare(statement).run();
  await platform.dispose();
}

/**
 * `entries`: another entry script per Worker, as a path from this directory.
 * `artifactOrigin`: the origin the viewer's CSP names, if not its own (a proxy).
 * `github`: the address of a stand-in for GitHub (T-0063). The app is then reached as `app`, at `localhost` on the
 * API's port: a different site from the 127.0.0.1 stand-in, as GitHub is from the app.
 * `google`: the address of a stand-in for Google (T-0089): its authorization, token and key addresses, and a client id and secret.
 * `pickPort`: how a port is chosen (a test may make the first choice a taken one).
 * A port that `freePort` found can be taken by another process before Wrangler binds it (T-0138): when a dev server
 * says "Address already in use" or exits before it is ready, the pair is stopped and started again on new ports, up to three tries.
 */
export async function startStack(options = {}) {
  const tries = 3;
  for (let attempt = 1; ; attempt++) {
    try {
      return await startStackOnce(options);
    } catch (error) {
      if (!(error instanceof PortTaken) || attempt >= tries) throw error;
    }
  }
}

/** A dev server did not come up because its address was in use, or it ended before it was ready. */
class PortTaken extends Error {}

async function startStackOnce({ entries = {}, artifactOrigin, github, google, pickPort = freePort } = {}) {
  const script = (entry) => (entry ? [fileURLToPath(new URL(entry, import.meta.url))] : []);
  const dir = await mkdtemp(`${tmpdir()}/view-browser.`);
  await mkdir(`${dir}/home`);
  const children = [];
  const logs = [];
  let taken = false;
  /** Dev servers (by script) that have said "Ready on" for the port they were given: only then is an answer on that port theirs. */
  const bound = new Set();
  const env = {
    PATH: process.env.PATH,
    HOME: `${dir}/home`,
    TMPDIR: process.env.TMPDIR ?? tmpdir(),
    CI: "true",
    WRANGLER_SEND_METRICS: "false",
    WRANGLER_REGISTRY_PATH: `${dir}/registry`,
    CLOUDFLARE_CF_FETCH_ENABLED: "false",
  };

  // Each dev server leads its own process group, so that stopping kills all of it.
  let stopped = false;
  const stop = async () => {
    stopped = true;
    for (const child of children) {
      try {
        process.kill(-child.pid, "SIGKILL");
      } catch {
        // Already gone.
      }
    }
    await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  };

  async function dev(script, port, args) {
    // The API runs `wrangler dev` on the config without the browser binding (a second --config would not replace the first).
    const [command, base] = script === "dev" ? ["npx", ["--no-install", "wrangler", "dev", "--config", API_CONFIG]] : ["npm", ["run", script, "--"]];
    const child = spawn(
      command,
      [...base, "--ip", "127.0.0.1", "--port", String(port), "--inspector-port", String(await freePort()), ...args],
      { cwd: ROOT, env, detached: true, stdio: ["ignore", "pipe", "pipe"] },
    );
    children.push(child);
    for (const stream of [child.stdout, child.stderr]) {
      let tail = "";
      stream.on("data", (chunk) => {
        logs.push(`[${script}] ${chunk}`);
        tail = (tail + chunk).slice(-300);
        if (tail.includes(`Ready on http://127.0.0.1:${port}`)) bound.add(script);
        if (/address already in use|EADDRINUSE/i.test(String(chunk))) taken = true;
      });
    }
    child.on("exit", () => {
      // A dev server never ends by itself while the stack is up: it ended before it was ready.
      if (!stopped) taken = true;
    });
  }

  /** `script`: the dev server whose answer is wanted. Another stack may have taken the port in the gap after `freePort` and answer the same, so its own "Ready on" line is required too. */
  async function ready(url, ok, script) {
    const deadline = Date.now() + 55_000;
    while (Date.now() < deadline) {
      if (taken) throw new PortTaken(`a dev server did not start (address in use, or it exited): ${url}\n${logs.join("")}`);
      try {
        // A dev server whose build failed accepts the request and never answers.
        if (bound.has(script) && ok(await fetch(url, { signal: AbortSignal.timeout(10_000) }))) return;
      } catch {
        // Not listening yet.
      }
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
    throw new Error(`not ready: ${url}\n${logs.join("")}`);
  }

  try {
    const state = `${dir}/state`;
    await migrate(state);
    const [apiPort, viewPort] = [await pickPort(), await pickPort()];
    const api = `http://127.0.0.1:${apiPort}`;
    const view = `http://127.0.0.1:${viewPort}`;
    const app = `http://localhost:${apiPort}`;
    await dev("dev", apiPort, [
      ...script(entries.api),
      "--persist-to", state,
      "--var", `PUBLISH_KEY_HASHES:${JSON.stringify({
        "agent:browser": createHash("sha256").update(KEY).digest("hex"),
        ...(github ? { founder: createHash("sha256").update(FOUNDER_KEY).digest("hex") } : {}),
      })}`,
      "--var", `VIEW_BASE:${view}`,
      // Both local names the API is reached by: it answers on no other host than its own unless told to (T-0235).
      "--var", "DEV_HOSTS:127.0.0.1,localhost",
      ...(github
        ? [
            "--var", `APP_ORIGIN:${app}`,
            "--var", "GITHUB_CLIENT_SECRET:browser-test-client-secret",
            "--var", "EMAIL_MATCH_KEY:browser-test-email-key",
            "--var", `GITHUB_WEB_URL:${github}`,
            "--var", `GITHUB_API_URL:${github}`,
          ]
        : []),
      ...(google
        ? [
            "--var", "GOOGLE_CLIENT_ID:1234567890-browser.apps.googleusercontent.com",
            "--var", "GOOGLE_CLIENT_SECRET:browser-test-google-secret",
            "--var", `GOOGLE_AUTHORIZE_URL:${google}/o/oauth2/v2/auth`,
            "--var", `GOOGLE_TOKEN_URL:${google}/token`,
            "--var", `GOOGLE_KEYS_URL:${google}/certs`,
          ]
        : []),
    ]);
    await ready(`${api}/healthz`, (r) => r.ok, "dev");
    // The viewer stores nothing, but its dev server still opens local storage: one
    // directory per stack, so that test files can run side by side.
    await dev("dev:view", viewPort, [
      ...script(entries.view),
      "--persist-to", `${dir}/view-state`,
      "--var", `ARTIFACT_ORIGIN:${artifactOrigin ?? view}`,
      // Its own hosts besides the deployed ones: it takes no other name for itself unless told to (T-0236).
      "--var", "DEV_HOSTS:127.0.0.1,localhost",
    ]);
    // A 404 (not 500) for a well-formed id means the binding reaches the API.
    await ready(`${view}/a/${"0".repeat(26)}`, (r) => r.status === 404, "dev:view");

    async function publish(html) {
      const response = await fetch(`${api}/v1/artifacts`, {
        method: "POST",
        headers: { Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" },
        // With the share metadata publishing requires, after the doctype so that the page's mode is unchanged.
        body: JSON.stringify({ title: "browser test", html: html.replace(/^(?:<!doctype html>)?/i, (doctype) => doctype + META) }),
      });
      if (response.status !== 201) throw new Error(`publish: ${response.status} ${await response.text()}`);
      return (await response.json()).viewUrl;
    }

    // Reads the local database, for what a test cannot ask the product: the id an account was given when it signed in.
    async function query(sql, ...binds) {
      const platform = await getPlatformProxy({
        configPath: API_CONFIG,
        persist: { path: `${state}/v3` },
        remoteBindings: false,
      });
      try {
        return (await platform.env.DB.prepare(sql).bind(...binds).all()).results;
      } finally {
        await platform.dispose();
      }
    }

    return { api, app, view, publish, query, logs, stop };
  } catch (error) {
    await stop();
    throw error;
  }
}
