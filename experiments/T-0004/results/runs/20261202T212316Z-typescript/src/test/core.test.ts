import assert from "node:assert/strict";
import { readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { CapabilityError, type ErrorCode } from "../src/core/errors.js";
import { ArtifactService } from "../src/core/service.js";
import { FsStorage } from "../src/storage/fs-storage.js";
import { tempDir } from "./helpers.js";

const open = async (dir: string) => new ArtifactService(await FsStorage.open(dir));
const fresh = async (t: TestContext) => open(await tempDir(t));

async function rejects(promise: Promise<unknown>, code: ErrorCode, currentVersion?: number) {
  await assert.rejects(promise, (error) => {
    assert.ok(error instanceof CapabilityError, String(error));
    assert.equal(error.code, code);
    assert.equal(error.currentVersion, currentVersion);
    return true;
  });
}

test("publish, get, update and keep history", async (t) => {
  const service = await fresh(t);
  const v1 = await service.publishArtifact({ title: "  Hello  ", html: "<p>1</p>" });
  assert.match(v1.id, /^[A-Za-z0-9_-]{8,64}$/);
  assert.equal(v1.version, 1);
  assert.equal(v1.title, "Hello");
  assert.equal(v1.created_at, v1.updated_at);
  assert.match(v1.created_at, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/);

  const v2 = await service.updateArtifact({ id: v1.id, expected_version: 1, html: "<p>2</p>", title: undefined });
  assert.equal(v2.title, "Hello");
  assert.equal(v2.created_at, v1.created_at);
  const v3 = await service.updateArtifact({ id: v1.id, expected_version: 2, html: "<p>3</p>", title: "New" });

  assert.deepEqual(await service.getArtifact({ id: v1.id, version: undefined }), v3);
  assert.deepEqual(await service.getArtifact({ id: v1.id, version: 1 }), v1);
  assert.deepEqual(await service.getArtifact({ id: v1.id, version: 2 }), v2);
});

test("title and html validation", async (t) => {
  const service = await fresh(t);
  const publish = (title: unknown, html: unknown) => service.publishArtifact({ title, html });

  for (const title of [undefined, null, 5, "", " \n\t ", "a".repeat(201), "😀".repeat(201), "\ud800"]) {
    await rejects(publish(title, "x"), "invalid_request");
  }
  assert.equal((await publish(` ${"😀".repeat(200)} `, "x")).title, "😀".repeat(200));

  for (const html of [undefined, null, 5, "", "a\udc00"]) await rejects(publish("t", html), "invalid_request");
  await rejects(publish("t", "a".repeat(1_048_577)), "too_large");
  await rejects(publish("t", "é".repeat(524_289)), "too_large");
  const largest = "é".repeat(524_288);
  assert.equal((await publish("t", largest)).html, largest);
});

test("html is stored byte for byte", async (t) => {
  const service = await fresh(t);
  const html = "\ufeff  <p>\r\n\0 é 😀 \u2028</p>\n\n";
  const { id } = await service.publishArtifact({ title: 'quote " and \n newline', html });
  const read = await service.getArtifact({ id, version: undefined });
  assert.deepEqual(Buffer.from(read.html), Buffer.from(html));
  assert.equal(read.title, 'quote " and \n newline');
});

test("version, expected_version and id errors, with precedence", async (t) => {
  const service = await fresh(t);
  const { id } = await service.publishArtifact({ title: "t", html: "x" });
  const update = (target: unknown, expected_version: unknown, html: unknown = "y") =>
    service.updateArtifact({ id: target, expected_version, html, title: undefined });

  for (const bad of [undefined, null, 0, -1, 1.5, "1", NaN]) await rejects(update(id, bad), "invalid_request");
  for (const bad of [null, 0, 1.5, "1"]) {
    await rejects(service.getArtifact({ id, version: bad }), "invalid_request");
  }
  await rejects(service.updateArtifact({ id, expected_version: 1, html: "y", title: null }), "invalid_request");

  await rejects(update("missing-artifact", 1, ""), "invalid_request");
  await rejects(update("missing-artifact", 1), "not_found");
  await rejects(update(id, 2), "version_conflict", 1);
  await rejects(service.getArtifact({ id, version: 2 }), "not_found");
  for (const unknown of ["missing-artifact", "../../etc/passwd", "", id.toUpperCase()]) {
    await rejects(service.getArtifact({ id: unknown, version: undefined }), "not_found");
    await rejects(service.listVersions({ id: unknown, limit: undefined, cursor: undefined }), "not_found");
  }
});

test("pagination and cursors", async (t) => {
  const dir = await tempDir(t);
  const service = await open(dir);
  const { id } = await service.publishArtifact({ title: "v1", html: "x" });
  for (let n = 1; n < 45; n++) {
    await service.updateArtifact({ id, expected_version: n, html: "x", title: `v${n + 1}` });
  }
  const list = (limit?: unknown, cursor?: unknown, target = id, from = service) =>
    from.listVersions({ id: target, limit, cursor });

  const first = await list();
  assert.equal(first.versions.length, 20);
  const second = await list(undefined, first.next_cursor);
  // A cursor stays valid after a restart.
  const third = await list(undefined, second.next_cursor, id, await open(dir));
  assert.equal(third.next_cursor, null);
  const all = [...first.versions, ...second.versions, ...third.versions];
  assert.deepEqual(all.map((v) => v.version), Array.from({ length: 45 }, (_, i) => i + 1));
  assert.deepEqual(all.map((v) => v.title), all.map((v) => `v${v.version}`));
  assert.equal((await list(45)).next_cursor, null);
  assert.equal((await list(100)).versions.length, 45);

  for (const limit of [0, 101, 1.5, "5", null, NaN]) await rejects(list(limit), "invalid_request");
  const other = (await service.publishArtifact({ title: "o", html: "x" })).id;
  const cursor = first.next_cursor!;
  for (const bad of ["", "abc", "20", `${cursor}x`, cursor.replace("20.", "21."), 20, null]) {
    await rejects(list(undefined, bad), "invalid_request");
  }
  await rejects(list(undefined, cursor, other), "invalid_request");
});

test("exactly one of many concurrent updates wins", async (t) => {
  const service = await fresh(t);
  const { id } = await service.publishArtifact({ title: "t", html: "x" });
  for (let round = 1; round <= 5; round++) {
    const results = await Promise.allSettled(
      Array.from({ length: 30 }, (_, i) =>
        service.updateArtifact({ id, expected_version: round, html: `${round}-${i}`, title: undefined }),
      ),
    );
    const winners = results.filter((r) => r.status === "fulfilled");
    assert.equal(winners.length, 1);
    for (const r of results) {
      if (r.status === "rejected") {
        assert.equal(r.reason.code, "version_conflict");
        assert.equal(r.reason.currentVersion, round + 1);
      }
    }
    assert.deepEqual(await service.getArtifact({ id, version: undefined }), winners[0]!.value);
  }
});

test("data survives reopening, and leftovers of a torn write are discarded", async (t) => {
  const dir = join(await tempDir(t), "nested", "data");
  const before = await open(dir);
  const v1 = await before.publishArtifact({ title: "t", html: "one" });
  const v2 = await before.updateArtifact({ id: v1.id, expected_version: 1, html: "two", title: undefined });

  await writeFile(join(dir, "tmp", "half-written"), '{"version":3,');
  const after = await open(dir);
  assert.deepEqual(await readdir(join(dir, "tmp")), []);
  assert.deepEqual(await after.getArtifact({ id: v1.id, version: undefined }), v2);
  assert.deepEqual(await after.getArtifact({ id: v1.id, version: 1 }), v1);
  const v3 = await after.updateArtifact({ id: v1.id, expected_version: 2, html: "three", title: undefined });
  assert.equal(v3.version, 3);
});
