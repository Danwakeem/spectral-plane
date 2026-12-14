// spectral-view (R-0003 §7 Task B criteria 1 and 2) against the real spectral-api
// over a real service binding in local workerd.
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { request as httpRequest } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { newLinkId } from "../../../packages/core/src/ids.ts";
import viewer from "../src/index.ts";
import { bundleSource, KEY, META, startWorkers, VIEW_ORIGIN } from "./workers.mjs";

// R-0003 §1.5, written out here so the test does not trust the code's constants.
const securityHeaders = (origin) => ({
  "content-security-policy":
    `sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline' ${origin}/_sdk/; ` +
    `style-src 'unsafe-inline' ${origin}/_sdk/; img-src data: blob: ${origin}/_sdk/ ${origin}/i/; font-src data: ${origin}/_sdk/; ` +
    `media-src data: blob:; connect-src ${origin}/s/; form-action 'none'; frame-src 'none'; worker-src 'none'; ` +
    "object-src 'none'; base-uri 'none'; frame-ancestors 'none'; webrtc 'block'",
  "referrer-policy": "no-referrer",
  "x-content-type-options": "nosniff",
  "x-robots-tag": "noindex, nofollow",
  "cache-control": "no-store, no-transform",
  "cross-origin-opener-policy": "same-origin",
  "permissions-policy": "camera=(), microphone=(), geolocation=(), usb=(), payment=(), clipboard-read=()",
});

const TEXT = "text/plain; charset=utf-8";
const HTML = "text/html; charset=utf-8";
const TRANSPORT = ["date", "connection", "keep-alive", "content-length", "transfer-encoding"];
// Non-ASCII, a NUL and a script, to show bytes are passed through unchanged.
const PAGE = `<!doctype html><meta charset=utf-8>${META}<p>héllo 👋 \0 artifact-body-marker</p><script>1</script>`;

const forbidden = (headers) => Object.keys(headers).filter((h) => h.startsWith("access-control-") || h === "set-cookie");

/** Every response must have exactly these headers: nothing missing, changed or added. */
function exactly(headers, type, extra = {}) {
  const actual = Object.fromEntries(Object.entries(headers).filter(([name]) => !TRANSPORT.includes(name)));
  expect(actual).toEqual({ ...securityHeaders(VIEW_ORIGIN), "content-type": type, ...extra });
}

/** A request over a socket, so the path and the method arrive exactly as written. */
function send(base, method, path, headers = {}) {
  const { hostname, port } = new URL(base);
  return new Promise((resolve, reject) => {
    httpRequest({ hostname, port, method, path, headers }, (response) => {
      const chunks = [];
      response.on("data", (chunk) => chunks.push(chunk));
      response.on("end", () =>
        resolve({ status: response.statusCode, headers: response.headers, body: Buffer.concat(chunks).toString() }),
      );
    })
      .on("error", reject)
      .end();
  });
}

const hashOf = (linkId) => createHash("sha256").update(linkId).digest("hex");

/** One working, one revoked and one never-issued link id. */
async function links(workers) {
  const valid = await workers.publish(PAGE);
  const revoked = await workers.publish(PAGE);
  await workers.db
    .prepare("UPDATE links SET revoked_at = '2026-01-01T00:00:00.000Z' WHERE link_hash = ?")
    .bind(hashOf(revoked))
    .run();
  return { valid, revoked, unknown: newLinkId() };
}

/** Makes the real RPC throw: the rows remain, the stored bytes are gone. */
async function loseBytes(workers) {
  const { objects } = await workers.bucket.list();
  await workers.bucket.delete(objects.map((o) => o.key));
}

const malformed = (valid) => [
  "short",
  valid.toUpperCase(),
  valid.slice(1),
  `${valid}0`,
  `${valid.slice(1)}i`,
  `${valid}/`,
  `${valid}%00`,
  `${valid}/x`,
];

let workers;
let ids;
beforeAll(async () => {
  workers = await startWorkers();
  ids = await links(workers);
});
afterAll(() => workers?.dispose());

const view = (method, path, headers) => send(workers.urls.view, method, path, headers);

