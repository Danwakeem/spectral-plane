import assert from "node:assert/strict";
import { test } from "node:test";
import { exited, startHttp, startMcp, tempDir } from "./helpers.js";

test("HTTP routes, ETags and error mapping", async (t) => {
  const { request } = await startHttp(t, await tempDir(t));
  assert.deepEqual((await request("GET", "/healthz")).body, { status: "ok" });

  const created = await request("POST", "/artifacts", { title: "t", html: "<p>" });
  assert.equal(created.status, 201);
  assert.equal(created.etag, '"v1"');
  assert.equal(created.type, "application/json");
  const path = `/artifacts/${created.body.id}`;

  for (const target of [path, `${path}/versions/1`]) {
    for (const header of ['"v1"', '"v9", "v1"', 'W/"v1"', "*"]) {
      const cached = await request("GET", target, undefined, { "If-None-Match": header });
      assert.deepEqual([cached.status, cached.etag, cached.text], [304, '"v1"', ""]);
    }
    assert.equal((await request("GET", target, undefined, { "If-None-Match": '"v2"' })).status, 200);
  }

  const put = async (body: unknown, ifMatch?: string, target = path) => {
    const r = await request("PUT", target, body, ifMatch === undefined ? {} : { "If-Match": ifMatch });
    return [r.status, r.body.error?.code, r.body.error?.current_version];
  };
  const missing = "/artifacts/missing-artifact";
  assert.deepEqual(await put({ html: "" }), [400, "invalid_request", undefined]);
  assert.deepEqual(await put({ html: "a".repeat(1_048_577) }), [413, "too_large", undefined]);
  assert.deepEqual(await put({ html: "x" }, undefined, missing), [428, "precondition_required", undefined]);
  assert.deepEqual(await put({ html: "x" }, '"v1"', missing), [404, "not_found", undefined]);
  for (const bad of ["v1", 'W/"v1"', '"v1", "v2"', "*", '"v0"', ""]) {
    assert.deepEqual(await put({ html: "x" }, bad), [400, "invalid_request", undefined], bad);
  }
  assert.deepEqual(await put({ html: "x", expected_version: 2 }, '"v1"'), [400, "invalid_request", undefined]);
  assert.deepEqual(await put({ html: "x" }, '"v7"'), [412, "precondition_failed", 1]);
  assert.deepEqual(await put({ html: "x", expected_version: 7 }, '"v7"'), [412, "precondition_failed", 1]);
  assert.deepEqual(await put({ html: "x", expected_version: 7 }), [409, "version_conflict", 1]);

  const v2 = await request("PUT", path, { html: "two" }, { "If-Match": '"v1"' });
  assert.deepEqual([v2.status, v2.etag, v2.body.version], [200, '"v2"', 2]);
  const v3 = await request("PUT", path, { html: "three", title: "T", expected_version: 2 });
  assert.deepEqual([v3.status, v3.etag, v3.body.title], [200, '"v3"', "T"]);

  const page = await request("GET", `${path}/versions?limit=2`);
  assert.equal(page.body.versions.length, 2);
  const rest = await request("GET", `${path}/versions?limit=2&cursor=${page.body.next_cursor}`);
  assert.deepEqual([rest.body.versions[0].version, rest.body.next_cursor], [3, null]);

  const status = async (method: string, target: string, body?: unknown) =>
    (await request(method, target, body)).status;
  for (const query of ["limit=0", "limit=101", "limit=x", "limit=", "limit=1&limit=2", "cursor=", "cursor=zz"]) {
    assert.equal(await status("GET", `${path}/versions?${query}`), 400, query);
  }
  for (const n of ["0", "-1", "1.5", "abc"]) assert.equal(await status("GET", `${path}/versions/${n}`), 400, n);
  for (const target of [`${path}/versions/4`, `${path}/versions/${"9".repeat(400)}`, missing, "/", "/artifacts",
    `${path}/`, `${path}/versions/`, `${missing}/versions`]) {
    const r = await request("GET", target);
    assert.deepEqual([r.status, r.body.error.code], [404, "not_found"], target);
  }
  assert.equal(await status("DELETE", path), 404);

  for (const body of ["{", "[]", "null", ""]) assert.equal(await status("POST", "/artifacts", body), 400, body);
  assert.equal(await status("POST", "/artifacts", "x".repeat(9 * 1024 * 1024)), 413);
  // Valid html whose escaped form is larger than 2 MiB is still accepted.
  assert.equal(await status("POST", "/artifacts", { title: "t", html: "\u0001".repeat(1_048_576) }), 201);
});

