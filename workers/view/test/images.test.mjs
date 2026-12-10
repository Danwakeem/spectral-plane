// Preview images (R-0005 §7, T-0040) through both real Workers: added at the API,
// served by the viewer at /i/. The headers are written out in view.test.mjs too;
// here they are what the page's own answer carries, which that file pins.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { newLinkId } from "../../../packages/core/src/ids.ts";
import { AGENT_KEY, KEY, META, startWorkers, VIEW_ORIGIN } from "./workers.mjs";

/** The flag's answer: "on", "off", "e2e" (only for e2e) or "down" (PostHog unreachable). */
const posthog = (mode) => async (request) => {
  if (mode === "down") return new Response("down", { status: 503 });
  const { distinct_id, flag_keys_to_evaluate: keys } = await request.json();
  const enabled = mode === "on" || (mode === "e2e" && distinct_id === "e2e");
  return Response.json({ flags: { [keys[0]]: { enabled } }, errorsWhileComputingFlags: false });
};

// Bytes no text decoding would keep: every value, after each signature.
const BYTES = Uint8Array.from({ length: 256 }, (_, i) => i);
export const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...BYTES]);
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, ...BYTES]);

const call = async (workers, key, path, body) => {
  const response = await fetch(workers.urls.api + path, {
    method: body === undefined ? "GET" : "POST",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: response.status, body: await response.json() };
};
const publish = async (workers, key, html) => {
  const { status, body } = await call(workers, key, "/v1/artifacts", { title: "t", html });
  expect(status).toBe(201);
  return { id: body.artifactId, path: new URL(body.viewUrl).pathname };
};
const add = (workers, key, id, bytes) =>
  call(workers, key, `/v1/artifacts/${id}/images`, { imageBase64: Buffer.from(bytes).toString("base64") });

/** An answer of the viewer, comparable: status, headers (less the transport's) and bytes. */
async function view(workers, path, method = "GET") {
  const response = await fetch(workers.urls.view + path, { method });
  const headers = Object.fromEntries(
    [...response.headers].filter(([name]) => !["date", "connection", "keep-alive", "content-length", "transfer-encoding"].includes(name)),
  );
  return { status: response.status, headers, bytes: new Uint8Array(await response.arrayBuffer()) };
}

/** A page's answer with another content type: the headers an image must have. */
const asType = (page, type) => ({ ...page.headers, "content-type": type });

async function expectImage(workers, path, bytes, type, page) {
  expect(await view(workers, path)).toEqual({ status: 200, headers: asType(page, type), bytes });
  expect(await view(workers, path, "HEAD")).toEqual({ status: 200, headers: asType(page, type), bytes: new Uint8Array() });
}

const pathOf = (imageUrl) => {
  expect(imageUrl).toMatch(/^[^?#]*\/i\/[0-9a-hjkmnp-tv-z]{26}$/);
  expect(imageUrl.startsWith(`${VIEW_ORIGIN}/i/`)).toBe(true);
  return new URL(imageUrl).pathname;
};

describe("the viewer's /i/", () => {
  let workers;
  beforeAll(async () => {
    workers = await startWorkers({ outbound: posthog("on") });
  });
  afterAll(() => workers?.dispose());

  it("serves a PNG and a JPEG as their own bytes and type, with the page's header set, for GET and HEAD", async () => {
    const mine = await publish(workers, AGENT_KEY, `${META}<p>x</p>`);
    const page = await view(workers, mine.path);
    expect(page.headers["content-security-policy"]).toContain("sandbox allow-scripts; default-src 'none'");
    for (const [bytes, type] of [[PNG, "image/png"], [JPEG, "image/jpeg"]]) {
      const { status, body } = await add(workers, AGENT_KEY, mine.id, bytes);
      expect([status, Object.keys(body)]).toEqual([201, ["imageUrl"]]);
      await expectImage(workers, pathOf(body.imageUrl), bytes, type, page);
    }
  });

  it("logs the fixed line for an image, and no image address", async () => {
    const mine = await publish(workers, AGENT_KEY, `${META}<p>x</p>`);
    const path = pathOf((await add(workers, AGENT_KEY, mine.id, PNG)).body.imageUrl);
    expect((await view(workers, path)).status).toBe(200);
    // The log arrives after the answer.
    await expect.poll(() => workers.output()).toContain('log {"event":"image","status":201}');
    expect(workers.output()).not.toContain(path.slice("/i/".length));
  });

  it("answers an unknown, malformed or other-method request as it does for a page", async () => {
    const mine = await publish(workers, AGENT_KEY, `${META}<p>x</p>`);
    const path = pathOf((await add(workers, AGENT_KEY, mine.id, PNG)).body.imageUrl);
    const unknown = await view(workers, `/a/${newLinkId()}`);
    expect(unknown.status).toBe(404);
    const imageId = path.slice("/i/".length);
    const linkId = mine.path.slice("/a/".length);
    // An image id opens no page, and a link id no image.
    for (const other of [`/i/${newLinkId()}`, "/i/", "/i/x", `/i/${imageId.toUpperCase()}`, `${path}/`, `${path}.png`, `/a/${imageId}`, `/i/${linkId}`]) {
      expect(await view(workers, other), other).toEqual(unknown);
    }
    expect((await view(workers, path, "POST")).status).toBe(405);
  });

  it("makes a taken-down page's images the usual 404, and restores them with it", async () => {
    const mine = await publish(workers, AGENT_KEY, `${META}<p>x</p>`);
    const other = await publish(workers, AGENT_KEY, `${META}<p>y</p>`);
    const paths = [];
    for (const [id, bytes] of [[mine.id, PNG], [mine.id, JPEG], [other.id, PNG]]) {
      paths.push(pathOf((await add(workers, AGENT_KEY, id, bytes)).body.imageUrl));
    }
    const page = await view(workers, mine.path);
    const unknown = await view(workers, `/i/${newLinkId()}`);
    const down = await call(workers, AGENT_KEY, `/v1/artifacts/${mine.id}/take-down`, {});
    expect(down.status).toBe(201);
    for (const method of ["GET", "HEAD"]) {
      const gone = await view(workers, `/i/${newLinkId()}`, method);
      expect(await view(workers, paths[0], method)).toEqual(gone);
      expect(await view(workers, paths[1], method)).toEqual(gone);
    }
    expect(unknown.status).toBe(404);
    expect((await view(workers, paths[2])).status).toBe(200);
    // Added while the page is down: stored, not shown.
    const late = pathOf((await add(workers, AGENT_KEY, mine.id, PNG)).body.imageUrl);
    expect(await view(workers, late)).toEqual(unknown);
    expect((await call(workers, AGENT_KEY, `/v1/artifacts/${mine.id}/put-back`, { takedownId: down.body.takedownId })).status).toBe(200);
    await expectImage(workers, paths[0], PNG, "image/png", page);
    await expectImage(workers, paths[1], JPEG, "image/jpeg", page);
    await expectImage(workers, late, PNG, "image/png", page);
  });
});

describe("images and the flag, over the same stored data", () => {
  let persist;
  beforeAll(async () => {
    persist = await mkdtemp(`${tmpdir()}/images.`);
  });
  afterAll(() => rm(persist, { recursive: true, force: true }));

  const using = async (options, run) => {
    const workers = await startWorkers({ persist, ...options });
    try {
      return await run(workers);
    } finally {
      await workers.dispose();
    }
  };

  // Criteria 10 and 11 share one history: images were on, then stopped, then the
  // Workers were rolled back to before there were any.
  let theirs, e2e;
  const html = (url) => `<!doctype html>${META}<meta property="og:image" content="${url}">\n<p>é</p>`;
  const named = async (workers, key) => {
    const made = await publish(workers, key, `${META}<p>first</p>`);
    const { status, body } = await add(workers, key, made.id, PNG);
    expect(status).toBe(201);
    const revised = await call(workers, key, `/v1/artifacts/${made.id}/versions`, { baseVersion: 1, html: html(body.imageUrl) });
    expect(revised.status).toBe(201);
    return { ...made, image: pathOf(body.imageUrl), html: html(body.imageUrl) };
  };
  const counts = async (workers) => [
    await workers.db.prepare("SELECT COUNT(*) AS n FROM images").first("n"),
    (await workers.bucket.list()).objects.filter((o) => o.key.includes("/images/")).length,
  ];

  it("refuses every key but e2e while the flag is on for e2e only, and stores nothing", async () => {
    await using({ outbound: posthog("e2e") }, async (workers) => {
      const page = await publish(workers, AGENT_KEY, `${META}<p>x</p>`);
      const refused = await add(workers, AGENT_KEY, page.id, PNG);
      expect(refused).toEqual({ status: 404, body: { error: { code: "not_found", message: "adding preview images is switched off right now" } } });
      expect(await counts(workers)).toEqual([0, 0]);
      e2e = await named(workers, KEY);
      expect(await counts(workers)).toEqual([1, 1]);
    });
    // A non-e2e page names its image, from when images were on for everyone.
    await using({ outbound: posthog("on"), migrate: false }, async (workers) => {
      theirs = await named(workers, AGENT_KEY);
    });
  });

  it.each([["off"], ["down"]])("with the flag %s: adds nothing, and still serves, hides and restores page and image", async (mode) => {
    await using({ outbound: posthog(mode), migrate: false }, async (workers) => {
      const before = await counts(workers);
      expect(await add(workers, AGENT_KEY, theirs.id, JPEG)).toMatchObject({ status: 404, body: { error: { code: "not_found" } } });
      expect(await counts(workers)).toEqual(before);

      const bytes = new TextEncoder().encode(theirs.html);
      const served = async () => {
        for (const method of ["GET", "HEAD"]) {
          const page = await view(workers, theirs.path, method);
          expect([page.status, page.bytes]).toEqual([200, method === "GET" ? bytes : new Uint8Array()]);
        }
        await expectImage(workers, theirs.image, PNG, "image/png", await view(workers, theirs.path));
      };
      await served();
      const down = await call(workers, AGENT_KEY, `/v1/artifacts/${theirs.id}/take-down`, {});
      for (const method of ["GET", "HEAD"]) {
        expect((await view(workers, theirs.path, method)).status).toBe(404);
        expect((await view(workers, theirs.image, method)).status).toBe(404);
      }
      await call(workers, AGENT_KEY, `/v1/artifacts/${theirs.id}/put-back`, { takedownId: down.body.takedownId });
      await served();
    });
  });

  it("can be rolled back to the Workers from before images: the page keeps its bytes, and /i/ is a 404", async () => {
    const fixtures = "workers/view/test/fixtures/before-images";
    const entries = { api: `${fixtures}/api.mjs`, view: `${fixtures}/view.mjs` };
    // The old API has no HTTP routes here, so nothing is migrated or published through it.
    await using({ entries, migrate: false }, async (workers) => {
      expect((await fetch(`${workers.urls.api}/healthz`)).status).toBe(404);
      const page = await view(workers, e2e.path);
      expect([page.status, page.bytes]).toEqual([200, new TextEncoder().encode(e2e.html)]);
      expect((await view(workers, e2e.path, "HEAD")).status).toBe(200);
      for (const method of ["GET", "HEAD"]) {
        const unknown = await view(workers, `/a/${newLinkId()}`, method);
        expect(unknown.status).toBe(404);
        expect(await view(workers, e2e.image, method)).toEqual(unknown);
      }
      expect(await counts(workers)).toEqual([2, 2]);
    });
  });
});
