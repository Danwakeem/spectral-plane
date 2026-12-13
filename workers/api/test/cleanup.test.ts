import { createScheduledController } from "cloudflare:test";
import { addPreviewImage, publishArtifact, reviseArtifact, takeDownArtifact } from "@spectral/core";
import { beforeAll, expect, it } from "vitest";
import worker from "../src/index";
import { artifactStore } from "../src/store";
import { count, env, META, migrate } from "./helpers";

beforeAll(migrate);

const NOW = new Date("2026-06-10T12:00:00.000Z");

const DAY_MS = 24 * 3_600_000;

async function publishAged(label: string, ageMs: number): Promise<string> {
  const result = await publishArtifact(
    { title: `[e2e] ${label}`, html: META },
    {
      principal: { label },
      store: artifactStore(env),
      now: new Date(NOW.getTime() - ageMs),
      viewBase: new URL("https://view.invalid"),
    },
  );
  if (!result.ok) throw new Error(result.error.message);
  return result.value.artifactId;
}

it("the cron deletes only e2e artifacts older than 24 hours, rows and blobs", async () => {
  const old = [await publishAged("e2e", DAY_MS + 1), await publishAged("e2e", 25 * 3_600_000)];
  const kept = [
    await publishAged("e2e", DAY_MS), // exactly 24 hours is not yet older than 24 hours
    await publishAged("e2e", DAY_MS - 1),
    await publishAged("e2e", 0),
    await publishAged("agent:test", 25 * 3_600_000),
    await publishAged("agent:e2e", 1000 * 3_600_000),
  ];

  await worker.scheduled(createScheduledController({ scheduledTime: NOW, cron: "17 3 * * *" }), env);

  const ids = async (column: string, table: string) =>
    (await env.DB.prepare(`SELECT ${column} AS id FROM ${table}`).all<{ id: string }>()).results
      .map((r) => r.id)
      .sort();
  expect(await ids("id", "artifacts")).toEqual([...kept].sort());
  expect(await ids("artifact_id", "versions")).toEqual([...kept].sort());
  expect(await ids("artifact_id", "links")).toEqual([...kept].sort());
  const blobs = (await env.ARTIFACTS.list()).objects.map((o) => o.key).sort();
  expect(blobs).toEqual(kept.map((id) => `artifacts/${id}/v1.html`).sort());
  for (const id of old) expect(blobs.join()).not.toContain(id);
  expect(await count("artifacts")).toBe(kept.length);
});

/** Version 2 with new bytes, then version 3 restoring version 1, which shares its file. */
async function reviseAndRestore(artifactId: string, label: string) {
  for (const input of [
    { artifactId, baseVersion: 1, html: `${META}<p>two</p>` },
    { artifactId, baseVersion: 2, fromVersion: 1 },
  ]) {
    const result = await reviseArtifact(input, { principal: { label }, store: artifactStore(env), now: NOW });
    if (!result.ok) throw new Error(result.error.message);
  }
}

async function everything(artifactId: string) {
  const rows = async (table: string, column: string) =>
    (await env.DB.prepare(`SELECT * FROM ${table} WHERE ${column} = ? ORDER BY rowid`).bind(artifactId).all()).results;
  return {
    artifacts: await rows("artifacts", "id"),
    versions: await rows("versions", "artifact_id"),
    links: await rows("links", "artifact_id"),
    files: (await env.ARTIFACTS.list({ prefix: `artifacts/${artifactId}/` })).objects.map((o) => o.key),
  };
}

it("deletes every version and file of a revised e2e artifact, each file once, and nothing of anyone else's", async () => {
  const expired = await publishAged("e2e", DAY_MS + 1);
  const theirs = await publishAged("agent:test", 25 * 3_600_000);
  await reviseAndRestore(expired, "e2e");
  await reviseAndRestore(theirs, "agent:test");
  const before = await everything(theirs);
  expect([before.versions.length, before.files.length]).toEqual([3, 2]);
  const doomed = (await everything(expired)).files;
  expect(doomed).toHaveLength(2);

  const deleted: string[] = [];
  const recording = {
    list: (options: R2ListOptions) => env.ARTIFACTS.list(options),
    delete: async (keys: string[]) => {
      deleted.push(...keys);
      await env.ARTIFACTS.delete(keys);
    },
  } as unknown as R2Bucket;
  await worker.scheduled(createScheduledController({ scheduledTime: NOW, cron: "17 3 * * *" }), {
    ...env,
    ARTIFACTS: recording,
  });

  expect(deleted.filter((key) => key.includes(expired)).sort()).toEqual(doomed.sort());
  expect(deleted.filter((key) => key.includes(theirs))).toEqual([]);
  expect(await everything(expired)).toEqual({ artifacts: [], versions: [], links: [], files: [] });
  expect(await everything(theirs)).toEqual(before);
});

