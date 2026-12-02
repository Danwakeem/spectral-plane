import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { after, before, describe, it } from "node:test";
import { ArtifactService } from "../src/core.js";
import { createHttpServer, MAX_BODY_BYTES } from "../src/http.js";
import { InMemoryArtifactStore } from "../src/store.js";

const server = createHttpServer(new ArtifactService(new InMemoryArtifactStore()));
let base = "";

before(async () => {
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => {
  server.closeAllConnections();
  server.close();
});

async function call(method: string, path: string, body?: string | Uint8Array | object) {
  const raw = typeof body === "string" || body instanceof Uint8Array ? body : body && JSON.stringify(body);
  const res = await fetch(base + path, { method, body: raw as string });
  assert.equal(res.headers.get("content-type"), "application/json");
  return { status: res.status, body: (await res.json()) as any };
}

describe("HTTP adapter", () => {
  it("serves the artifact lifecycle", async () => {
    assert.deepEqual(await call("GET", "/healthz"), { status: 200, body: { status: "ok" } });
    const created = await call("POST", "/artifacts", { title: "t", html: "<p>1</p>" });
    assert.equal(created.status, 201);
    assert.deepEqual(Object.keys(created.body), ["id", "version", "title", "html", "created_at", "updated_at"]);
    const path = `/artifacts/${created.body.id}`;

    const updated = await call("PUT", path, { expected_version: 1, html: "<p>2</p>" });
    assert.deepEqual([updated.status, updated.body.version], [200, 2]);
    assert.deepEqual((await call("GET", path)).body, updated.body);
    assert.deepEqual((await call("GET", `${path}/versions/1`)).body, created.body);

    const list = await call("GET", `${path}/versions`);
    assert.deepEqual(list.body, {
      id: created.body.id,
      versions: [
        { version: 1, title: "t", created_at: created.body.updated_at },
        { version: 2, title: "t", created_at: updated.body.updated_at },
      ],
    });

    const stale = await call("PUT", path, { expected_version: 1, html: "x" });
    assert.equal(stale.status, 409);
    assert.equal(stale.body.error.code, "version_conflict");
    assert.equal(stale.body.error.current_version, 2);
  });

  it("maps errors to status codes and bodies", async () => {
    const { id } = (await call("POST", "/artifacts", { title: "t", html: "h" })).body;
    const huge = "a".repeat(MAX_BODY_BYTES + 1);
    const cases: [string, string, string | Uint8Array | object | undefined, number, string][] = [
      ["POST", "/artifacts", "{", 400, "invalid_request"],
      ["POST", "/artifacts", "[]", 400, "invalid_request"],
      ["POST", "/artifacts", "null", 400, "invalid_request"],
      ["POST", "/artifacts", undefined, 400, "invalid_request"],
      ["POST", "/artifacts", Buffer.from('{"title":"t","html":"\xff"}', "latin1"), 400, "invalid_request"],
      ["POST", "/artifacts", { title: "t", html: "a".repeat(1_048_577) }, 413, "too_large"],
      ["POST", "/artifacts", huge, 413, "too_large"],
      ["PUT", `/artifacts/${id}`, huge, 413, "too_large"],
      ["PUT", "/artifacts/missing-id", { expected_version: 1, html: "h" }, 404, "not_found"],
      ["PUT", "/artifacts/missing-id", { html: "h" }, 400, "invalid_request"],
      ["GET", "/artifacts/missing-id", undefined, 404, "not_found"],
      ["GET", "/artifacts/missing-id/versions", undefined, 404, "not_found"],
      ["GET", `/artifacts/${id}/versions/2`, undefined, 404, "not_found"],
      ...["0", "-1", "abc", "1.0", "1e3"].map(
        (n) => ["GET", `/artifacts/${id}/versions/${n}`, undefined, 400, "invalid_request"] as
          [string, string, undefined, number, string],
      ),
      ["GET", "/nope", undefined, 404, "not_found"],
      ["GET", "/artifacts", undefined, 404, "not_found"],
      ["GET", `/artifacts/${id}/`, undefined, 404, "not_found"],
      ["DELETE", `/artifacts/${id}`, undefined, 404, "not_found"],
    ];
    for (const [method, path, body, status, code] of cases) {
      const res = await call(method, path, body);
      assert.deepEqual([res.status, res.body.error.code], [status, code], `${method} ${path}`);
      assert.equal(typeof res.body.error.message, "string");
    }
  });

  it("lets exactly one concurrent PUT win", async () => {
    const { id } = (await call("POST", "/artifacts", { title: "t", html: "h" })).body;
    const results = await Promise.all(
      Array.from({ length: 25 }, () => call("PUT", `/artifacts/${id}`, { expected_version: 1, html: "n" })),
    );
    assert.deepEqual(results.map((r) => r.status).sort(), [200, ...Array(24).fill(409)]);
  });
});
