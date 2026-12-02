import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { request } from 'node:http';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
let dir: string;
let port: number;
let server: ChildProcess;

async function freePort(): Promise<number> {
  const probe = createServer().listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const { port } = probe.address() as { port: number };
  probe.close();
  return port;
}

async function start(): Promise<void> {
  server = spawn('bash', [join(root, 'start.sh')], {
    env: { ...process.env, PORT: String(port), DATA_DIR: dir },
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  for (let attempt = 0; attempt < 200; attempt++) {
    try {
      if ((await fetch(`http://127.0.0.1:${port}/healthz`)).ok) return;
    } catch {
      await new Promise((r) => setTimeout(r, 25));
    }
  }
  throw new Error('server did not start');
}

async function kill(): Promise<void> {
  const exited = once(server, 'exit');
  server.kill('SIGKILL');
  await exited;
}

before(async () => {
  dir = await mkdtemp(join(tmpdir(), 'artifact-e2e-'));
  port = await freePort();
  await start();
});
after(async () => {
  await kill();
  await rm(dir, { recursive: true, force: true });
});

/** node:http rather than fetch, so that headers and bodies are sent exactly as given. */
function http(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
  const payload = typeof body === 'string' || Buffer.isBuffer(body) ? body : body && JSON.stringify(body);
  return new Promise<{ status: number; etag?: string; type?: string; text: string; json: any }>((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port, method, path, headers }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString();
        resolve({
          status: res.statusCode!,
          etag: res.headers.etag,
          type: res.headers['content-type'],
          text,
          json: text ? JSON.parse(text) : undefined,
        });
      });
    });
    req.on('error', reject);
    req.end(payload);
  });
}

const publish = async () => (await http('POST', '/artifacts', { title: 'T', html: '<p>1</p>' })).json.id as string;

