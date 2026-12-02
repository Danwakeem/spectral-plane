import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import { MAX_HTML_BYTES } from '../src/core.ts';
import { ServiceError } from '../src/errors.ts';
import type { ErrorCode } from '../src/errors.ts';
import { openAt, tempDir } from './helpers.ts';

const open = async (t: TestContext) => openAt(await tempDir(t));

function fails(operation: Promise<unknown>, code: ErrorCode, currentVersion?: number) {
  return assert.rejects(operation, (error: unknown) => {
    assert.ok(error instanceof ServiceError, String(error));
    assert.equal(error.code, code);
    assert.equal(error.currentVersion, currentVersion);
    return true;
  });
}

test('publish, update and get versions', async (t) => {
  const service = await open(t);
  const v1 = await service.publishArtifact({ title: '  Hello \n', html: '<p>1</p>' });
  assert.match(v1.id, /^[A-Za-z0-9_-]{8,64}$/);
  assert.equal(v1.version, 1);
  assert.equal(v1.title, 'Hello');
  assert.equal(v1.created_at, v1.updated_at);
  assert.match(v1.created_at, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/);

  const v2 = await service.updateArtifact({ id: v1.id, expected_version: 1, html: '<p>2</p>' });
  assert.equal(v2.version, 2);
  assert.equal(v2.title, 'Hello', 'omitted title is kept');
  assert.equal(v2.created_at, v1.created_at);
  const v3 = await service.updateArtifact({
    id: v1.id,
    expected_version: 2,
    html: '<p>3</p>',
    title: ' New ',
  });
  assert.equal(v3.title, 'New');

  assert.deepEqual(await service.getArtifact({ id: v1.id }), v3);
  assert.deepEqual(await service.getArtifact({ id: v1.id, version: 1 }), v1);
  assert.deepEqual(await service.getArtifact({ id: v1.id, version: 2 }), v2);
});

test('html is returned unchanged and its limit counts UTF-8 bytes', async (t) => {
  const service = await open(t);
  const odd = '\uFEFF\r\n\n<p>\0 é 😀 \u2028 "\\"</p>\r\n';
  const { id } = await service.publishArtifact({ title: 't', html: odd });
  assert.equal((await service.getArtifact({ id })).html, odd);

  const exact = 'é'.repeat(MAX_HTML_BYTES / 2);
  const big = await service.publishArtifact({ title: 't', html: exact });
  assert.equal((await service.getArtifact({ id: big.id })).html, exact);
  await fails(service.publishArtifact({ title: 't', html: `${exact}a` }), 'too_large');
  await fails(
    service.updateArtifact({ id, expected_version: 1, html: `${exact}a` }),
    'too_large',
  );
});

test('title limit counts code points after trimming', async (t) => {
  const service = await open(t);
  const longest = '😀'.repeat(200);
  const made = await service.publishArtifact({ title: `  ${longest}  `, html: 'x' });
  assert.equal(made.title, longest);
  const page = await service.listVersions({ id: made.id });
  assert.equal(page.versions[0]?.title, longest);

  // The worst case for the stored header: every character needs a six byte escape.
  const controls = `a${'\u0001'.repeat(198)}a`;
  const other = await service.publishArtifact({ title: controls, html: 'x' });
  assert.equal((await service.listVersions({ id: other.id })).versions[0]?.title, controls);

  await fails(service.publishArtifact({ title: '😀'.repeat(201), html: 'x' }), 'invalid_request');
});

test('invalid input is rejected', async (t) => {
  const service = await open(t);
  const { id } = await service.publishArtifact({ title: 't', html: 'x' });

  for (const title of [undefined, null, 5, '', ' \t\n ', 'a\ud800']) {
    await fails(service.publishArtifact({ title, html: 'x' }), 'invalid_request');
  }
  for (const html of [undefined, null, 5, '', 'a\udc00']) {
    await fails(service.publishArtifact({ title: 't', html }), 'invalid_request');
  }
  for (const expected_version of [undefined, null, 0, -1, 1.5, '1']) {
    await fails(service.updateArtifact({ id, expected_version, html: 'y' }), 'invalid_request');
  }
  await fails(
    service.updateArtifact({ id, expected_version: 1, html: 'y', title: null }),
    'invalid_request',
  );
  for (const version of [null, 0, 1.5, '1']) {
    await fails(service.getArtifact({ id, version }), 'invalid_request');
  }
  for (const limit of [null, 0, 101, 1.5, '5']) {
    await fails(service.listVersions({ id, limit }), 'invalid_request');
  }
  await fails(service.getArtifact({}), 'invalid_request');
  assert.equal((await service.getArtifact({ id })).version, 1, 'nothing was written');
});

