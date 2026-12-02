import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import type { ChildProcessWithoutNullStreams } from 'node:child_process';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import { tempDir } from './helpers.ts';

/* End-to-end tests: both adapters run as real processes. */

function run(t: TestContext, script: string, env: Record<string, string>) {
  const path = fileURLToPath(new URL(`../src/${script}`, import.meta.url));
  const child = spawn(process.execPath, [path], { env: { ...process.env, ...env } });
  t.after(() => child.kill('SIGKILL'));
  return child;
}

async function startHttp(t: TestContext, dir: string) {
  const child = run(t, 'main-http.ts', { DATA_DIR: dir, PORT: '0' });
  for await (const line of createInterface({ input: child.stderr })) {
    const base = /listening on (\S+)/.exec(line)?.[1];
    if (base) return { child, base };
  }
  throw new Error('server did not start');
}

async function kill(child: ChildProcessWithoutNullStreams) {
  if (child.exitCode !== null || child.signalCode !== null) return; // 'exit' already fired
  const exited = once(child, 'exit');
  child.kill('SIGKILL');
  await exited;
}

async function call(
  base: string,
  method: string,
  path: string,
  body?: unknown,
  headers: Record<string, string> = {},
) {
  const response = await fetch(`${base}${path}`, {
    method,
    headers,
    ...(body === undefined
      ? {}
      : { body: typeof body === 'string' ? body : JSON.stringify(body) }),
  });
  const text = await response.text();
  if (response.status !== 304) {
    assert.equal(response.headers.get('content-type'), 'application/json');
  }
  return {
    status: response.status,
    etag: response.headers.get('etag'),
    text,
    json: text ? JSON.parse(text) : undefined,
  };
}

test('HTTP routes, status codes and ETags', async (t) => {
  const { base } = await startHttp(t, await tempDir(t));
  assert.deepEqual((await call(base, 'GET', '/healthz')).json, { status: 'ok' });

  const made = await call(base, 'POST', '/artifacts', { title: 'T', html: '<p>1</p>' });
  assert.equal(made.status, 201);
  assert.equal(made.etag, '"v1"');
  const path = `/artifacts/${made.json.id}`;

  const status = async (
    expected: number,
    code: string,
    method: string,
    target: string,
    body?: unknown,
    headers?: Record<string, string>,
  ) => {
    const reply = await call(base, method, target, body, headers);
    const label = `${method} ${target} ${JSON.stringify(headers)} ${reply.text.slice(0, 200)}`;
    assert.equal(reply.status, expected, label);
    assert.equal(reply.json.error.code, code, label);
    return reply.json.error;
  };

  // Precedence: validation, then precondition_required, then not_found, then conflicts.
  await status(400, 'invalid_request', 'PUT', '/artifacts/nope', { html: '' });
  await status(428, 'precondition_required', 'PUT', '/artifacts/nope', { html: 'x' });
  await status(404, 'not_found', 'PUT', '/artifacts/nope', { html: 'x', expected_version: 7 });
  await status(404, 'not_found', 'PUT', '/artifacts/nope', { html: 'x' }, { 'If-Match': '"v7"' });
  await status(428, 'precondition_required', 'PUT', path, { html: 'x' });

  for (const tag of ['v1', 'W/"v1"', '"v1", "v2"', '*', '"v0"', '']) {
    await status(400, 'invalid_request', 'PUT', path, { html: 'x' }, { 'If-Match': tag });
  }
  await status(
    400,
    'invalid_request',
    'PUT',
    path,
    { html: 'x', expected_version: 2 },
    { 'If-Match': '"v1"' },
  );
  let error = await status(412, 'precondition_failed', 'PUT', path, { html: 'x' }, {
    'If-Match': '"v9"',
  });
  assert.equal(error.current_version, 1);
  error = await status(409, 'version_conflict', 'PUT', path, { html: 'x', expected_version: 9 });
  assert.equal(error.current_version, 1);

  const second = await call(base, 'PUT', path, { html: '2' }, { 'If-Match': '"v1"' });
  assert.equal(second.status, 200);
  assert.equal(second.etag, '"v2"');
  const third = await call(
    base,
    'PUT',
    path,
    { html: '3', expected_version: 2 },
    { 'If-Match': '"v2"' },
  );
  assert.equal(third.etag, '"v3"');

  assert.equal((await call(base, 'GET', path)).json.html, '3');
  assert.equal((await call(base, 'GET', `${path}/versions/1`)).etag, '"v1"');
  for (const tag of ['"v3"', 'W/"v3"', '"v1", "v3"', '*']) {
    const reply = await call(base, 'GET', path, undefined, { 'If-None-Match': tag });
    assert.deepEqual([reply.status, reply.etag, reply.text], [304, '"v3"', ''], tag);
  }
  assert.equal((await call(base, 'GET', path, undefined, { 'If-None-Match': '"v2"' })).status, 200);
  const old = await call(base, 'GET', `${path}/versions/2`, undefined, { 'If-None-Match': '"v2"' });
  assert.equal(old.status, 304);

  const page = await call(base, 'GET', `${path}/versions?limit=2`);
  assert.equal(page.json.versions.length, 2);
  const rest = await call(
    base,
    'GET',
    `${path}/versions?limit=2&cursor=${encodeURIComponent(page.json.next_cursor)}`,
  );
  assert.equal(rest.json.next_cursor, null);

  for (const query of ['limit=0', 'limit=101', 'limit=', 'limit=1e1', 'limit=1&limit=2', 'cursor=']) {
    await status(400, 'invalid_request', 'GET', `${path}/versions?${query}`);
  }
  for (const n of ['0', '-1', '1.5', 'abc']) {
    await status(400, 'invalid_request', 'GET', `${path}/versions/${n}`);
  }
  await status(404, 'not_found', 'GET', `${path}/versions/4`);
  await status(404, 'not_found', 'GET', `${path}/versions/${'9'.repeat(400)}`);
  for (const target of ['/', '/artifacts', '/artifacts/', `${path}/`, `${path}/other`]) {
    await status(404, 'not_found', 'GET', target);
  }
  await status(404, 'not_found', 'DELETE', path);

  await status(400, 'invalid_request', 'POST', '/artifacts', '{not json');
  await status(400, 'invalid_request', 'POST', '/artifacts', '[]');
  await status(400, 'invalid_request', 'POST', '/artifacts', '');
  await status(413, 'too_large', 'POST', '/artifacts', { title: 't', html: 'a'.repeat(1_048_577) });
  await status(413, 'too_large', 'POST', '/artifacts', 'a'.repeat(9 * 1024 * 1024));

  // Valid HTML whose JSON encoding is well over 2 MiB.
  const escaped = '\u0001'.repeat(1_048_576);
  const large = await call(base, 'POST', '/artifacts', { title: 't', html: escaped });
  assert.equal(large.status, 201);
  assert.equal(large.json.html, escaped);
});

