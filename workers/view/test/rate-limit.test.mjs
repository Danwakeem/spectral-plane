// Guessing links on the viewer (T-0238): an unknown link is counted against the client address, a page that exists is not. Both
// Workers as deployed, with their own rate limit bindings as Miniflare simulates them. Its window is by the clock, so the test asks
// until it is refused and only bounds how long that may take; the exact numbers are tested in workers/api/test/rate-limit.test.ts.
import { afterAll, beforeAll, expect, it } from "vitest";
import { RATE_LIMITS } from "../../../packages/core/src/rate-limit.ts";
import { startWorkers } from "./workers.mjs";

let workers;
beforeAll(async () => {
  workers = await startWorkers({ limits: true });
});
afterAll(() => workers?.dispose());

it("an address that asks for unknown links is refused, then for pages that exist too; a reader of a page is never counted", async () => {
  const real = await workers.publish("<!doctype html><title>t</title><meta name=\"description\" content=\"d\"><meta property=\"og:title\" content=\"t\"><meta property=\"og:description\" content=\"d\"><p>page</p>");
  // Cloudflare names the client in this header; Miniflare's direct socket leaves it to the caller.
  const get = (path) => fetch(workers.urls.view + path, { redirect: "manual", headers: { "cf-connecting-ip": "192.0.2.1" } });
  const limit = RATE_LIMITS.LIMIT_GUESS.limit;
  for (let i = 0; i < limit * 2; i++) expect((await get(`/a/${real}`)).status).toBe(200);

  const unknown = "0".repeat(26);
  let refused;
  let misses = 0;
  while (!refused && misses <= limit * 2) {
    const response = await get([`/a/${unknown}`, `/s/${unknown}`, `/i/${unknown}`][misses % 3]);
    if (response.status === 429) refused = response;
    else {
      expect(response.status).toBe(404);
      misses++;
    }
  }
  expect(misses).toBeGreaterThanOrEqual(limit);
  expect(refused.headers.get("retry-after")).toBe("60");
  expect(refused.headers.get("content-security-policy")).toContain("default-src 'none'");
  const known = await get(`/a/${real}`);
  expect(known.status).toBe(429);
  expect(await known.text()).toBe("Too many requests\n");
  // The files of the pages and the root are not links.
  expect((await get("/robots.txt")).status).toBe(200);
});