test("parallel HTTP updates, and acknowledged writes survive SIGKILL", async (t) => {
  const dir = await tempDir(t);
  const first = await startHttp(t, dir);
  const { body } = await first.request("POST", "/artifacts", { title: "t", html: "x" });
  const path = `/artifacts/${body.id}`;
  const results = await Promise.all(
    Array.from({ length: 40 }, (_, i) => first.request("PUT", path, { html: `${i}`, expected_version: 1 })),
  );
  const winners = results.filter((r) => r.status === 200);
  assert.equal(winners.length, 1);
  assert.equal(results.filter((r) => r.status === 409).length, 39);
  await first.kill();

  const second = await startHttp(t, dir);
  assert.deepEqual((await second.request("GET", path)).body, winners[0]!.body);
});

test("MCP protocol and tools, sharing data with HTTP", async (t) => {
  const dir = await tempDir(t);
  const mcp = startMcp(t, dir);

  const init = await mcp.rpc("initialize", { protocolVersion: "1999-01-01", capabilities: {} });
  assert.equal(init.result.protocolVersion, "2025-06-18");
  assert.ok(init.result.capabilities.tools);
  assert.ok(init.result.serverInfo.name);
  // Notifications get no response: the next line received answers the next request.
  mcp.send({ jsonrpc: "2.0", method: "notifications/initialized" });
  mcp.send({ jsonrpc: "2.0", method: "no/such/notification" });

  const { tools } = (await mcp.rpc("tools/list")).result;
  assert.deepEqual(tools.map((tool: any) => tool.name),
    ["publish_artifact", "get_artifact", "update_artifact", "list_versions"]);
  assert.ok(tools.every((tool: any) => tool.inputSchema.type === "object"));

  const published = await mcp.call("publish_artifact", { title: "from mcp", html: `<p>é${String.fromCharCode(0x2028)}</p>` });
  assert.equal(published.isError, false);
  assert.deepEqual(JSON.parse(published.content[0].text), published.structuredContent);
  const { id } = published.structuredContent;

  const updated = await mcp.call("update_artifact", { id, expected_version: 1, html: "two" });
  assert.equal(updated.structuredContent.version, 2);
  const conflict = await mcp.call("update_artifact", { id, expected_version: 1, html: "no" });
  assert.equal(conflict.isError, true);
  assert.equal(conflict.structuredContent.error.code, "version_conflict");
  assert.equal(conflict.structuredContent.error.current_version, 2);
  const noVersion = await mcp.call("update_artifact", { id, html: "no" });
  assert.equal(noVersion.structuredContent.error.code, "invalid_request");
  assert.equal((await mcp.call("get_artifact", { id: "nope-nope" })).structuredContent.error.code, "not_found");
  assert.equal((await mcp.call("list_versions", { id })).structuredContent.versions.length, 2);

  assert.equal((await mcp.rpc("tools/call", { name: "nope" })).error.code, -32602);
  assert.equal((await mcp.rpc("nope")).error.code, -32601);
  assert.deepEqual((await mcp.rpc("ping")).result, {});
  mcp.send("not json");
  assert.equal((await mcp.receive()).error.code, -32700);
  mcp.send("[]");
  assert.equal((await mcp.receive()).error.code, -32600);
  mcp.child.stdin.end();
  assert.equal(await exited(mcp.child), 0);

  const http = await startHttp(t, dir);
  assert.deepEqual((await http.request("GET", `/artifacts/${id}`)).body, updated.structuredContent);
  const viaHttp = (await http.request("POST", "/artifacts", { title: "from http", html: "h" })).body;
  await http.kill();

  const again = startMcp(t, dir);
  assert.deepEqual((await again.call("get_artifact", { id: viaHttp.id })).structuredContent, viaHttp);
});