test('acknowledged writes survive SIGKILL under parallel load', async (t) => {
  const dir = await tempDir(t);
  const first = await startHttp(t, dir);
  const made = await call(first.base, 'POST', '/artifacts', { title: 't', html: '1' });
  const path = `/artifacts/${made.json.id}`;

  const race = await Promise.all(
    Array.from({ length: 30 }, (_, i) =>
      call(first.base, 'PUT', path, { html: `w${i}`, expected_version: 1 }),
    ),
  );
  assert.equal(race.filter((r) => r.status === 200).length, 1);
  assert.equal(race.filter((r) => r.status === 409).length, 29);
  const winner = race.find((r) => r.status === 200)?.json;

  // Kill while publishes are in flight; everything acknowledged must still be there.
  const acknowledged: { id: string; html: string }[] = [winner];
  const inFlight = Array.from({ length: 200 }, async (_, i) => {
    const reply = await call(first.base, 'POST', '/artifacts', { title: 't', html: `p${i}` });
    if (reply.status === 201) acknowledged.push(reply.json);
    if (acknowledged.length === 20) first.child.kill('SIGKILL');
  });
  await Promise.allSettled(inFlight);
  await kill(first.child);

  const second = await startHttp(t, dir);
  assert.ok(acknowledged.length >= 20);
  for (const artifact of acknowledged) {
    const reply = await call(second.base, 'GET', `/artifacts/${artifact.id}`);
    assert.equal(reply.status, 200);
    assert.deepEqual(reply.json, artifact);
  }
});

function startMcp(t: TestContext, dir: string) {
  const child = run(t, 'main-mcp.ts', { DATA_DIR: dir });
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  const send = (message: unknown) =>
    child.stdin.write(`${typeof message === 'string' ? message : JSON.stringify(message)}\n`);
  const receive = async () => JSON.parse((await lines.next()).value as string);
  let next = 0;
  const request = async (method: string, params?: unknown) => {
    const id = ++next;
    send({ jsonrpc: '2.0', id, method, params });
    const response = await receive();
    assert.equal(response.id, id);
    return response;
  };
  const tool = async (name: string, args: unknown) => {
    const { result } = await request('tools/call', { name, arguments: args });
    assert.deepEqual(JSON.parse(result.content[0].text), result.structuredContent);
    assert.equal(result.content.length, 1);
    return result;
  };
  return { child, lines, send, receive, request, tool };
}

