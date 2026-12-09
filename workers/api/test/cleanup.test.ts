import { createScheduledController } from "cloudflare:test";
import { publishArtifact, reviseArtifact } from "@spectral/core";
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
