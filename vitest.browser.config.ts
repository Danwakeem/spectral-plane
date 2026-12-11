import { defineConfig } from "vitest/config";

// Chromium against both Workers under local 'npm run dev' (R-0003 §7 Task B 3).
// Files run side by side: each starts its own pair of dev servers, with its own
// ports and storage directories (browser-test/stack.mjs).
export default defineConfig({
  test: { include: ["workers/*/browser-test/**/*.test.mjs"], testTimeout: 30_000 },
});