describe('HTTP', () => {
  test('publish, get, conditional get', async () => {
    const made = await http('POST', '/artifacts', { title: 'T', html: '<p>é</p>' });
    assert.deepEqual([made.status, made.etag, made.type], [201, '"v1"', 'application/json']);
    const path = `/artifacts/${made.json.id}`;
    for (const url of [path, `${path}/versions/1`]) {
      const got = await http('GET', url);
      assert.deepEqual([got.status, got.etag, got.json], [200, '"v1"', made.json]);
      for (const tag of ['"v1"', '"v9", "v1"', '*', 'W/"v1"']) {
        const cached = await http('GET', url, undefined, { 'If-None-Match': tag });
        assert.deepEqual([cached.status, cached.etag, cached.text], [304, '"v1"', '']);
      }
      assert.equal((await http('GET', url, undefined, { 'If-None-Match': '"v2"' })).status, 200);
    }
  });

  test('update preconditions and error precedence', async () => {
    const id = await publish();
    const put = (body: unknown, ifMatch?: string, target = id) =>
      http('PUT', `/artifacts/${target}`, body, ifMatch === undefined ? {} : { 'If-Match': ifMatch });
    const expect = async (response: ReturnType<typeof put>, status: number, code: string, current?: number) => {
      const r = await response;
      assert.deepEqual([r.status, r.json.error.code, r.json.error.current_version], [status, code, current]);
    };

    await expect(put({ html: 'x' }), 428, 'precondition_required');
    await expect(put({ html: 'x' }, undefined, 'missing-artifact'), 428, 'precondition_required');
    await expect(put({ html: '' }, undefined, 'missing-artifact'), 400, 'invalid_request');
    await expect(put({ html: 'x', expected_version: 1 }, undefined, 'missing-artifact'), 404, 'not_found');
    await expect(put({ html: 'x' }, '"v1"', 'missing-artifact'), 404, 'not_found');
    for (const tag of ['v1', 'W/"v1"', '*', '"v1", "v2"', '"v0"', '']) {
      await expect(put({ html: 'x' }, tag), 400, 'invalid_request');
    }
    await expect(put({ html: 'x', expected_version: 2 }, '"v1"'), 400, 'invalid_request');
    await expect(put({ html: 'x', expected_version: '1' }), 400, 'invalid_request');
    await expect(put({ html: 'x' }, '"v7"'), 412, 'precondition_failed', 1);
    await expect(put({ html: 'x', expected_version: 7 }, '"v7"'), 412, 'precondition_failed', 1);
    await expect(put({ html: 'x', expected_version: 7 }), 409, 'version_conflict', 1);

    const v2 = await put({ html: '2' }, '"v1"');
    assert.deepEqual([v2.status, v2.etag, v2.json.version], [200, '"v2"', 2]);
    const v3 = await put({ html: '3', expected_version: 2 }, '"v2"');
    assert.deepEqual([v3.status, v3.etag, v3.json.title], [200, '"v3"', 'T']);
  });

  test('routing, query and body validation', async () => {
    const id = await publish();
    const base = `/artifacts/${id}`;
    const status = async (method: string, path: string, body?: unknown) => (await http(method, path, body)).status;

    for (const path of ['/', '/artifacts', '/artifacts/', `${base}/`, `${base}/x`, `${base}/versions/1/x`,
      '/artifacts/missing-artifact', `${base}/versions/9`, `${base}/versions/${'9'.repeat(400)}`]) {
      assert.equal(await status('GET', path), 404, path);
    }
    assert.equal(await status('DELETE', base), 404);
    for (const path of [`${base}/versions/0`, `${base}/versions/-1`, `${base}/versions/abc`, `${base}/versions/1.5`,
      `${base}/versions/`, `${base}/versions?limit=0`, `${base}/versions?limit=101`, `${base}/versions?limit=1e1`,
      `${base}/versions?limit=`, `${base}/versions?cursor=junk`, `${base}/versions?cursor=`]) {
      assert.equal(await status('GET', path), 400, path);
    }
    assert.equal(await status('GET', `${base}/versions?limit=100`), 200);

    for (const body of ['', '{', '[]', 'null', '"x"', Buffer.from('{"title":"t","html":"\xff"}', 'latin1')]) {
      assert.equal(await status('POST', '/artifacts', body), 400, String(body));
    }
    assert.equal(await status('POST', '/artifacts', { title: 't', html: 'a'.repeat(1_048_577) }), 413);
    assert.equal(await status('POST', '/artifacts', 'a'.repeat(3 * 1024 * 1024)), 413);
    assert.equal(await status('POST', '/artifacts', { title: 't', html: 'a'.repeat(1_048_576) }), 201);
  });

  test('parallel updates: exactly one succeeds', async () => {
    const id = await publish();
    const results = await Promise.all(
      Array.from({ length: 40 }, () => http('PUT', `/artifacts/${id}`, { html: 'x', expected_version: 1 })),
    );
    assert.equal(results.filter((r) => r.status === 200).length, 1);
    assert.equal(results.filter((r) => r.status === 409).length, 39);
  });

  test('acknowledged writes survive SIGKILL during load', async () => {
    const ids = await Promise.all(Array.from({ length: 5 }, publish));
    const acknowledged: { id: string; version: number; html: string }[] = [];
    let total = 0;
    const writers = ids.map(async (id) => {
      for (let version = 1; ; version++) {
        const html = `${version}:${'x'.repeat(100_000)}`;
        const r = await http('PUT', `/artifacts/${id}`, { html, expected_version: version });
        assert.equal(r.status, 200);
        acknowledged.push({ id, version: r.json.version, html });
        if (++total === 50) await kill();
      }
    });
    // Every writer ends with a connection error once the server is gone.
    for (const result of await Promise.allSettled(writers)) {
      assert.equal(result.status, 'rejected');
      assert.notEqual((result as PromiseRejectedResult).reason.name, 'AssertionError');
    }
    await start();
    assert.ok(acknowledged.length >= 50);
    for (const { id, version, html } of acknowledged) {
      assert.equal((await http('GET', `/artifacts/${id}/versions/${version}`)).json.html, html);
    }
    for (const id of ids) {
      assert.equal((await http('GET', `/artifacts/${id}`)).status, 200);
      assert.equal((await http('GET', `/artifacts/${id}/versions`)).status, 200);
    }
  });
});

