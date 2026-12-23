// Guessing links on the viewer (T-0238): an unknown link is counted against the client address, a page that exists is not. Both
// Workers as deployed, with their own rate limit bindings as Miniflare simulates them. Its window is by the clock, so the test asks
// until it is refused and only bounds how long that may take; the exact numbers are tested in workers/api/test/rate-limit.test.ts.
import { afterAll, beforeAll, expect, it } from "vitest";
import { RATE_LIMITS } from "../../../packages/core/src/rate-limit.ts";
import viewer from "../src/index.ts";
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
  // A page's script may read the refusal of its data address, as it may the other answers there (T-0244). No other address says so.
  const data = await get(`/s/${real}`);
  expect([data.status, data.headers.get("access-control-allow-origin")]).toEqual([429, "*"]);
  expect(known.headers.get("access-control-allow-origin")).toBeNull();
});

// T-0244: the same limit on a connected domain, which has a route of its own. The domain's row is written by hand, as in sites.test.mjs.
it("an address that guesses links on a connected domain is refused there too", async () => {
  await workers.db.prepare("INSERT INTO accounts (id, created_at) VALUES ('owner-l', '2026-12-01T00:00:00.000Z')").run();
  await workers.db.prepare("INSERT INTO domains (id, owner, hostname, token, state, held, created_by, created_at) VALUES ('d1', 'owner-l', 'pages.example.com', 'tok', 'live', 1, 'x', ?)").bind("2026-12-01T00:00:00.000Z").run();
  const domain = await workers.instance.getWorker("spectral-view");
  const get = (path) => domain.fetch(`https://pages.example.com${path}`, { redirect: "manual", headers: { "cf-connecting-ip": "192.0.2.77" } });
  const limit = RATE_LIMITS.LIMIT_GUESS.limit;
  let status;
  let misses = 0;
  while (status !== 429 && misses <= limit * 2) {
    status = (await get(`/a/${"1".repeat(26)}`)).status;
    if (status !== 429) {
      expect(status).toBe(404);
      misses++;
    }
  }
  expect(status).toBe(429);
  expect(misses).toBeGreaterThanOrEqual(limit);
  const data = await get(`/s/${"1".repeat(26)}`);
  expect([data.status, data.headers.get("access-control-allow-origin")]).toEqual([429, "*"]);
});

// T-0244: the viewer's own code, with a binding Miniflare cannot simulate: one that fails. An unknown link stays a plain 404, however often.
it.each([
  ["throws", () => { throw new Error("no counter"); }],
  ["rejects", () => Promise.reject(new Error("no counter"))],
])("a binding that %s refuses nobody", async (_how, fail) => {
  let asked = 0;
  const env = {
    API: { resolvePage: async () => null },
    ARTIFACT_ORIGIN: "https://speck.page",
    APP_ORIGIN: "https://app.speck.page",
    LIMIT_GUESS: { limit: () => (asked++, fail()) },
  };
  for (let i = 0; i < 3; i++) {
    const response = await viewer.fetch(new Request(`https://speck.page/a/${"2".repeat(26)}`, { headers: { "cf-connecting-ip": "192.0.2.99" } }), env);
    expect(response.status).toBe(404);
  }
  expect(asked).toBe(3);
});
