// Both Workers under local 'npm run dev', wired by the real service binding.
// Local only: no credential, no Cloudflare or PostHog call.
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { getPlatformProxy } from "wrangler";

const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
export const KEY = "browser-test-key";

async function freePort() {
  const server = createServer();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  await new Promise((resolve) => server.close(resolve));
  return port;
}

/** Creates the local D1 tables in the directory 'wrangler dev --persist-to' will read. */
async function migrate(state) {
  const platform = await getPlatformProxy({
    configPath: `${ROOT}workers/api/wrangler.jsonc`,
    persist: { path: `${state}/v3` },
    remoteBindings: false,
  });
  const sql = await readFile(`${ROOT}workers/api/migrations/0001_init.sql`, "utf8");
  for (const statement of sql.replace(/--.*$/gm, "").split(";")) {
    if (statement.trim()) await platform.env.DB.prepare(statement).run();
  }
  await platform.dispose();
}

export async function startStack() {
  const dir = await mkdtemp(`${tmpdir()}/view-browser.`);
  await mkdir(`${dir}/home`);
  const children = [];
  const logs = [];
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
  const stop = async () => {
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
    const child = spawn(
      "npm",
      ["run", script, "--", "--ip", "127.0.0.1", "--port", String(port), "--inspector-port", String(await freePort()), ...args],
      { cwd: ROOT, env, detached: true, stdio: ["ignore", "pipe", "pipe"] },
    );
    children.push(child);
    for (const stream of [child.stdout, child.stderr]) stream.on("data", (chunk) => logs.push(`[${script}] ${chunk}`));
  }

  async function ready(url, ok) {
    const deadline = Date.now() + 60_000;
    while (Date.now() < deadline) {
      try {
        if (ok(await fetch(url))) return;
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
    const [apiPort, viewPort] = [await freePort(), await freePort()];
    const api = `http://127.0.0.1:${apiPort}`;
    const view = `http://127.0.0.1:${viewPort}`;
    await dev("dev", apiPort, [
      "--persist-to", state,
      "--var", `PUBLISH_KEY_HASHES:${JSON.stringify({ "agent:browser": createHash("sha256").update(KEY).digest("hex") })}`,
      "--var", "POSTHOG_PROJECT_TOKEN:",
      "--var", `VIEW_BASE:${view}`,
    ]);
    await ready(`${api}/healthz`, (r) => r.ok);
    await dev("dev:view", viewPort, ["--var", `ARTIFACT_ORIGIN:${view}`]);
    // A 404 (not 500) for a well-formed id means the binding reaches the API.
    await ready(`${view}/a/${"0".repeat(26)}`, (r) => r.status === 404);

    async function publish(html) {
      const response = await fetch(`${api}/v1/artifacts`, {
        method: "POST",
        headers: { Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({ title: "browser test", html }),
      });
      if (response.status !== 201) throw new Error(`publish: ${response.status} ${await response.text()}`);
      return (await response.json()).viewUrl;
    }

    return { api, view, publish, logs, stop };
  } catch (error) {
    await stop();
    throw error;
  }
}
