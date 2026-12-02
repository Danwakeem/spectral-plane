import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import { test, type TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import { tempDir } from './helpers.ts';

const source = (name: string) => fileURLToPath(new URL(`../src/${name}`, import.meta.url));

async function startHttp(t: TestContext, dataDir: string) {
  const child = spawn(process.execPath, [source('http-main.ts')], {
    env: { ...process.env, DATA_DIR: dataDir, PORT: '0' },
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  t.after(() => void child.kill('SIGKILL'));
  const base = await new Promise<string>((resolve, reject) => {
    createInterface({ input: child.stderr }).on('line', (line) => {
      const url = /listening on (\S+)/.exec(line)?.[1];
      if (url) resolve(url);
    });
    child.on('exit', () => reject(new Error('server exited')));
  });
  const call = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
    const response = await fetch(base + path, {
      method,
      headers,
      body: body === undefined || typeof body === 'string' || body instanceof Uint8Array
        ? (body as string | undefined)
        : JSON.stringify(body),
    });
    const text = await response.text();
    if (text) assert.equal(response.headers.get('content-type'), 'application/json');
    return { status: response.status, etag: response.headers.get('etag'), body: text ? JSON.parse(text) : null };
  };
  const kill = async () => {
    const exited = once(child, 'exit');
    child.kill('SIGKILL');
    await exited;
  };
  return { call, kill };
}

/** Runs the MCP server over the given input lines until it exits. */
async function runMcp(dataDir: string, messages: unknown[]) {
  const child = spawn(process.execPath, [source('mcp-main.ts')], {
    env: { ...process.env, DATA_DIR: dataDir },
    stdio: ['pipe', 'pipe', 'inherit'],
  });
  let out = '';
  child.stdout.setEncoding('utf8').on('data', (chunk) => (out += chunk));
  child.stdin.end(messages.map((m) => (typeof m === 'string' ? m : JSON.stringify(m))).join('\n') + '\n');
  const [code] = await once(child, 'close');
  assert.equal(code, 0);
  return out.split('\n').filter(Boolean).map((line) => JSON.parse(line));
}

const rpc = (id: number, method: string, params?: unknown) => ({ jsonrpc: '2.0', id, method, params });
const tool = (id: number, name: string, args: unknown) => rpc(id, 'tools/call', { name, arguments: args });

test('HTTP routes, status codes and ETags', async (t) => {
  const { call } = await startHttp(t, await tempDir(t));
  assert.deepEqual((await call('GET', '/healthz')).body, { status: 'ok' });

  const created = await call('POST', '/artifacts', { title: 't', html: '<p>1</p>' });
  assert.equal(created.status, 201);
  assert.equal(created.etag, '"v1"');
  const path = `/artifacts/${created.body.id}`;

  for (const header of ['"v1"', 'W/"v1"', '"x", "v1"', '*']) {
    for (const url of [path, `${path}/versions/1`]) {
      const cached = await call('GET', url, undefined, { 'If-None-Match': header });
      assert.deepEqual(cached, { status: 304, etag: '"v1"', body: null });
    }
  }
  assert.equal((await call('GET', path, undefined, { 'If-None-Match': '"v2"' })).status, 200);

  const put = (body: unknown, ifMatch?: string, url = path) =>
    call('PUT', url, body, ifMatch === undefined ? {} : { 'If-Match': ifMatch });
  const expect = async (response: ReturnType<typeof put>, status: number, code: string, current?: number) => {
    const { body, status: actual } = await response;
    assert.equal(actual, status, JSON.stringify(body));
    assert.equal(body.error.code, code);
    assert.equal(body.error.current_version, current);
  };
  const missing = `/artifacts/${'0'.repeat(32)}`;

  assert.equal((await put({ html: '2' }, '"v1"')).etag, '"v2"');
  assert.equal((await put({ html: '3', expected_version: 2 })).status, 200);
  assert.equal((await put({ html: '4', expected_version: 3 }, '"v3"')).status, 200);
  await expect(put({ html: 'x' }, '"v1"'), 412, 'precondition_failed', 4);
  await expect(put({ html: 'x', expected_version: 1 }), 409, 'version_conflict', 4);
  await expect(put({ html: 'x' }), 428, 'precondition_required');
  await expect(put({ html: 'x' }, undefined, missing), 428, 'precondition_required');
  await expect(put({ html: '' }, undefined, missing), 400, 'invalid_request');
  await expect(put({ html: 'x' }, '"v1"', missing), 404, 'not_found');
  await expect(put({ html: 'x', expected_version: 3 }, '"v4"'), 400, 'invalid_request');
  for (const bad of ['v4', 'W/"v4"', '"v4", "v5"', '*', '"v0"', '']) {
    await expect(put({ html: 'x', expected_version: 4 }, bad), 400, 'invalid_request');
  }
  await expect(put({ html: 'x', expected_version: '4' }), 400, 'invalid_request');

  for (const body of ['', 'not json', '[]', 'null', Buffer.from('{"title":"t","html":"\xff"}', 'latin1')]) {
    await expect(call('POST', '/artifacts', body), 400, 'invalid_request');
  }
  await expect(call('POST', '/artifacts', { title: 't', html: 'a'.repeat(1_048_577) }), 413, 'too_large');
  await expect(call('POST', '/artifacts', 'a'.repeat(9 * 1024 * 1024)), 413, 'too_large');
  const escaped = await call('POST', '/artifacts', { title: 't', html: '\u0001'.repeat(1_048_576) });
  assert.equal(escaped.status, 201);

  for (const n of ['0', '-1', '1.5', 'abc']) {
    await expect(call('GET', `${path}/versions/${n}`), 400, 'invalid_request');
  }
  await expect(call('GET', `${path}/versions/99`), 404, 'not_found');
  await expect(call('GET', `${path}/versions/${'9'.repeat(400)}`), 404, 'not_found');
  for (const query of ['limit=0', 'limit=101', 'limit=', 'limit=1e1', 'cursor=', 'cursor=zz', 'limit=1&limit=2']) {
    await expect(call('GET', `${path}/versions?${query}`), 400, 'invalid_request');
  }
  const page = await call('GET', `${path}/versions?limit=3`);
  const next = await call('GET', `${path}/versions?limit=3&cursor=${encodeURIComponent(page.body.next_cursor)}`);
  assert.deepEqual(next.body.versions.map((v: { version: number }) => v.version), [4]);
  assert.equal(next.body.next_cursor, null);

  for (const [method, url] of [['GET', '/'], ['GET', '/artifacts'], ['DELETE', path], ['GET', `${path}/`], ['GET', missing]]) {
    await expect(call(method!, url!), 404, 'not_found');
  }
});

test('HTTP: parallel updates, SIGKILL durability, and sharing data with MCP', async (t) => {
  const dir = await tempDir(t);
  const first = await startHttp(t, dir);
  const { body: created } = await first.call('POST', '/artifacts', { title: 't', html: '1' });
  const path = `/artifacts/${created.id}`;
  const results = await Promise.all(
    Array.from({ length: 30 }, (_, i) => first.call('PUT', path, { html: `w${i}`, expected_version: 1 })),
  );
  assert.deepEqual(results.map((r) => r.status).sort(), [200, ...Array(29).fill(409)]);
  const winner = results.find((r) => r.status === 200)!.body;
  await first.kill();

  const [read, published] = await runMcp(dir, [
    tool(1, 'get_artifact', { id: created.id }),
    tool(2, 'publish_artifact', { title: 'from mcp', html: '<b>m</b>' }),
  ]);
  assert.deepEqual(read.result.structuredContent, winner);

  const second = await startHttp(t, dir);
  assert.deepEqual((await second.call('GET', path)).body, winner);
  const other = published.result.structuredContent;
  assert.deepEqual((await second.call('GET', `/artifacts/${other.id}`)).body, other);
});

test('MCP protocol', async (t) => {
  const replies = await runMcp(await tempDir(t), [
    rpc(1, 'initialize', { protocolVersion: '1999-01-01', capabilities: {}, clientInfo: { name: 'c', version: '1' } }),
    { jsonrpc: '2.0', method: 'notifications/initialized' },
    { jsonrpc: '2.0', method: 'no/such/notification' },
    rpc(2, 'tools/list'),
    tool(3, 'publish_artifact', { title: 't', html: 'h' }),
    tool(4, 'get_artifact', { id: 'nope-nope' }),
    tool(5, 'update_artifact', { id: 'nope-nope', html: 'h' }),
    tool(6, 'no_such_tool', {}),
    tool(7, 'toString', {}),
    rpc(8, 'no/such/method'),
    'not json',
    '[]',
    rpc(9, 'ping'),
  ]);
  assert.deepEqual(replies.map((r) => r.id), [1, 2, 3, 4, 5, 6, 7, 8, null, null, 9]);
  const [init, list, published, notFound, invalid, unknown, inherited, method, parse, batch] = replies;
  assert.equal(init.result.protocolVersion, '2025-06-18');
  assert.ok(init.result.capabilities.tools);
  assert.ok(init.result.serverInfo.name);
  assert.deepEqual(
    list.result.tools.map((x: { name: string }) => x.name),
    ['publish_artifact', 'get_artifact', 'update_artifact', 'list_versions'],
  );
  for (const x of list.result.tools) assert.equal(x.inputSchema.type, 'object');
  assert.equal(published.result.isError, false);
  assert.deepEqual(JSON.parse(published.result.content[0].text), published.result.structuredContent);
  assert.equal(notFound.result.isError, true);
  assert.equal(notFound.result.structuredContent.error.code, 'not_found');
  assert.equal(invalid.result.structuredContent.error.code, 'invalid_request');
  assert.equal(unknown.error.code, -32602);
  assert.equal(inherited.error.code, -32602);
  assert.equal(method.error.code, -32601);
  assert.equal(parse.error.code, -32700);
  assert.equal(batch.error.code, -32600);
});
