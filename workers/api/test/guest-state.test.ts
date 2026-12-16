// A guest's change to a slot, at the statement (R-0007 §4.2, T-0047). The end-to-end behaviour is in
// workers/view/test/state.test.mjs; here: what the one batch does when the page goes down after the
// capability's own check, which no request can arrange.
import { MAX_GUEST_CHANGES_PER_DAY, sha256Hex } from "@spectral/core";
import { beforeAll, describe, expect, it } from "vitest";
import { artifactStore } from "../src/store";
import { env, httpPublish, KEY, linkIdOf, META, migrate } from "./helpers";

beforeAll(migrate);

/** A public page with one slot "k". Visitors may change its data (T-0148) unless `on` is false: the owner has to allow it, in the app. */
async function published(on = true) {
  const response = await httpPublish({ title: "t", html: `<!doctype html>${META}<p>x</p>` }, KEY);
  const body = await response.json<{ artifactId: string; viewUrl: string }>();
  const linkId = linkIdOf(body.viewUrl);
  const at = new Date().toISOString();
  if (on) await env.DB.prepare("UPDATE artifacts SET visitor_edits = 'on' WHERE id = ?").bind(body.artifactId).run();
  await env.DB.batch([
    env.DB.prepare("INSERT INTO state_changes (artifact_id, seq, key, value, created_at, created_by) VALUES (?, 1, 'k', '1', ?, 'agent:test')").bind(body.artifactId, at),
    env.DB.prepare("INSERT INTO state_slots (artifact_id, key, value, seq, updated_at, updated_by) VALUES (?, 'k', '1', 1, ?, 'agent:test')").bind(body.artifactId, at),
  ]);
  return { artifactId: body.artifactId, linkId, linkHash: await sha256Hex(linkId) };
}

const change = (linkHash: string, over: Record<string, unknown> = {}) => ({
  linkHash,
  key: "k",
  value: "2",
  baseSeq: 1,
  at: new Date().toISOString(),
  since: new Date(Date.now() - 86_400_000).toISOString(),
  maxSince: MAX_GUEST_CHANGES_PER_DAY,
  keepChanges: 1000,
  ...over,
});
const changes = async (artifactId: string) =>
  (await env.DB.prepare("SELECT seq, created_by FROM state_changes WHERE artifact_id = ? ORDER BY seq").bind(artifactId).all()).results;

describe("changeSlotAsGuest", () => {
  it("writes nothing when the link is revoked, even though the caller had checked it", async () => {
    const { artifactId, linkHash } = await published();
    await env.DB.prepare("UPDATE links SET revoked_at = '2026-01-01T00:00:00.000Z' WHERE link_hash = ?").bind(linkHash).run();
    expect(await artifactStore(env).changeSlotAsGuest(change(linkHash))).toEqual({ kind: "gone" });
    expect(await changes(artifactId)).toEqual([{ seq: 1, created_by: "agent:test" }]);
    expect(await artifactStore(env).readLinkedSlots(linkHash)).toBeNull();
  });

  it("never creates a slot, and is told so", async () => {
    const { artifactId, linkHash } = await published();
    expect(await artifactStore(env).changeSlotAsGuest(change(linkHash, { key: "new", baseSeq: 0 }))).toEqual({ kind: "missing" });
    expect(await artifactStore(env).changeSlotAsGuest(change(linkHash, { key: "new", baseSeq: 1 }))).toEqual({ kind: "missing" });
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM state_slots WHERE artifact_id = ?").bind(artifactId).first<{ n: number }>())!.n).toBe(1);
  });

  it("counts only guests' changes since the cut-off", async () => {
    const { artifactId, linkHash } = await published();
    expect(await artifactStore(env).changeSlotAsGuest(change(linkHash, { maxSince: 1 }))).toEqual({ kind: "done", seq: 2 });
    expect(await artifactStore(env).changeSlotAsGuest(change(linkHash, { value: "3", baseSeq: 2, maxSince: 1 }))).toEqual({ kind: "limit" });
    expect(await artifactStore(env).changeSlotAsGuest(change(linkHash, { value: "3", baseSeq: 2, maxSince: 2 }))).toEqual({ kind: "done", seq: 3 });
    expect(await changes(artifactId)).toHaveLength(3);
  });

  // T-0148, must hold 1, 3 and 5: the setting is checked in the statement that writes.
  it("refuses, and writes nothing, on a public page whose owner has not let visitors change its data", async () => {
    const { artifactId, linkHash } = await published(false);
    expect(await artifactStore(env).changeSlotAsGuest(change(linkHash))).toEqual({ kind: "refused" });
    expect(await changes(artifactId)).toEqual([{ seq: 1, created_by: "agent:test" }]);
    // A read through the link still works, and says so.
    expect(await artifactStore(env).readLinkedSlots(linkHash)).toMatchObject({ seq: 1, visitorsCanChange: false });
  });

  it("refuses at the statement when the owner turns the setting off after the capability's own checks (no race)", async () => {
    const { artifactId, linkHash } = await published();
    expect((await artifactStore(env).readLinkedSlots(linkHash))!.visitorsCanChange).toBe(true);
    await env.DB.prepare("UPDATE artifacts SET visitor_edits = NULL WHERE id = ?").bind(artifactId).run();
    expect(await artifactStore(env).changeSlotAsGuest(change(linkHash))).toEqual({ kind: "refused" });
    expect(await changes(artifactId)).toEqual([{ seq: 1, created_by: "agent:test" }]);
  });

  it("is `gone`, not `refused`, on a restricted page whatever its column holds, and writes nothing", async () => {
    const { artifactId, linkHash } = await published();
    await env.DB.prepare("UPDATE artifacts SET visibility = 'restricted' WHERE id = ?").bind(artifactId).run();
    expect(await artifactStore(env).changeSlotAsGuest(change(linkHash))).toEqual({ kind: "gone" });
    expect(await artifactStore(env).readLinkedSlots(linkHash)).toBeNull();
    expect(await changes(artifactId)).toEqual([{ seq: 1, created_by: "agent:test" }]);
  });
});