describe("criterion 1: every response carries the exact header set", () => {
  it.each(["GET", "HEAD"])("%s on a valid link: 200 with the published bytes", async (method) => {
    const response = await view(method, `/a/${ids.valid}`);
    expect(response.status).toBe(200);
    exactly(response.headers, HTML);
    expect(response.body).toBe(method === "HEAD" ? "" : PAGE);
  });

  it.each(["GET", "HEAD"])("%s on unknown, revoked, malformed and other paths: one identical 404", async (method) => {
    const paths = [
      `/a/${ids.unknown}`,
      `/a/${ids.revoked}`,
      ...malformed(ids.valid).map((id) => `/a/${id}`),
      "/a/",
      "/a",
      "/",
      "/anything",
      `/A/${ids.valid}`,
      "/_sdk/x.js",
      "/.well-known/x",
    ];
    for (const path of paths) {
      const response = await view(method, path);
      expect(response.status, path).toBe(404);
      exactly(response.headers, TEXT);
      expect(response.body, path).toBe(method === "HEAD" ? "" : "Not found\n");
    }
  });

  it.each(["POST", "PUT", "PATCH", "DELETE", "OPTIONS", "PROPFIND"])("%s is 405", async (method) => {
    for (const path of [`/a/${ids.valid}`, "/", "/robots.txt"]) {
      const response = await view(method, path);
      expect(response.status).toBe(405);
      exactly(response.headers, TEXT, { allow: "GET, HEAD" });
      expect(response.body).toBe("Method not allowed\n");
    }
  });

  // What the rules allow is judged in robots.test.mjs.
  it("serves robots.txt with the header set", async () => {
    const response = await view("GET", "/robots.txt");
    expect(response.status).toBe(200);
    exactly(response.headers, TEXT);
    expect(response.body).toContain("User-agent: *\nDisallow: /\n");
  });

  it("takes the CSP origin from configuration, whatever the request says", async () => {
    const response = await view("GET", `/a/${ids.valid}?origin=https://evil.example`, {
      Host: "evil.example",
      "X-Forwarded-Host": "evil.example",
      Origin: "https://evil.example",
    });
    expect(response.status).toBe(200);
    exactly(response.headers, HTML);
  });

  it("answers a real RPC failure with a fixed 500", async () => {
    const damaged = await startWorkers();
    try {
      const id = await damaged.publish(PAGE);
      await loseBytes(damaged);
      for (const method of ["GET", "HEAD"]) {
        const response = await send(damaged.urls.view, method, `/a/${id}`);
        expect(response.status).toBe(500);
        exactly(response.headers, TEXT);
        expect(response.body).toBe(method === "HEAD" ? "" : "Internal error\n");
      }
    } finally {
      await damaged.dispose();
    }
  });

  // Fault injection, calling the handler directly so that a HEAD body would show.
  const faults = {
    "a rejected RPC": { resolve: () => Promise.reject(new Error("rpc down")) },
    "a synchronous throw": {
      resolve() {
        throw new TypeError("boom");
      },
    },
    "no binding at all": undefined,
    "an unusable RPC result": { resolve: async () => Symbol("not a body") },
  };
  it.each(Object.entries(faults))("answers %s with a fixed 500, bodyless on HEAD", async (_name, API) => {
    for (const method of ["GET", "HEAD"]) {
      const response = await viewer.fetch(new Request(`${VIEW_ORIGIN}/a/${ids.valid}`, { method }), {
        API,
        ARTIFACT_ORIGIN: VIEW_ORIGIN,
      });
      expect(response.status).toBe(500);
      exactly(Object.fromEntries(response.headers), TEXT);
      if (method === "HEAD") expect(response.body).toBeNull();
      else expect(await response.text()).toBe("Internal error\n");
    }
  });

  it("builds no body at all for HEAD", async () => {
    for (const path of [`/a/${ids.valid}`, "/a/x", "/robots.txt"]) {
      const response = await viewer.fetch(new Request(VIEW_ORIGIN + path, { method: "HEAD" }), {
        API: { resolve: async (id) => (id === ids.valid ? new TextEncoder().encode(PAGE) : null) },
        ARTIFACT_ORIGIN: VIEW_ORIGIN,
      });
      expect(response.body, path).toBeNull();
    }
  });
});

