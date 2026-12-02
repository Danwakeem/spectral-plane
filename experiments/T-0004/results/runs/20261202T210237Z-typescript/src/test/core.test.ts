import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { ArtifactService } from '../src/core.ts';
import { ArtifactError, type ErrorCode } from '../src/errors.ts';
import { FsStorage } from '../src/fs-storage.ts';

let dir: string;
let service: ArtifactService;
const open = async () => new ArtifactService(await FsStorage.open(dir));

before(async () => {
  dir = await mkdtemp(join(tmpdir(), 'artifact-core-'));
  service = await open();
});
after(() => rm(dir, { recursive: true, force: true }));

const rejects = (promise: Promise<unknown>, code: ErrorCode, current?: number) =>
  assert.rejects(promise, (err: unknown) => {
    assert.ok(err instanceof ArtifactError, String(err));
    assert.equal(err.code, code);
    assert.equal(err.currentVersion, current);
    return true;
  });

const publish = () => service.publishArtifact({ title: 'T', html: '<p>1</p>' });

describe('publish and get', () => {
  test('creates version 1 with a trimmed title and unchanged html', async () => {
    const html = '\uFEFF <p>héllo 🎉\r\n\u0000\u2028</p>\n ';
    const created = await service.publishArtifact({ title: '  Hello \n', html });
    assert.match(created.id, /^[A-Za-z0-9_-]{8,64}$/);
    assert.equal(created.version, 1);
    assert.equal(created.title, 'Hello');
    assert.equal(created.html, html);
    assert.equal(created.created_at, created.updated_at);
    assert.match(created.created_at, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/);
    assert.deepEqual(await service.getArtifact({ id: created.id }), created);
  });

  test('title limit counts code points', async () => {
    await service.publishArtifact({ title: ` ${'🎉'.repeat(200)} `, html: 'x' });
    await rejects(service.publishArtifact({ title: '🎉'.repeat(201), html: 'x' }), 'invalid_request');
    for (const title of [undefined, null, 5, '', ' \t\n ']) {
      await rejects(service.publishArtifact({ title, html: 'x' }), 'invalid_request');
    }
  });

  test('html limit counts UTF-8 bytes', async () => {
    await service.publishArtifact({ title: 't', html: 'é'.repeat(524_288) });
    await rejects(service.publishArtifact({ title: 't', html: 'é'.repeat(524_288) + 'x' }), 'too_large');
    for (const html of [undefined, null, 1, '']) {
      await rejects(service.publishArtifact({ title: 't', html }), 'invalid_request');
    }
  });

  test('unknown ids and versions are not_found, including path-like and re-cased ids', async () => {
    const { id } = await publish();
    for (const bad of ['missing-artifact', '../artifacts', '..', '', id.toUpperCase()]) {
      await rejects(service.getArtifact({ id: bad }), 'not_found');
    }
    await rejects(service.getArtifact({ id, version: 2 }), 'not_found');
    await rejects(service.getArtifact({ id, version: 1e30 }), 'not_found');
    for (const version of [0, -1, 1.5, '1', null]) {
      await rejects(service.getArtifact({ id, version }), 'invalid_request');
    }
  });
});

