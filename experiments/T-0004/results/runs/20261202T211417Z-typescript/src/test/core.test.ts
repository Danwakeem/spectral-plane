import assert from 'node:assert/strict';
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { ServiceError, type ErrorCode } from '../src/errors.ts';
import { openService, tempDir } from './helpers.ts';

function fails(promise: Promise<unknown>, code: ErrorCode, currentVersion?: number) {
  return assert.rejects(promise, (error) => {
    assert.ok(error instanceof ServiceError, String(error));
    assert.equal(error.code, code);
    assert.equal(error.currentVersion, currentVersion);
    return true;
  });
}

const any = (value: unknown) => value as never;

test('publish, update and read back versions', async (t) => {
  const service = await openService(await tempDir(t));
  const html = '﻿<p>héllo\r\n\0 😀</p>\n';
  const v1 = await service.publishArtifact('  Title \n', html);
  assert.match(v1.id, /^[A-Za-z0-9_-]{8,64}$/);
  assert.equal(v1.title, 'Title');
  assert.equal(v1.version, 1);
  assert.equal(v1.created_at, v1.updated_at);

  const v2 = await service.updateArtifact(v1.id, 1, '<p>2</p>');
  const v3 = await service.updateArtifact(v1.id, 2, '<p>3</p>', 'New');
  assert.equal(v2.title, 'Title');
  assert.equal(v3.title, 'New');
  assert.equal(v3.created_at, v1.created_at);
  assert.deepEqual(await service.getArtifact(v1.id), v3);
  assert.deepEqual(await service.getArtifact(v1.id, 1), v1);
  assert.equal((await service.getArtifact(v1.id, 1)).html, html);
});

test('title and html limits', async (t) => {
  const service = await openService(await tempDir(t));
  const longest = '😀'.repeat(200);
  assert.equal((await service.publishArtifact(` ${longest} `, 'x')).title, longest);
  for (const title of ['', '  \t ', 'a'.repeat(201), `${longest}a`, '\ud800', any(1), any(null), any(undefined)]) {
    await fails(service.publishArtifact(title, 'x'), 'invalid_request');
  }
  for (const html of ['', '\udc00', any(5), any(null), any(undefined)]) {
    await fails(service.publishArtifact('t', html), 'invalid_request');
  }
  const full = 'é'.repeat(524_288); // exactly 1 MiB in UTF-8
  assert.equal((await service.publishArtifact('t', full)).html, full);
  await fails(service.publishArtifact('t', `${full}a`), 'too_large');
});

test('argument validation precedes lookup', async (t) => {
  const service = await openService(await tempDir(t));
  for (const version of [0, -1, 1.5, NaN, any('1'), any(null)]) {
    await fails(service.getArtifact('missing-id', version), 'invalid_request');
    await fails(service.updateArtifact('missing-id', version, 'x'), 'invalid_request');
  }
  for (const limit of [0, 101, 2.5, any('5'), any(null)]) {
    await fails(service.listVersions('missing-id', limit), 'invalid_request');
  }
  await fails(service.updateArtifact('missing-id', 1, ''), 'invalid_request');
  await fails(service.updateArtifact('missing-id', 1, 'x', any(null)), 'invalid_request');
  await fails(service.getArtifact(any(undefined)), 'invalid_request');
});

test('not found, including traversal and case aliases', async (t) => {
  const service = await openService(await tempDir(t));
  const { id } = await service.publishArtifact('t', 'x');
  for (const missing of ['0'.repeat(32), '..', '../artifacts', id.toUpperCase()]) {
    // An all-digit ID has no distinct upper-case form.
    if (missing === id) continue;
    await fails(service.getArtifact(missing), 'not_found');
    await fails(service.updateArtifact(missing, 1, 'y'), 'not_found');
    await fails(service.listVersions(missing), 'not_found');
  }
  await fails(service.getArtifact(id, 2), 'not_found');
  await fails(service.getArtifact(id, 1e300), 'not_found');
});

test('conflicts report the current version', async (t) => {
  const service = await openService(await tempDir(t));
  const { id } = await service.publishArtifact('t', 'x');
  await service.updateArtifact(id, 1, 'y');
  await fails(service.updateArtifact(id, 1, 'z'), 'version_conflict', 2);
  await fails(service.updateArtifact(id, 3, 'z'), 'version_conflict', 2);
});

test('exactly one of many concurrent updates wins each round', async (t) => {
  const dir = await tempDir(t);
  const service = await openService(dir);
  const { id } = await service.publishArtifact('t', 'x');
  for (let expected = 1; expected <= 5; expected++) {
    const results = await Promise.allSettled(
      Array.from({ length: 25 }, (_, i) => service.updateArtifact(id, expected, `writer ${i}`)),
    );
    const winners = results.filter((r) => r.status === 'fulfilled');
    assert.equal(winners.length, 1);
    for (const r of results) {
      if (r.status === 'rejected') {
        assert.equal(r.reason.code, 'version_conflict');
        assert.equal(r.reason.currentVersion, expected + 1);
      }
    }
    assert.deepEqual(await service.getArtifact(id), winners[0]!.value);
  }
  assert.deepEqual(await readdir(join(dir, 'tmp')), []);
});

test('pagination and cursors', async (t) => {
  const dir = await tempDir(t);
  const service = await openService(dir);
  const { id } = await service.publishArtifact('v1', 'x');
  // A long, heavily escaped title makes the header exercise the metadata reader.
  const long = `a${'\u0001'.repeat(198)}b`;
  for (let v = 1; v < 25; v++) await service.updateArtifact(id, v, 'x', v === 24 ? long : `v${v + 1}`);

  const first = await service.listVersions(id);
  assert.deepEqual(first.versions.map((v) => v.version), Array.from({ length: 20 }, (_, i) => i + 1));
  const rest = await service.listVersions(id, undefined, first.next_cursor!);
  assert.deepEqual(rest.versions.map((v) => v.version), [21, 22, 23, 24, 25]);
  assert.equal(rest.versions.at(-1)!.title, long);
  assert.equal(rest.next_cursor, null);
  assert.equal((await service.listVersions(id, 25)).next_cursor, null);

  // Still valid after a restart.
  const reopened = await openService(dir);
  assert.deepEqual(await reopened.listVersions(id, undefined, first.next_cursor!), rest);

  const other = await service.publishArtifact('other', 'x');
  const cursor = first.next_cursor!;
  for (const bad of ['', 'abc', '20', `${cursor}x`, cursor.replace('20.', '21.'), any(null), any(20)]) {
    await fails(service.listVersions(id, 5, bad), 'invalid_request');
  }
  await fails(service.listVersions(other.id, 5, cursor), 'invalid_request');
});

test('data survives reopening, and stray temporaries are harmless', async (t) => {
  const dir = join(await tempDir(t), 'not', 'yet', 'there');
  const service = await openService(dir);
  const v1 = await service.publishArtifact('t', 'x');
  const v2 = await service.updateArtifact(v1.id, 1, 'y');
  const { writeFile } = await import('node:fs/promises');
  await writeFile(join(dir, 'tmp', 'half-written'), '{"title":');

  const reopened = await openService(dir);
  assert.deepEqual(await reopened.getArtifact(v1.id), v2);
  assert.deepEqual(await reopened.getArtifact(v1.id, 1), v1);
  assert.deepEqual(await readdir(join(dir, 'tmp')), []);
});