describe("criterion 2: routing and bindings", () => {
  // An allowlist: a new kind of binding or setting has to be added here on purpose.
  it("spectral-view has the RPC binding and no storage or other binding", async () => {
    const config = JSON.parse(await readFile(new URL("../wrangler.jsonc", import.meta.url), "utf8"));
    const { $schema, compatibility_date, ...rest } = config;
    expect(rest).toEqual({
      name: "spectral-view",
      main: "src/index.ts",
      workers_dev: true,
      preview_urls: false,
      observability: { enabled: false },
      alias: {
        "node:console": "@spectral/core/inert-console",
        console: "@spectral/core/inert-console",
      },
      vars: { ARTIFACT_ORIGIN: "https://speck.page" },
      assets: { directory: "assets", binding: "ASSETS", html_handling: "none", run_worker_first: true },
      services: [{ binding: "API", service: "spectral-api", entrypoint: "ViewResolver" }],
    });
  });

  it("sends no CORS header or cookie, even to a cross-origin request with credentials", async () => {
    const headers = { Origin: "https://evil.example", Cookie: "a=1", "Access-Control-Request-Method": "GET" };
    for (const [method, path] of [["GET", `/a/${ids.valid}`], ["OPTIONS", `/a/${ids.valid}`], ["GET", "/a/x"]]) {
      expect(forbidden((await view(method, path, headers)).headers)).toEqual([]);
    }
  });

  it("follows a link's pinned version, else the artifact's current version", async () => {
    const first = `${META}<p>version 1</p>`;
    const id = await workers.publish(first);
    const { artifact_id: artifactId } = await workers.db
      .prepare("SELECT artifact_id FROM links WHERE link_hash = ?")
      .bind(hashOf(id))
      .first();
    const key = `artifacts/${artifactId}/v2.html`;
    await workers.bucket.put(key, "<p>version 2</p>");
    await workers.db.batch([
      workers.db.prepare("INSERT INTO versions VALUES (?, 2, ?, 'x', 16, '2026-01-01', 'e2e', NULL)").bind(artifactId, key),
      workers.db.prepare("UPDATE artifacts SET current_version = 2 WHERE id = ?").bind(artifactId),
    ]);
    expect((await view("GET", `/a/${id}`)).body).toBe("<p>version 2</p>");
    await workers.db.prepare("UPDATE links SET pinned_version = 1 WHERE link_hash = ?").bind(hashOf(id)).run();
    expect((await view("GET", `/a/${id}`)).body).toBe(first);
  });

  it("passes the largest publishable artifact through the binding unchanged", async () => {
    const html = `${META}<p>` + "a".repeat(1_048_576 - META.length - 3);
    const response = await view("GET", `/a/${await workers.publish(html)}`);
    expect(response.status).toBe(200);
    expect(response.body === html).toBe(true);
  });
});

