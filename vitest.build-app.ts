// The Worker imports the built app's manifest and the tests serve its files as Static Assets, so the app must be built before any
// project runs. CI builds it in its own step first (npm run build:app); this only builds it for a developer who has not.
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

export default function setup() {
  if (existsSync(fileURLToPath(new URL("workers/api/app-dist/.vite/manifest.json", import.meta.url)))) return;
  execFileSync("npm", ["run", "build:app"], { cwd: fileURLToPath(new URL(".", import.meta.url)), stdio: "inherit" });
}
