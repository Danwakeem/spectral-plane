// The rollback case: a Worker rollback does not revert D1, so the code in
// production before migration 0002 must keep working against the migrated
// database. Its statements are copied here from src/store.ts and src/cleanup.ts
// as of commit b3b9bc8, and must not follow later changes to those files.
// The viewer's and the clean-up's queries were still these at c777525, the code
// in production before revising, which a rollback of that deploy would restore.
import { applyD1Migrations } from "cloudflare:test";
import { publishArtifact, reviseArtifact, sha256Hex, type PublishContext } from "@spectral/core";
import { beforeAll, describe, expect, it } from "vitest";
import { artifactStore } from "../src/store";
import { call, env, headers, KEY, linkIdOf, META, tool } from "./helpers";

const OLD = {
  insertArtifact: "INSERT INTO artifacts (id, title, current_version, created_at, created_by) VALUES (?, ?, ?, ?, ?)",
  insertVersion:
    "INSERT INTO versions (artifact_id, version, r2_key, sha256, bytes, created_at, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)",
  insertLink: "INSERT INTO links (link_hash, artifact_id, created_at) VALUES (?, ?, ?)",
  find: `SELECT a.id, a.title, a.current_version, a.created_at, a.created_by,
                l.created_at AS link_created_at, l.revoked_at AS link_revoked_at
           FROM artifacts a LEFT JOIN links l ON l.artifact_id = a.id
          WHERE a.id = ?`,
  readLinked: `SELECT v.r2_key
           FROM links l
           JOIN artifacts a ON a.id = l.artifact_id
           JOIN versions v ON v.artifact_id = a.id AND v.version = COALESCE(l.pinned_version, a.current_version)
          WHERE l.link_hash = ? AND l.revoked_at IS NULL`,
};
const EXPIRED = "SELECT id FROM artifacts WHERE created_by = 'e2e' AND created_at < ?";

const AT = "2026-01-01T00:00:00.000Z";
const LINK = "2".repeat(26);

/** Publishes as the old code did: the file, then its three rows in one batch. */
async function oldPublish(artifactId: string, createdBy: string, linkId: string) {
  const key = `artifacts/${artifactId}/v1.html`;
  await env.ARTIFACTS.put(key, "<p>old</p>");
  await env.DB.batch([
    env.DB.prepare(OLD.insertArtifact).bind(artifactId, "Old title", 1, AT, createdBy),
    env.DB.prepare(OLD.insertVersion).bind(artifactId, 1, key, await sha256Hex("<p>old</p>"), 10, AT, createdBy),
    env.DB.prepare(OLD.insertLink).bind(await sha256Hex(linkId), artifactId, AT),
  ]);
}

const BEFORE = "01890000-0000-7000-8000-000000000001";
const AFTER = "01890000-0000-7000-8000-000000000002";
const E2E = "01890000-0000-7000-8000-000000000003";
const columns = async () =>
  (await env.DB.prepare("SELECT name, \"notnull\", dflt_value FROM pragma_table_info('versions')").all()).results;
let before: Record<string, unknown>[];
let after: Record<string, unknown>[];

beforeAll(async () => {
  await applyD1Migrations(env.DB, env.TEST_MIGRATIONS.slice(0, 1));
  before = await columns();
  await oldPublish(BEFORE, "agent:test", LINK);
  await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
  after = await columns();
});

