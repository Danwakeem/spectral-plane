import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ArtifactService, CapabilityError, MAX_HTML_BYTES, type ErrorCode } from "../src/core.js";
import { InMemoryArtifactStore } from "../src/store.js";

const service = () => {
  let tick = 0;
  return new ArtifactService(new InMemoryArtifactStore(), () => new Date(Date.UTC(2026, 0, 1, 0, 0, tick++)));
};

const fails = (promise: Promise<unknown>, code: ErrorCode, currentVersion?: number) =>
  assert.rejects(promise, (e) => {
    assert.ok(e instanceof CapabilityError);
    assert.equal(e.code, code);
    assert.equal(e.currentVersion, currentVersion);
    return true;
  });

describe("publish and read", () => {
  it("creates version 1 with a trimmed title and unchanged html", async () => {
    const s = service();
    const html = "  <p>é 😀 \u0000</p>\r\n";
    const a = await s.publishArtifact({ title: "  Hello  ", html });
    assert.match(a.id, /^[A-Za-z0-9_-]{8,64}$/);
    assert.equal(a.version, 1);
    assert.equal(a.title, "Hello");
    assert.equal(a.html, html);
    assert.equal(a.createdAt, a.updatedAt);
    assert.deepEqual(await s.getArtifact(a.id), a);
    assert.notEqual((await s.publishArtifact({ title: "x", html })).id, a.id);
  });

  it("reports unknown artifacts and versions", async () => {
    const s = service();
    const { id } = await s.publishArtifact({ title: "t", html: "h" });
    await fails(s.getArtifact("missing-id"), "not_found");
    await fails(s.getArtifact(id, 2), "not_found");
    await fails(s.listVersions("missing-id"), "not_found");
    await fails(s.getArtifact(id, 0), "invalid_request");
    await fails(s.getArtifact(id, 1.5), "invalid_request");
  });
});

describe("validation", () => {
  it("rejects bad titles", async () => {
    const s = service();
    for (const title of [undefined, null, 5, "", " \n\t ", "a".repeat(201), "😀".repeat(201), "\ud800"]) {
      await fails(s.publishArtifact({ title: title as string, html: "h" }), "invalid_request");
    }
  });

  it("counts title length in code points after trimming", async () => {
    const a = await service().publishArtifact({ title: ` ${"😀".repeat(200)} `, html: "h" });
    assert.equal([...a.title].length, 200);
  });

  it("limits html by UTF-8 bytes", async () => {
    const s = service();
    for (const html of [undefined, 1, "", "\udc00"]) {
      await fails(s.publishArtifact({ title: "t", html: html as string }), "invalid_request");
    }
    const exact = "é".repeat(MAX_HTML_BYTES / 2);
    await s.publishArtifact({ title: "t", html: exact });
    await fails(s.publishArtifact({ title: "t", html: `${exact}a` }), "too_large");
  });

  it("validates updates before checking existence or version", async () => {
    const s = service();
    const base = { id: "missing-id", expectedVersion: 9, html: "h" };
    for (const expectedVersion of [undefined, 0, -1, 1.5, "1", Infinity]) {
      await fails(s.updateArtifact({ ...base, expectedVersion: expectedVersion as number }), "invalid_request");
    }
    await fails(s.updateArtifact({ ...base, html: "" }), "invalid_request");
    await fails(s.updateArtifact({ ...base, html: "a".repeat(MAX_HTML_BYTES + 1) }), "too_large");
    await fails(s.updateArtifact({ ...base, title: null as unknown as string }), "invalid_request");
    await fails(s.updateArtifact(base), "not_found");
  });
});

describe("update", () => {
  it("appends versions, keeps or replaces the title, and never changes history", async () => {
    const s = service();
    const v1 = await s.publishArtifact({ title: "one", html: "1" });
    const v2 = await s.updateArtifact({ id: v1.id, expectedVersion: 1, html: "2" });
    const v3 = await s.updateArtifact({ id: v1.id, expectedVersion: 2, html: "3", title: " three " });
    assert.deepEqual([v2.version, v2.title, v3.version, v3.title], [2, "one", 3, "three"]);
    assert.equal(v3.createdAt, v1.createdAt);
    assert.notEqual(v3.updatedAt, v1.updatedAt);
    assert.deepEqual(await s.getArtifact(v1.id, 1), v1);
    assert.deepEqual(await s.getArtifact(v1.id, 2), v2);
    assert.deepEqual(await s.getArtifact(v1.id), v3);
    assert.deepEqual(await s.listVersions(v1.id), [
      { version: 1, title: "one", createdAt: v1.updatedAt },
      { version: 2, title: "one", createdAt: v2.updatedAt },
      { version: 3, title: "three", createdAt: v3.updatedAt },
    ]);
    const stored = await s.getArtifact(v1.id, 1);
    assert.throws(() => Object.assign(stored, { html: "tampered" }), TypeError);
  });

  it("rejects stale and future expected versions with the current version", async () => {
    const s = service();
    const { id } = await s.publishArtifact({ title: "t", html: "1" });
    await s.updateArtifact({ id, expectedVersion: 1, html: "2" });
    await fails(s.updateArtifact({ id, expectedVersion: 1, html: "stale" }), "version_conflict", 2);
    await fails(s.updateArtifact({ id, expectedVersion: 3, html: "future" }), "version_conflict", 2);
    assert.equal((await s.listVersions(id)).length, 2);
  });

  it("lets exactly one of many concurrent updates win", async () => {
    const s = service();
    const { id } = await s.publishArtifact({ title: "t", html: "1" });
    // All callers read version 1 before any appends, so the store's atomic check is exercised.
    const results = await Promise.allSettled(
      Array.from({ length: 20 }, (_, i) => s.updateArtifact({ id, expectedVersion: 1, html: `w${i}` })),
    );
    assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
    for (const r of results) {
      if (r.status === "rejected") {
        assert.equal(r.reason.code, "version_conflict");
        assert.equal(r.reason.currentVersion, 2);
      }
    }
    assert.equal((await s.listVersions(id)).length, 2);
  });
});
