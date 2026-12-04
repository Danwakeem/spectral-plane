import { defineConfig } from "vitest/config";

// Chromium against both Workers under local 'npm run dev' (R-0003 §7 Task B 3).
export default defineConfig({
  // One file at a time: two pairs of dev servers starting together hit a SQLite
  // lock in their local storage.
  test: { include: ["workers/*/browser-test/**/*.test.mjs"], testTimeout: 30_000, fileParallelism: false },
});