/** Runs mcp.sh over the given input lines and returns the parsed stdout lines. */
async function mcp(lines: unknown[]): Promise<any[]> {
  const child = spawn('bash', [join(root, 'mcp.sh')], {
    env: { ...process.env, DATA_DIR: dir },
    stdio: ['pipe', 'pipe', 'inherit'],
  });
  let out = '';
  child.stdout.setEncoding('utf8').on('data', (c) => (out += c));
  child.stdin.end(lines.map((l) => (typeof l === 'string' ? l : JSON.stringify(l))).join('\n') + '\n');
  const [code] = await once(child, 'close');
  assert.equal(code, 0);
  return out.split('\n').filter(Boolean).map((l) => JSON.parse(l));
}

const rpc = (id: number, method: string, params?: unknown) => ({ jsonrpc: '2.0', id, method, params });
const call = (id: number, name: string, args: unknown) => rpc(id, 'tools/call', { name, arguments: args });

describe('MCP', () => {
  test('protocol handshake and errors', async () => {
    const replies = await mcp([
      rpc(1, 'initialize', { protocolVersion: '1999-01-01', capabilities: {}, clientInfo: {} }),
      { jsonrpc: '2.0', method: 'notifications/initialized' },
      { jsonrpc: '2.0', method: 'unknown/notification' },
      rpc(2, 'tools/list'),
      call(3, 'nope', {}),
      rpc(4, 'nope/nope'),
      '{broken',
      '[]',
      rpc(5, 'ping'),
    ]);
    assert.deepEqual(replies.map((r) => [r.id, r.error?.code]), [
      [1, undefined], [2, undefined], [3, -32602], [4, -32601], [null, -32700], [null, -32600], [5, undefined],
    ]);
    assert.equal(replies[0].result.protocolVersion, '2025-06-18');
    assert.ok(replies[0].result.capabilities.tools);
    assert.ok(replies[0].result.serverInfo.name);
    const tools = replies[1].result.tools;
    assert.deepEqual(tools.map((t: any) => t.name), ['publish_artifact', 'get_artifact', 'update_artifact', 'list_versions']);
    assert.ok(tools.every((t: any) => t.inputSchema.type === 'object'));
  });

  test('tools share data with HTTP in both directions', async () => {
    const fromHttp = (await http('POST', '/artifacts', { title: 'via http', html: 'a\u2028b' })).json;
    await kill();
    const [got, made] = await mcp([
      call(1, 'get_artifact', { id: fromHttp.id }),
      call(2, 'publish_artifact', { title: 'via mcp', html: '<p>\u2029</p>' }),
    ]);
    assert.deepEqual(got.result.structuredContent, fromHttp);
    assert.equal(got.result.isError, false);
    assert.deepEqual(JSON.parse(got.result.content[0].text), fromHttp);

    const { id } = made.result.structuredContent;
    const [updated, stale, listed, missing, invalid] = await mcp([
      call(1, 'update_artifact', { id, expected_version: 1, html: '2' }),
      call(2, 'update_artifact', { id, expected_version: 1, html: '3' }),
      call(3, 'list_versions', { id, limit: 1 }),
      call(4, 'get_artifact', { id: 'missing-artifact' }),
      call(5, 'update_artifact', { id, html: 'x' }),
    ]);
    assert.equal(updated.result.structuredContent.version, 2);
    assert.equal(stale.result.isError, true);
    assert.equal(stale.result.structuredContent.error.code, 'version_conflict');
    assert.equal(stale.result.structuredContent.error.current_version, 2);
    assert.equal(typeof listed.result.structuredContent.next_cursor, 'string');
    assert.equal(missing.result.structuredContent.error.code, 'not_found');
    assert.equal(invalid.result.structuredContent.error.code, 'invalid_request');

    await start();
    assert.deepEqual((await http('GET', `/artifacts/${id}`)).json, updated.result.structuredContent);
    const page = await http('GET', `/artifacts/${id}/versions?cursor=${listed.result.structuredContent.next_cursor}`);
    assert.deepEqual(page.json.versions.map((v: any) => v.version), [2]);
  });
});