describe("migration 0002", () => {
  it("only adds a nullable column to versions", () => {
    expect(env.TEST_MIGRATIONS.map((m) => m.name)).toEqual(["0001_init.sql", "0002_version_title.sql"]);
    expect(after).toEqual([...before, { name: "title", notnull: 0, dflt_value: null }]);
  });

  it("leaves the old code able to publish, find, serve and clean up", async () => {
    await oldPublish(AFTER, "agent:test", "3".repeat(26));
    await oldPublish(E2E, "e2e", "4".repeat(26));

    for (const id of [BEFORE, AFTER]) {
      expect(await env.DB.prepare(OLD.find).bind(id).first()).toMatchObject({ id, title: "Old title" });
    }
    for (const linkId of [LINK, "3".repeat(26)]) {
      expect(await env.DB.prepare(OLD.readLinked).bind(await sha256Hex(linkId)).first("r2_key")).toMatch(/v1\.html$/);
    }

    const cutoff = "2026-06-01T00:00:00.000Z";
    const expired = await env.DB.prepare(`SELECT r2_key FROM versions WHERE artifact_id IN (${EXPIRED})`)
      .bind(cutoff)
      .all();
    expect(expired.results).toEqual([{ r2_key: `artifacts/${E2E}/v1.html` }]);
    await env.DB.batch([
      env.DB.prepare(`DELETE FROM links WHERE artifact_id IN (${EXPIRED})`).bind(cutoff),
      env.DB.prepare(`DELETE FROM versions WHERE artifact_id IN (${EXPIRED})`).bind(cutoff),
      env.DB.prepare("DELETE FROM artifacts WHERE created_by = 'e2e' AND created_at < ?").bind(cutoff),
    ]);
    expect(await env.DB.prepare(OLD.find).bind(E2E).first()).toBeNull();
    expect(await env.DB.prepare(OLD.find).bind(AFTER).first()).not.toBeNull();
  });

  it("lets the new code find and read what the old code published", async () => {
    const response = await call("/v1/artifacts/lookup", {
      method: "POST",
      headers: headers(KEY, { "Content-Type": "application/json" }),
      body: JSON.stringify({ link: LINK }),
    });
    expect(await response.json()).toMatchObject({
      artifactId: BEFORE,
      versions: [{ version: 1, title: "Old title" }],
    });
    expect((await tool("read_artifact", { artifactId: BEFORE, version: 1 })).structuredContent).toEqual({
      artifactId: BEFORE,
      version: 1,
      title: "Old title",
      html: "<p>old</p>",
    });
  });
});

describe("the code from before revising, on artifacts that were revised", () => {
  const as = (label: string): PublishContext => ({
    principal: { label },
    store: artifactStore(env),
    now: new Date(AT),
    viewBase: new URL("https://view.invalid"),
  });

  /** Publishes, saves version 2, restores version 1 as 3 and saves version 4. */
  async function revisedArtifact(label: string) {
    const published = await publishArtifact({ title: "t", html: `${META}<p>one</p>` }, as(label));
    if (!published.ok) throw new Error(published.error.message);
    const { artifactId, viewUrl } = published.value;
    const shows: string[] = [];
    for (const change of [{ html: `${META}<p>two</p>` }, { fromVersion: 1 }, { html: `${META}<p>four</p>` }]) {
      const result = await reviseArtifact({ artifactId, baseVersion: shows.length + 1, ...change }, as(label));
      if (!result.ok) throw new Error(result.error.message);
      const key = await env.DB.prepare(OLD.readLinked).bind(await sha256Hex(linkIdOf(viewUrl))).first<string>("r2_key");
      shows.push(await (await env.ARTIFACTS.get(key!))!.text());
    }
    return { artifactId, shows };
  }

  const keys = async (artifactId: string) =>
    (await env.ARTIFACTS.list({ prefix: `artifacts/${artifactId}/` })).objects.map((o) => o.key);

  it("serves the newest version, and cleans up e2e's and only e2e's", async () => {
    const mine = await revisedArtifact("agent:test");
    const e2e = await revisedArtifact("e2e");
    for (const { shows } of [mine, e2e]) {
      expect(shows).toEqual([`${META}<p>two</p>`, `${META}<p>one</p>`, `${META}<p>four</p>`]);
    }
    expect([(await keys(mine.artifactId)).length, (await keys(e2e.artifactId)).length]).toEqual([3, 3]);

    const cutoff = "2026-06-01T00:00:00.000Z";
    const expired = await env.DB.prepare(`SELECT r2_key FROM versions WHERE artifact_id IN (${EXPIRED})`)
      .bind(cutoff)
      .all<{ r2_key: string }>();
    // The old query names a restored file twice; deleting it twice must not fail.
    const listed = expired.results.map((r) => r.r2_key).filter((key) => key.includes(e2e.artifactId));
    expect(listed).toHaveLength(4);
    await env.ARTIFACTS.delete(expired.results.map((r) => r.r2_key));
    await env.DB.batch([
      env.DB.prepare(`DELETE FROM links WHERE artifact_id IN (${EXPIRED})`).bind(cutoff),
      env.DB.prepare(`DELETE FROM versions WHERE artifact_id IN (${EXPIRED})`).bind(cutoff),
      env.DB.prepare("DELETE FROM artifacts WHERE created_by = 'e2e' AND created_at < ?").bind(cutoff),
    ]);

    const rows = async (artifactId: string) =>
      env.DB.prepare("SELECT COUNT(*) AS n FROM versions WHERE artifact_id = ?").bind(artifactId).first<number>("n");
    expect([await rows(e2e.artifactId), (await keys(e2e.artifactId)).length]).toEqual([0, 0]);
    expect([await rows(mine.artifactId), (await keys(mine.artifactId)).length]).toEqual([4, 3]);
  });
});
