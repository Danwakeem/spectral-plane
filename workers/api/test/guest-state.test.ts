// A guest's change to a slot, at the statement (R-0007 §4.2, T-0047). The end-to-end behaviour is in
// workers/view/test/state.test.mjs; here: what the one batch does when the page goes down after the
// capability's own check, which no request can arrange.
import { MAX_GUEST_CHANGES_PER_DAY, sha256Hex, writeState } from "@spectral/core";
import { beforeAll, describe, expect, it } from "vitest";
import { artifactStore } from "../src/store";
import { env, httpPublish, KEY, linkIdOf, META, migrate } from "./helpers";

beforeAll(migrate);

async function published() {
  const response = await httpPublish({ title: "t", html: `<!doctype html>${META}<p>x</p>` }, KEY);
  const body = await response.json<{ artifactId: string; viewUrl: string }>();
  const linkId = linkIdOf(body.viewUrl);
  const at = new Date().toISOString();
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
});

describe("writeState", () => {
  it("asks the flag only after the link is known to be live, and not at all for a link that is gone", async () => {
    const { linkId, linkHash } = await published();
    let asked = 0;
    const ctx = { store: artifactStore(env), now: new Date(), writesEnabled: async () => (asked++, false) };
    const body = new TextEncoder().encode(JSON.stringify({ key: "k", value: 2, baseSeq: 1 }));
    expect(await writeState({ linkId: "x", body }, ctx)).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect(await writeState({ linkId: "0".repeat(26), body }, ctx)).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect(asked).toBe(0);
    expect(await writeState({ linkId, body }, ctx)).toMatchObject({ ok: false, error: { message: "page state is switched off right now" } });
    expect(asked).toBe(1);
    await env.DB.prepare("UPDATE links SET revoked_at = '2026-01-01T00:00:00.000Z' WHERE link_hash = ?").bind(linkHash).run();
    expect(await writeState({ linkId, body }, ctx)).toMatchObject({ ok: false, error: { message: "no such link" } });
    expect(asked).toBe(1);
  });
});