describe("contract criterion 4: no log line carries a link id, in either Worker", () => {
  const settle = () => new Promise((resolve) => setTimeout(resolve, 300));

  it("across publish, views, misses and an RPC failure", async () => {
    const logged = await startWorkers();
    try {
      const { valid, revoked, unknown } = await links(logged);
      for (const method of ["GET", "HEAD", "POST"]) {
        for (const id of [valid, revoked, unknown]) await send(logged.urls.view, method, `/a/${id}`);
      }
      await send(logged.urls.api, "GET", `/a/${valid}`);
      // The other adapter's publish, and a read with the key.
      const auth = { Authorization: `Bearer ${KEY}` };
      const params = { name: "publish_artifact", arguments: { title: "log", html: META } };
      const mcp = await fetch(`${logged.urls.api}/mcp`, {
        method: "POST",
        headers: { ...auth, "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params }),
      });
      const viaMcp = /\/a\/([0-9a-z]{26})/.exec(await mcp.text())[1];
      await send(logged.urls.api, "GET", "/v1/artifacts/x", auth);
      await loseBytes(logged);
      expect((await send(logged.urls.view, "GET", `/a/${valid}`)).status).toBe(500);
      await settle();
      // The capture works: both Workers' own lines are in it.
      expect(logged.output().match(/"event":"publish"/g)).toHaveLength(3);
      expect(logged.output()).toContain('"event":"error"');
      expect(logged.output()).not.toMatch(/\/a\/[0-9a-z]{26}/);
      for (const secret of [valid, revoked, unknown, viaMcp, KEY]) expect(logged.output()).not.toContain(secret);
    } finally {
      await logged.dispose();
    }
  });

  // A successful read of metadata logs nothing; each publish logs its one fixed line.
  it("across both publishes and both successful metadata reads: only the fixed lines", async () => {
    // Removing any assertion below changes the count.
    expect.assertions(10);
    const logged = await startWorkers();
    try {
      const auth = { Authorization: `Bearer ${KEY}` };
      let seen = 0;
      const lines = async () => {
        await settle();
        const all = logged.output().split("\n").filter(Boolean);
        const added = all.slice(seen);
        seen = all.length;
        return added;
      };
      const post = async (url, accept, body) => {
        const headers = { ...auth, "Content-Type": "application/json", Accept: accept };
        const response = await fetch(url, { method: "POST", headers, body: JSON.stringify(body) });
        return { status: response.status, text: await response.text() };
      };
      const tool = async (name, args) => {
        const body = { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } };
        const { text } = await post(`${logged.urls.api}/mcp`, "application/json, text/event-stream", body);
        return JSON.parse(text.startsWith("{") ? text : /^data: (.*)$/m.exec(text)[1]).result;
      };

      const published = await post(`${logged.urls.api}/v1/artifacts`, "application/json", { title: "over HTTP", html: META });
      expect(published.status).toBe(201);
      expect(await lines()).toEqual(['log {"event":"publish","status":201}']);
      const viaMcp = await tool("publish_artifact", { title: "over MCP", html: `${META}y` });
      expect(viaMcp.isError).toBe(false);
      expect(await lines()).toEqual(['log {"event":"publish","status":200}']);

      const { artifactId } = JSON.parse(published.text);
      const read = await send(logged.urls.api, "GET", `/v1/artifacts/${artifactId}`, auth);
      expect(read.status).toBe(200);
      expect(JSON.parse(read.body)).toMatchObject({ artifactId, title: "over HTTP" });
      expect(await lines()).toEqual([]);

      const mcpRead = await tool("get_artifact", { artifactId: viaMcp.structuredContent.artifactId });
      expect(mcpRead.isError).toBe(false);
      expect(mcpRead.structuredContent).toMatchObject({ title: "over MCP" });
      expect(await lines()).toEqual([]);
    } finally {
      await logged.dispose();
    }
  });
});

// An error may repeat the link id anywhere. Every line either Worker logs must be
// one of the fixed lines, so nothing from an error or a request can be in it.
describe("contract criterion 4: injected errors through the real RPC binding", () => {
  const line = (errorClass) => `error {"event":"error","status":500,"errorClass":"${errorClass}"}`;
  const POISON = {
    name: `Object.assign(new Error("m"), { name: "name /a/" + id })`,
    message: `new Error("message /a/" + id)`,
    stack: `Object.assign(new Error("m"), { stack: "stack /a/" + id })`,
    cause: `new Error("m", { cause: new Error("cause /a/" + id) })`,
    "every field": `Object.assign(new Error("message /a/" + id, { cause: "cause /a/" + id }), { name: "name /a/" + id, stack: "stack /a/" + id })`,
    "a thrown string": `"thrown /a/" + id`,
    "a thrown object": `{ name: id, message: id, stack: id, cause: id }`,
  };

  async function logged(apiScript, expected) {
    const injected = await startWorkers({ apiScript: await bundleSource(apiScript) });
    try {
      const id = newLinkId();
      const response = await send(injected.urls.view, "GET", `/a/${id}`);
      expect(response.status).toBe(500);
      expect(response.body).toBe("Internal error\n");
      await new Promise((resolve) => setTimeout(resolve, 300));
      expect(injected.output()).not.toContain(id);
      expect(injected.output().split("\n").filter(Boolean).sort()).toEqual(expected);
    } finally {
      await injected.dispose();
    }
  }

  it.each(Object.entries(POISON))("from the resolver, in %s: the viewer logs its fixed line", async (_name, thrown) => {
    await logged(
      `import { WorkerEntrypoint } from "cloudflare:workers";
       export class ViewResolver extends WorkerEntrypoint { async resolve(id) { throw ${thrown}; } }
       export default { fetch: () => new Response("stub") };`,
      [line("view_request")],
    );
  });

  // The real ViewResolver, with storage that fails: nothing of the failure is
  // logged by either side or carried across the binding.
  it.each(Object.entries(POISON))("from storage under the real resolver, in %s", async (_name, thrown) => {
    await logged(
      `import { ViewResolver as Real } from "./workers/api/src/view.ts";
       let id;
       const fail = () => { throw ${thrown}; };
       export class ViewResolver extends Real {
         constructor(ctx, env) { super(ctx, { ...env, DB: { prepare: fail } }); }
         resolve(linkId) { id = linkId; return super.resolve(linkId); }
       }
       export default { fetch: () => new Response("stub") };`,
      [line("view_request"), line("view_resolve")].sort(),
    );
  });

  it("the API's own failures log its fixed line", async () => {
    const broken = await startWorkers();
    try {
      await broken.db.prepare("DROP TABLE links").run();
      await broken.db.prepare("DROP TABLE versions").run();
      await broken.db.prepare("DROP TABLE artifacts").run();
      const response = await send(broken.urls.api, "GET", "/v1/artifacts/01890000-0000-7000-8000-000000000000", { Authorization: `Bearer ${KEY}` });
      expect(response.status).toBe(500);
      await new Promise((resolve) => setTimeout(resolve, 300));
      expect(broken.output().split("\n").filter(Boolean)).toEqual([line("api_request")]);
    } finally {
      await broken.dispose();
    }
  });
});