it("deletes an expired e2e artifact together with its take-downs, and keeps everyone else's (the cascade)", async () => {
  const expired = await publishAged("e2e", DAY_MS + 1);
  const recent = await publishAged("e2e", 0);
  const theirs = await publishAged("agent:test", 25 * 3_600_000);
  const down = async (artifactId: string, label: string, times: number) => {
    for (let i = 0; i < times; i++) {
      // The API takes a page down once (T-0065); the rows after the first are as older data may hold them.
      if (i > 0) {
        await env.DB.prepare("INSERT INTO takedowns (artifact_id, created_at, created_by) VALUES (?, ?, ?)")
          .bind(artifactId, NOW.toISOString(), label)
          .run();
        continue;
      }
      const result = await takeDownArtifact({ artifactId }, { principal: { label }, store: artifactStore(env), now: NOW });
      if (!result.ok) throw new Error(result.error.message);
    }
  };
  await down(expired, "e2e", 3);
  await down(recent, "e2e", 1);
  await down(theirs, "agent:test", 2);
  const takedowns = async (artifactId: string) =>
    (await env.DB.prepare("SELECT id FROM takedowns WHERE artifact_id = ? ORDER BY id").bind(artifactId).all()).results;
  const kept = [await takedowns(recent), await takedowns(theirs)];
  expect([(await takedowns(expired)).length, kept[0]!.length, kept[1]!.length]).toEqual([3, 1, 2]);

  await worker.scheduled(createScheduledController({ scheduledTime: NOW, cron: "17 3 * * *" }), env);

  expect(await takedowns(expired)).toEqual([]);
  expect([await takedowns(recent), await takedowns(theirs)]).toEqual(kept);
  const left = await env.DB.prepare("SELECT id FROM artifacts WHERE id IN (?, ?, ?)").bind(expired, recent, theirs).all();
  expect(left.results.map((r) => r.id).sort()).toEqual([recent, theirs].sort());
});

it("deletes an expired e2e artifact's images, rows and files, and no image of anyone else's", async () => {
  const expired = await publishAged("e2e", DAY_MS + 1);
  const recent = await publishAged("e2e", 0);
  const theirs = await publishAged("agent:test", 25 * 3_600_000);
  const add = async (artifactId: string, label: string) => {
    const result = await addPreviewImage(
      { artifactId, imageBase64: "iVBORw0KGgo=" },
      { principal: { label }, store: artifactStore(env), now: NOW, viewBase: new URL("https://view.invalid") },
    );
    if (!result.ok) throw new Error(result.error.message);
  };
  await add(expired, "e2e");
  await add(expired, "e2e");
  await add(recent, "e2e");
  await add(theirs, "agent:test");
  const images = async (artifactId: string) => [
    (await env.DB.prepare("SELECT * FROM images WHERE artifact_id = ?").bind(artifactId).all()).results.length,
    (await env.ARTIFACTS.list({ prefix: `artifacts/${artifactId}/images/` })).objects.length,
  ];
  expect([await images(expired), await images(recent), await images(theirs)]).toEqual([
    [2, 2],
    [1, 1],
    [1, 1],
  ]);

  await worker.scheduled(createScheduledController({ scheduledTime: NOW, cron: "17 3 * * *" }), env);

  expect([await images(expired), await images(recent), await images(theirs)]).toEqual([
    [0, 0],
    [1, 1],
    [1, 1],
  ]);
  expect((await env.ARTIFACTS.list({ prefix: `artifacts/${expired}/` })).objects).toEqual([]);
});

it("deletes the file of an e2e image added while the clean-up is running", async () => {
  const expired = await publishAged("e2e", DAY_MS + 1);
  const theirs = await publishAged("agent:test", 25 * 3_600_000);
  const add = async (artifactId: string, label: string) => {
    const result = await addPreviewImage(
      { artifactId, imageBase64: "iVBORw0KGgo=" },
      { principal: { label }, store: artifactStore(env), now: NOW, viewBase: new URL("https://view.invalid") },
    );
    if (!result.ok) throw new Error(result.error.message);
  };
  await add(theirs, "agent:test");
  const files = async (artifactId: string) =>
    (await env.ARTIFACTS.list({ prefix: `artifacts/${artifactId}/images/` })).objects.length;

  // The add completes after the clean-up has read the files to delete, and before it deletes the rows.
  let added = false;
  const racing = {
    list: (options: R2ListOptions) => env.ARTIFACTS.list(options),
    delete: async (keys: string[]) => {
      if (!added) {
        added = true;
        await add(expired, "e2e");
        expect(await files(expired)).toBe(1);
        expect(keys.filter((key) => key.includes("/images/") && key.includes(expired))).toEqual([]);
      }
      await env.ARTIFACTS.delete(keys);
    },
  } as unknown as R2Bucket;
  await worker.scheduled(createScheduledController({ scheduledTime: NOW, cron: "17 3 * * *" }), {
    ...env,
    ARTIFACTS: racing,
  });

  expect(added).toBe(true);
  expect(await files(expired)).toBe(0);
  expect(await files(theirs)).toBe(1);
});

it("the cron deletes sessions past their end and keeps the others", async () => {
  await env.DB.prepare("INSERT INTO accounts (id, created_at, github_id, github_login) VALUES ('clean-up', ?, 987654, 'cleaner')").bind(NOW.toISOString()).run();
  const row = (fingerprint: string, expires: number) =>
    env.DB.prepare("INSERT INTO sessions (fingerprint, account_id, created_at, expires_at) VALUES (?, 'clean-up', ?, ?)").bind(fingerprint, NOW.toISOString(), new Date(NOW.getTime() + expires).toISOString());
  await env.DB.batch([row("past", -1000), row("now", 0), row("later", 1000)]);
  await worker.scheduled(createScheduledController({ scheduledTime: NOW, cron: "17 3 * * *" }), env);
  const left = (await env.DB.prepare("SELECT fingerprint FROM sessions ORDER BY fingerprint").all<{ fingerprint: string }>()).results;
  expect(left.map((r) => r.fingerprint)).toEqual(["later"]);
});
