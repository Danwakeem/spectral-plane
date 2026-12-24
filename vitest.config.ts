import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
import { writeApiTestConfig } from "./workers/view/test/api-test-config.mjs";

const path = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

// The API's config without its `browser` (T-0110) and `ai` (T-0257) bindings: see workers/view/test/api-test-config.mjs.
const testConfig = () => writeApiTestConfig(path("./"));

// Everything is local: workerd with local D1 and R2. No Cloudflare account or credential.
export default defineConfig({
  test: {
    globalSetup: [path("vitest.build-app.ts")],
    projects: [
      {
        plugins: [
          cloudflareTest(async () => ({
            wrangler: { configPath: testConfig() },
            remoteBindings: false,
            miniflare: {
              // No test reaches the network: anything not stubbed per test fails.
              outboundService: () => new Response("no network in tests", { status: 599 }),
              bindings: {
                // The tests' stand-in for the Worker's own workers.dev host (ORIGIN in workers/api/test/helpers.ts).
                API_ORIGIN: "https://spectral-api.example.workers.dev",
                // Test-only: the real one is a Worker secret. GitHub itself is stubbed per test (sign-in.test.ts).
                GITHUB_CLIENT_SECRET: "test-client-secret",
                // Test-only: the real one is a Worker secret (R-0012).
                EMAIL_MATCH_KEY: "test-email-match-key",
                // Test-only keys; production hashes are a Worker secret.
                PUBLISH_KEY_HASHES: JSON.stringify({
                  "agent:test": sha256("test-publish-key"),
                  "agent:other": sha256("other-publish-key"),
                  e2e: sha256("e2e-publish-key"),
                  founder: sha256("founder-test-key"),
                }),
                TEST_SDK_HEADERS: readFileSync(path("workers/view/assets/_headers"), "utf8"),
                TEST_MIGRATIONS: await readD1Migrations(path("workers/api/migrations")),
              },
            },
          })),
        ],
        test: { name: "workers", include: ["workers/api/test/**/*.test.ts"] },
      },
      // Runs scripts/smoke against the bundled Worker served by Miniflare.
      // Most of its tests run concurrently, so
      // each may take much longer than alone. Tests that measure time, or have a short stale budget, run alone.
      // The limit is a budget for a script that runs from its start in every case and grows with every step added to it:
      // the full pass took 23 s of the former 30 s on a normal CI runner, and ran out on a slower one (pull request #194).
      // A hang is still caught long before this: scripts/smoke caps every request at 20 s and every gate at its stale budget.
      { test: { name: "smoke", environment: "node", include: ["workers/*/smoke-test/**/*.test.mjs"], testTimeout: 90_000, hookTimeout: 120_000 } },
      // spectral-view and spectral-api together, joined by the real service binding.
      // Its tests start real Workers, some several times over, and CI runs the script suites beside them:
      // one that takes 2 seconds alone passed the default 5 on a busy runner (main, 2026-12-11).
      // Setup hooks start the Workers, since T-0107 with the app's assets: on a busy runner a hook passed
      // the default 10 seconds (smoke, then state.test.mjs, 2026-12-15), so both projects give hooks 120.
      { test: { name: "view", environment: "node", include: ["workers/view/test/**/*.test.mjs"], testTimeout: 30_000, hookTimeout: 120_000 } },
    ],
  },
});