// Carried-forward requirement (c): the viewer half of the Task E matrix.
describe("flags cannot change what the viewer answers", () => {
  const answer = (enabled, extra = {}) =>
    Response.json({ flags: { "spectral-revise": { enabled } }, errorsWhileComputingFlags: false, ...extra });
  const states = {
    on: () => answer(true),
    off: () => answer(false),
    unavailable: () => new Response("down", { status: 503 }),
    "quota-limited": () => answer(true, { quotaLimited: ["feature_flags"] }),
  };

  async function observe(outbound) {
    let asked = 0;
    const instance = await startWorkers({ outbound: () => (asked++, outbound()) });
    try {
      const { valid, revoked, unknown } = await links(instance);
      // Shows the state: an update of a page of its own, which the flag allows or refuses.
      const probe = await instance.publish(PAGE);
      const artifactId = await instance.db
        .prepare("SELECT artifact_id FROM links WHERE link_hash = ?")
        .bind(hashOf(probe))
        .first("artifact_id");
      const update = await fetch(`${instance.urls.api}/v1/artifacts/${artifactId}/versions`, {
        method: "POST",
        headers: { Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({ baseVersion: 1, html: PAGE }),
      });
      const revises = update.status === 201;
      const seen = {};
      for (const [label, method, path] of [
        ["valid", "GET", `/a/${valid}`],
        ["valid HEAD", "HEAD", `/a/${valid}`],
        ["unknown", "GET", `/a/${unknown}`],
        ["revoked", "GET", `/a/${revoked}`],
        ["malformed", "GET", "/a/x"],
        ["root", "GET", "/"],
        ["405", "POST", `/a/${valid}`],
        ["robots", "GET", "/robots.txt"],
      ]) {
        const response = await send(instance.urls.view, method, path);
        delete response.headers.date;
        seen[label] = response;
      }
      return { revises, asked, seen };
    } finally {
      await instance.dispose();
    }
  }

  it("is byte-for-byte identical with a flag on, off, PostHog unavailable and quota-limited", async () => {
    const results = {};
    for (const [name, outbound] of Object.entries(states)) results[name] = await observe(outbound);
    // The states really differed.
    expect(Object.values(results).map((r) => r.asked > 0)).toEqual([true, true, true, true]);
    expect(Object.values(results).map((r) => r.revises)).toEqual([true, false, false, false]);

    const baseline = results.off.seen;
    for (const [name, { seen }] of Object.entries(results)) expect(seen, name).toEqual(baseline);
    for (const response of Object.values(baseline)) {
      expect(response.headers).toMatchObject(securityHeaders(VIEW_ORIGIN));
      expect(forbidden(response.headers)).toEqual([]);
    }
    expect(baseline.revoked).toEqual(baseline.unknown);
    expect(baseline.unknown.status).toBe(404);
    expect(baseline.valid.body).toBe(PAGE);
  });
});

// R-0005 §6 and Task D, criteria 1 and 5, through the real API and the real viewer.
describe("a taken-down page", () => {
  it("answers as a link that never existed on both hosts, then shows the page again, with PostHog unreachable", async () => {
    let asked = 0;
    const instance = await startWorkers({ outbound: () => (asked++, new Response("down", { status: 599 })) });
    try {
      const linkId = await instance.publish(PAGE);
      const artifactId = await instance.db.prepare("SELECT id FROM artifacts").first("id");
      const api = (path, body, mcp) =>
        fetch(instance.urls.api + path, {
          method: "POST",
          headers: { Authorization: `Bearer ${KEY}`, "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
          body: JSON.stringify(mcp ? { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: mcp, arguments: body } } : body),
        });
      const hosts = [undefined, "speck.page", new URL(VIEW_ORIGIN).host];
      const answer = async (method, id, host) => {
        const response = await send(instance.urls.view, method, `/a/${id}`, host ? { host } : {});
        delete response.headers.date;
        return response;
      };
      const unknown = newLinkId();

      for (const method of ["GET", "HEAD"]) {
        for (const host of hosts) expect((await answer(method, linkId, host)).status).toBe(200);
      }

      const down = await api(`/v1/artifacts/${artifactId}/take-down`, {});
      expect(down.status).toBe(201);
      const { takedownId } = await down.json();
      for (const method of ["GET", "HEAD"]) {
        for (const host of hosts) {
          const taken = await answer(method, linkId, host);
          expect(taken.status).toBe(404);
          expect(taken, `${method} ${host}`).toEqual(await answer(method, unknown, host));
          exactly(taken.headers, TEXT);
        }
      }

      // The other adapter answers the same: the page is already down, so a take-down adds nothing (T-0065).
      const refused = await (await api("/mcp", { artifactId }, "take_down_artifact")).text();
      expect(refused).toContain("already taken down");
      expect(refused).not.toContain('"takedownId":');
      expect((await answer("GET", linkId)).status).toBe(404);
      expect((await api(`/v1/artifacts/${artifactId}/put-back`, { takedownId })).status).toBe(200);
      expect((await answer("GET", linkId)).status).toBe(200);
      // Up again, it can be taken down through MCP, and only that newer take-down puts it back.
      const mcpDown = await (await api("/mcp", { artifactId }, "take_down_artifact")).text();
      expect(mcpDown).toContain('"takedownId":');
      expect((await api(`/v1/artifacts/${artifactId}/put-back`, { takedownId })).status).toBe(409);
      expect((await answer("GET", linkId)).status).toBe(404);
      const second = Number(/"takedownId":(\d+)/.exec(mcpDown)[1]);
      expect(second).toBeGreaterThan(takedownId);
      expect((await api(`/v1/artifacts/${artifactId}/put-back`, { takedownId: second })).status).toBe(200);
      await (await api("/mcp", { artifactId, takedownId: second }, "put_back_artifact")).text();
      for (const method of ["GET", "HEAD"]) {
        for (const host of hosts) {
          const back = await answer(method, linkId, host);
          expect(back.status).toBe(200);
          expect(back.body).toBe(method === "HEAD" ? "" : PAGE);
        }
      }

      // Neither capability asked PostHog anything, and each logged its status alone.
      expect(asked).toBe(0);
      await new Promise((resolve) => setTimeout(resolve, 400));
      expect(instance.output().split("\n").filter(Boolean)).toEqual([
        'log {"event":"publish","status":201}',
        'log {"event":"take_down","status":201}',
        'log {"event":"put_back","status":200}',
        'log {"event":"take_down","status":200}',
        'log {"event":"put_back","status":200}',
        'log {"event":"put_back","status":200}',
      ]);
      expect(instance.output()).not.toContain(linkId);
    } finally {
      await instance.dispose();
    }
  });
});