test('not found, precedence and path-like ids', async (t) => {
  const service = await open(t);
  const { id } = await service.publishArtifact({ title: 't', html: 'x' });
  for (const missing of ['0'.repeat(32), id.toUpperCase(), '..', '../secret', `${id}/../${id}`, '']) {
    await fails(service.getArtifact({ id: missing }), 'not_found');
    await fails(service.listVersions({ id: missing }), 'not_found');
    await fails(
      service.updateArtifact({ id: missing, expected_version: 1, html: 'y' }),
      'not_found',
    );
  }
  await fails(service.getArtifact({ id, version: 2 }), 'not_found');
  await fails(
    service.updateArtifact({ id: 'missing', expected_version: 1, html: '' }),
    'invalid_request',
  );
});

test('stale and future expected_version conflict', async (t) => {
  const service = await open(t);
  const { id } = await service.publishArtifact({ title: 't', html: 'x' });
  await service.updateArtifact({ id, expected_version: 1, html: 'y' });
  for (const expected_version of [1, 3, 99]) {
    await fails(
      service.updateArtifact({ id, expected_version, html: 'z' }),
      'version_conflict',
      2,
    );
  }
});

test('exactly one of many parallel updates wins each round', async (t) => {
  const service = await open(t);
  const { id } = await service.publishArtifact({ title: 't', html: 'x' });
  for (let expected = 1; expected <= 5; expected++) {
    const results = await Promise.allSettled(
      Array.from({ length: 25 }, (_, i) =>
        service.updateArtifact({ id, expected_version: expected, html: `${expected}-${i}` }),
      ),
    );
    const won = results.filter((r) => r.status === 'fulfilled');
    assert.equal(won.length, 1);
    for (const result of results) {
      if (result.status === 'rejected') {
        assert.equal((result.reason as ServiceError).code, 'version_conflict');
        assert.equal((result.reason as ServiceError).currentVersion, expected + 1);
      }
    }
    assert.deepEqual(await service.getArtifact({ id }), won[0]?.value);
  }
});

test('pagination and cursor validation, including after reopening', async (t) => {
  const dir = await tempDir(t);
  let service = await openAt(dir);
  const { id } = await service.publishArtifact({ title: 'v1', html: 'x' });
  for (let v = 1; v < 45; v++) {
    await service.updateArtifact({ id, expected_version: v, html: 'x', title: `v${v + 1}` });
  }
  const first = await service.listVersions({ id });
  assert.equal(first.versions.length, 20);
  const cursor = first.next_cursor;
  assert.ok(cursor);

  service = await openAt(dir);
  const second = await service.listVersions({ id, cursor });
  const third = await service.listVersions({ id, cursor: second.next_cursor, limit: 5 });
  assert.equal(third.next_cursor, null, 'an exactly full last page has no cursor');
  const all = [...first.versions, ...second.versions, ...third.versions];
  assert.deepEqual(
    all.map((v) => [v.version, v.title]),
    Array.from({ length: 45 }, (_, i) => [i + 1, `v${i + 1}`]),
  );
  assert.equal((await service.listVersions({ id, limit: 100 })).next_cursor, null);

  const other = await service.publishArtifact({ title: 't', html: 'x' });
  for (const bad of ['', 'nonsense', '20', `21${cursor.slice(2)}`, `${cursor}x`, 20, null]) {
    await fails(service.listVersions({ id, cursor: bad }), 'invalid_request');
  }
  await fails(service.listVersions({ id: other.id, cursor }), 'invalid_request');
  const elsewhere = await open(t);
  await fails(elsewhere.listVersions({ id, cursor }), 'invalid_request');
});

test('DATA_DIR is created, and reopening preserves data', async (t) => {
  const dir = join(await tempDir(t), 'not', 'yet', 'there');
  const before = await openAt(dir);
  const made = await before.publishArtifact({ title: 't', html: '<b>kept</b>' });
  const next = await before.updateArtifact({ id: made.id, expected_version: 1, html: 'two' });

  const after = await openAt(dir);
  assert.deepEqual(await after.getArtifact({ id: made.id, version: 1 }), made);
  assert.deepEqual(await after.getArtifact({ id: made.id }), next);
});