test('MCP protocol, tools and data shared with HTTP', async (t) => {
  const dir = await tempDir(t);
  const mcp = startMcp(t, dir);

  const init = await mcp.request('initialize', { protocolVersion: '2025-06-18' });
  assert.equal(init.result.protocolVersion, '2025-06-18');
  assert.ok(init.result.capabilities.tools);
  assert.ok(init.result.serverInfo.name);

  // Neither notification may produce output: the next reply must belong to the next request.
  mcp.send({ jsonrpc: '2.0', method: 'notifications/initialized' });
  mcp.send({ jsonrpc: '2.0', method: 'no/such/notification' });
  const { result } = await mcp.request('tools/list');
  assert.deepEqual(
    result.tools.map((tool: { name: string }) => tool.name),
    ['publish_artifact', 'get_artifact', 'update_artifact', 'list_versions'],
  );
  for (const tool of result.tools) assert.equal(tool.inputSchema.type, 'object');

  const html = `<p>${'é😀'.repeat(100_000)}</p>`; // spans many stdin chunks
  const made = await mcp.tool('publish_artifact', { title: ' M ', html });
  assert.equal(made.isError, false);
  const { id } = made.structuredContent;
  assert.equal(made.structuredContent.html, html);

  const updated = await mcp.tool('update_artifact', { id, expected_version: 1, html: '2' });
  assert.equal(updated.structuredContent.version, 2);
  const stale = await mcp.tool('update_artifact', { id, expected_version: 1, html: '3' });
  assert.equal(stale.isError, true);
  assert.equal(stale.structuredContent.error.code, 'version_conflict');
  assert.equal(stale.structuredContent.error.current_version, 2);
  const missing = await mcp.tool('get_artifact', { id: 'missing-id' });
  assert.equal(missing.structuredContent.error.code, 'not_found');
  const invalid = await mcp.tool('update_artifact', { id, html: '3' });
  assert.equal(invalid.structuredContent.error.code, 'invalid_request');
  const page = await mcp.tool('list_versions', { id, limit: 1 });
  assert.equal(page.structuredContent.versions.length, 1);

  assert.equal((await mcp.request('tools/call', { name: 'nope' })).error.code, -32602);
  assert.equal((await mcp.request('nope/nope')).error.code, -32601);
  mcp.send('{broken');
  assert.equal((await mcp.receive()).error.code, -32700);
  mcp.send('[]');
  assert.equal((await mcp.receive()).error.code, -32600);

  const exited = once(mcp.child, 'exit');
  mcp.child.stdin.end();
  assert.deepEqual(await exited, [0, null]);
  assert.equal((await mcp.lines.next()).done, true, 'no stray output');

  const http = await startHttp(t, dir);
  const viaHttp = await call(http.base, 'GET', `/artifacts/${id}`);
  assert.deepEqual(viaHttp.json, updated.structuredContent);
  const fromHttp = await call(http.base, 'POST', '/artifacts', { title: 'H', html: 'h' });
  const cursorPage = await call(
    http.base,
    'GET',
    `/artifacts/${id}/versions?cursor=${page.structuredContent.next_cursor}`,
  );
  assert.equal(cursorPage.json.versions[0].version, 2);
  await kill(http.child);

  const again = startMcp(t, dir);
  const read = await again.tool('get_artifact', { id: fromHttp.json.id });
  assert.deepEqual(read.structuredContent, fromHttp.json);
});

test('MCP answers everything sent before stdin closes', async (t) => {
  const mcp = startMcp(t, await tempDir(t));
  const exited = once(mcp.child, 'exit');
  const messages = Array.from({ length: 20 }, (_, i) =>
    JSON.stringify({
      jsonrpc: '2.0',
      id: i,
      method: 'tools/call',
      params: { name: 'publish_artifact', arguments: { title: 't', html: 'x'.repeat(50_000) } },
    }),
  );
  mcp.child.stdin.end(messages.join('\n')); // no trailing newline
  for (let i = 0; i < 20; i++) assert.equal((await mcp.receive()).id, i);
  assert.deepEqual(await exited, [0, null]);
});