describe('update', () => {
  test('appends versions, keeps or replaces the title, preserves history', async () => {
    const v1 = await publish();
    const v2 = await service.updateArtifact({ id: v1.id, expected_version: 1, html: '2' });
    const v3 = await service.updateArtifact({ id: v1.id, expected_version: 2, html: '3', title: ' New ' });
    assert.deepEqual([v2.version, v2.title, v3.version, v3.title], [2, 'T', 3, 'New']);
    assert.equal(v3.created_at, v1.created_at);
    assert.deepEqual(await service.getArtifact({ id: v1.id, version: 1 }), v1);
    assert.deepEqual(await service.getArtifact({ id: v1.id, version: 2 }), v2);
    assert.deepEqual(await service.getArtifact({ id: v1.id }), v3);
  });

  test('reports conflicts with the current version', async () => {
    const { id } = await publish();
    await rejects(service.updateArtifact({ id, expected_version: 2, html: 'x' }), 'version_conflict', 1);
  });

  test('validation comes before existence checks', async () => {
    await rejects(service.updateArtifact({ id: 'nope', expected_version: 0, html: 'x' }), 'invalid_request');
    await rejects(service.updateArtifact({ id: 'nope', expected_version: 1, html: '' }), 'invalid_request');
    await rejects(service.updateArtifact({ id: 'nope', html: 'x' }), 'invalid_request');
    await rejects(
      service.updateArtifact({ id: 'nope', expected_version: 1, html: 'x', title: null }),
      'invalid_request',
    );
    await rejects(service.updateArtifact({ id: 'nope', expected_version: 1, html: 'x' }), 'not_found');
  });

  test('exactly one of many parallel updates wins each round', async () => {
    const { id } = await publish();
    for (let expected = 1; expected <= 5; expected++) {
      const results = await Promise.allSettled(
        Array.from({ length: 25 }, (_, i) =>
          service.updateArtifact({ id, expected_version: expected, html: `writer ${i}` }),
        ),
      );
      const winners = results.filter((r) => r.status === 'fulfilled');
      assert.equal(winners.length, 1);
      for (const result of results) {
        if (result.status === 'rejected') {
          assert.equal(result.reason.code, 'version_conflict');
          assert.equal(result.reason.currentVersion, expected + 1);
        }
      }
      assert.deepEqual(await service.getArtifact({ id }), winners[0]!.value);
    }
  });
});

describe('list_versions', () => {
  test('pages oldest first with a default limit of 20', async () => {
    const { id } = await publish();
    for (let v = 1; v < 25; v++) await service.updateArtifact({ id, expected_version: v, html: 'x', title: `v${v + 1}` });
    const first = await service.listVersions({ id });
    assert.equal(first.versions.length, 20);
    const second = await service.listVersions({ id, cursor: first.next_cursor });
    assert.equal(second.next_cursor, null);
    assert.deepEqual(
      [...first.versions, ...second.versions].map((v) => v.version),
      Array.from({ length: 25 }, (_, i) => i + 1),
    );
    assert.deepEqual(Object.keys(first.versions[0]!).sort(), ['created_at', 'title', 'version']);
    assert.equal(second.versions.at(-1)!.title, 'v25');
    assert.equal((await service.listVersions({ id, limit: 25 })).next_cursor, null);
  });

  test('rejects bad limits and cursors that were not issued for the artifact', async () => {
    const a = await publish();
    const b = await publish();
    for (const id of [a.id, b.id]) await service.updateArtifact({ id, expected_version: 1, html: 'x' });
    const cursor = (await service.listVersions({ id: a.id, limit: 1 })).next_cursor!;
    for (const limit of [0, 101, 1.5, '2', null, NaN]) {
      await rejects(service.listVersions({ id: a.id, limit }), 'invalid_request');
    }
    for (const bad of ['', 'abc', '2', `${cursor}x`, cursor.replace(/^2/, '1'), 7, null]) {
      await rejects(service.listVersions({ id: a.id, cursor: bad }), 'invalid_request');
    }
    await rejects(service.listVersions({ id: b.id, cursor }), 'invalid_request');
    await rejects(service.listVersions({ id: 'missing-artifact' }), 'not_found');
  });
});

describe('durability', () => {
  test('data and cursors survive reopening; staging leftovers are ignored', async () => {
    const { id } = await publish();
    const v2 = await service.updateArtifact({ id, expected_version: 1, html: 'two', title: '🎉'.repeat(200) });
    const cursor = (await service.listVersions({ id, limit: 1 })).next_cursor;
    await writeFile(join(dir, 'tmp', 'half-written'), '{"tit');
    service = await open();
    assert.deepEqual(await service.getArtifact({ id }), v2);
    assert.equal((await service.listVersions({ id, cursor })).versions[0]!.title, v2.title);
  });

  test('creates a missing data directory', async () => {
    const storage = await FsStorage.open(join(dir, 'deeply', 'nested'));
    await new ArtifactService(storage).publishArtifact({ title: 't', html: 'x' });
  });
});
