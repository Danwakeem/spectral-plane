import { createScheduledController } from "cloudflare:test";
import { publishArtifact } from "@spectral/core";
import { beforeAll, expect, it } from "vitest";
import worker from "../src/index";
import { artifactStore } from "../src/store";
import { count, env, migrate } from "./helpers";

beforeAll(migrate);

const NOW = new Date("2026-06-10T12:00:00.000Z");

async function publishAged(label: string, hoursOld: number): Promise<string> {
  const result = await publishArtifact(
    { title: `[e2e] ${label}`, html: "x" },
    {
      principal: { label },
      store: artifactStore(env),
      now: new Date(NOW.getTime() - hoursOld * 3_600_000),
      viewBase: new URL("https://view.invalid"),
    },
  );
  if (!result.ok) throw new Error(result.error.message);
  return result.value.artifactId;
}

it("the cron deletes only e2e artifacts older than 24 hours, rows and blobs", async () => {
  const oldE2e = await publishAged("e2e", 25);
  const kept = [
    await publishAged("e2e", 23),
    await publishAged("e2e", 0),
    await publishAged("agent:test", 25),
    await publishAged("agent:e2e", 1000),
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
  expect(blobs.join()).not.toContain(oldE2e);
  expect(await count("artifacts")).toBe(4);
});
