// The share metadata example as each place documents it, published as written.
import { readFile } from "node:fs/promises";
import { afterAll, beforeAll, expect, it } from "vitest";
import { SHARE_METADATA_EXAMPLE } from "../../../packages/core/src/share-metadata.ts";
import { startWorkers } from "./workers.mjs";

let workers;
beforeAll(async () => {
  workers = await startWorkers();
});
afterAll(() => workers?.dispose());

const file = (path) => readFile(new URL(`../../../${path}`, import.meta.url), "utf8");

it.each([
  ["workers/api/README.md", (text) => /\*\*Share metadata\.\*\*[\s\S]*?```html\n([\s\S]*?)\n```/.exec(text)[1]],
  // The help is indented by two spaces.
  ["scripts/agent-publish", (text) => /with your own text:\n((?: {2}<.*\n)+)/.exec(text)[1].replace(/^ {2}/gm, "").trim()],
])("a page built from the example in %s publishes", async (path, extract) => {
  const example = extract(await file(path));
  expect(example).toBe(SHARE_METADATA_EXAMPLE);
  const page = `<!doctype html>\n<html>\n<head>\n<meta charset="utf-8">\n${example}\n</head>\n<body></body>\n</html>\n`;
  await expect(workers.publish(page)).resolves.toMatch(/^[0-9a-z]{26}$/);
});
