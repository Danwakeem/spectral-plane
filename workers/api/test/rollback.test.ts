// The rollback case: a Worker rollback does not revert D1, so the code in
// production before migration 0002 must keep working against the migrated
// database. Its statements are copied here from src/store.ts and src/cleanup.ts
// as of commit b3b9bc8, and must not follow later changes to those files.
// The viewer's and the clean-up's queries were still these at c777525, the code
// in production before revising, which a rollback of that deploy would restore.
import { applyD1Migrations } from "cloudflare:test";
import {
  addPreviewImage,
  publishArtifact,
  reviseArtifact,
  sha256Hex,
  takeDownArtifact,
  type PublishContext,
} from "@spectral/core";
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
    expect(env.TEST_MIGRATIONS.map((m) => m.name)).toEqual([
      "0001_init.sql",
      "0002_version_title.sql",
      "0003_takedowns.sql",
      "0004_images.sql",
      "0005_state.sql",
      "0006_accounts.sql",
      "0007_limits_suspension.sql",
      "0008_sign_in.sql",
      "0009_link_id.sql",
      "0010_identities.sql",
      "0011_image_fetches.sql",
      "0012_account_page.sql",
      "0013_comments.sql",
      "0014_ask_before_joining.sql",
      "0015_profile_name.sql",
      "0016_comment_typed.sql",
      "0017_profile_picture.sql",
      "0018_screenshots.sql",
      "0019_preview_slot.sql",
      "0020_folders.sql",
      "0021_visibility.sql",
      "0022_page_pins.sql",
      "0023_visitor_edits.sql",
      "0024_page_grants.sql",
      "0025_invites.sql",
      "0026_spaces.sql",
      "0027_space_limit.sql",
      "0028_default_space.sql",
      "0029_domains.sql",
      "0030_abuse.sql",
      "0031_model_calls.sql",
      "0032_domain_connect.sql", "0033_agent_chats.sql", "0034_domain_list_all.sql",
    ]);
    // `title` (0002), the two nullable columns of 0018 (T-0110) and `preview_slot` of 0019 (T-0112): every later column is nullable and has no default.
    expect(after).toEqual([
      ...before,
      { name: "title", notnull: 0, dflt_value: null },
      { name: "screenshot_key", notnull: 0, dflt_value: null },
      { name: "own_image", notnull: 0, dflt_value: null },
      { name: "preview_slot", notnull: 0, dflt_value: null },
    ]);
  });

  // T-0148, must hold 7: the Worker before 0023 never names `artifacts.visitor_edits`. Its statements (copied from the code at e90cc1c) run on the migrated database.
  it("leaves the Worker from before 0023 able to publish and to take a guest's change, on a column it does not know", async () => {
    const column = await env.DB.prepare("SELECT \"notnull\", dflt_value FROM pragma_table_info('artifacts') WHERE name = 'visitor_edits'").first();
    expect(column).toEqual({ notnull: 0, dflt_value: null });
    const id = "01890000-0000-7000-8000-000000000009";
    const link = "9".repeat(26);
    await oldPublish(id, "agent:test", link);
    const oldGuestWrite = `INSERT INTO state_changes (artifact_id, seq, key, value, created_at, created_by)
           SELECT l.artifact_id, COALESCE((SELECT MAX(seq) FROM state_changes WHERE artifact_id = l.artifact_id), 0) + 1, ?2, ?3, ?4, 'guest'
             FROM links l
            WHERE l.link_hash = ?1 AND l.revoked_at IS NULL AND (SELECT pv.visibility FROM artifacts pv WHERE pv.id = l.artifact_id) IS NULL
           RETURNING seq`;
    expect((await env.DB.prepare(oldGuestWrite).bind(await sha256Hex(link), "k", "1", AT).first<number>("seq"))).toBe(1);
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

// The code in production before take-downs (T-0036) must keep working against the
// migrated database, with take-downs in it: the viewer's query keeps a page down, and the
// nightly clean-up deletes an e2e page that has take-downs (R-0005 §6.2, "the rollback case").
// The statements are those of src/store.ts and src/cleanup.ts as of commit 3da3bc0 (the
// code in production when this was written) and must not follow later changes to those files.
describe("the code from before take-downs, on pages that were taken down", () => {
  const CURRENT_READ_LINKED = OLD.readLinked; // unchanged since increment 1, and at 3da3bc0
  const CLEANUP = {
    r2Keys: `SELECT DISTINCT r2_key FROM versions WHERE artifact_id IN (${EXPIRED})`,
    links: `DELETE FROM links WHERE artifact_id IN (${EXPIRED})`,
    versions: `DELETE FROM versions WHERE artifact_id IN (${EXPIRED})`,
    artifacts: "DELETE FROM artifacts WHERE created_by = 'e2e' AND created_at < ?",
  };
  const as = (label: string): PublishContext => ({
    principal: { label },
    store: artifactStore(env),
    now: new Date(AT),
    viewBase: new URL("https://view.invalid"),
  });

  async function publishedAndDown(label: string, takeDowns: number) {
    const published = await publishArtifact({ title: "t", html: `${META}<p>${label}</p>` }, as(label));
    if (!published.ok) throw new Error(published.error.message);
    const { artifactId, viewUrl } = published.value;
    for (let i = 0; i < takeDowns; i++) {
      // The API takes a page down once (T-0065); the rows after the first are as older data may hold them.
      if (i > 0) {
        await env.DB.prepare("INSERT INTO takedowns (artifact_id, created_at, created_by) VALUES (?, ?, ?)").bind(artifactId, AT, label).run();
        continue;
      }
      const down = await takeDownArtifact({ artifactId }, as(label));
      if (!down.ok) throw new Error(down.error.message);
    }
    return { artifactId, linkHash: await sha256Hex(linkIdOf(viewUrl)) };
  }
  const takedownRows = async (artifactId: string) =>
    env.DB.prepare("SELECT COUNT(*) AS n FROM takedowns WHERE artifact_id = ?").bind(artifactId).first<number>("n");

  it("keeps a taken-down page down, and deletes an e2e page with take-downs, with its rows", async () => {
    const mine = await publishedAndDown("agent:test", 2);
    const e2e = await publishedAndDown("e2e", 3);
    expect([await takedownRows(mine.artifactId), await takedownRows(e2e.artifactId)]).toEqual([2, 3]);

    // The viewer: a taken-down page is not served by the old query either.
    for (const { linkHash } of [mine, e2e]) {
      expect(await env.DB.prepare(CURRENT_READ_LINKED).bind(linkHash).first()).toBeNull();
    }

    const cutoff = "2026-06-01T00:00:00.000Z";
    const keys = await env.DB.prepare(CLEANUP.r2Keys).bind(cutoff).all<{ r2_key: string }>();
    expect(keys.results.filter((k) => k.r2_key.includes(e2e.artifactId))).toHaveLength(1);
    await env.ARTIFACTS.delete(keys.results.map((k) => k.r2_key));
    // The old clean-up never names takedowns: only the cascade removes them.
    await env.DB.batch([
      env.DB.prepare(CLEANUP.links).bind(cutoff),
      env.DB.prepare(CLEANUP.versions).bind(cutoff),
      env.DB.prepare(CLEANUP.artifacts).bind(cutoff),
    ]);

    expect([await takedownRows(e2e.artifactId), await takedownRows(mine.artifactId)]).toEqual([0, 2]);
    expect(await env.DB.prepare(OLD.find).bind(e2e.artifactId).first()).toBeNull();
    expect(await env.DB.prepare(OLD.find).bind(mine.artifactId).first()).toMatchObject({ link_revoked_at: AT });
    expect(await env.DB.prepare(CURRENT_READ_LINKED).bind(mine.linkHash).first()).toBeNull();
  });

  it("increment 1's clean-up (no DISTINCT, a restored file listed twice) deletes a taken-down e2e page", async () => {
    const published = await publishArtifact({ title: "t", html: `${META}<p>one</p>` }, as("e2e"));
    if (!published.ok) throw new Error(published.error.message);
    const { artifactId, viewUrl } = published.value;
    for (const change of [{ html: `${META}<p>two</p>` }, { fromVersion: 1 }]) {
      const done = await reviseArtifact({ artifactId, baseVersion: change.html ? 1 : 2, ...change }, as("e2e"));
      if (!done.ok) throw new Error(done.error.message);
    }
    for (let i = 0; i < 2; i++) await takeDownArtifact({ artifactId }, as("e2e"));
    expect(await env.DB.prepare(OLD.readLinked).bind(await sha256Hex(linkIdOf(viewUrl))).first()).toBeNull();

    const cutoff = "2026-06-01T00:00:00.000Z";
    // As increment 1 wrote it, at b3b9bc8: every version row, so a restored file is named twice.
    const keys = await env.DB.prepare(`SELECT r2_key FROM versions WHERE artifact_id IN (${EXPIRED})`)
      .bind(cutoff)
      .all<{ r2_key: string }>();
    expect(keys.results.filter((k) => k.r2_key.includes(artifactId))).toHaveLength(3);
    await env.ARTIFACTS.delete(keys.results.map((k) => k.r2_key));
    await env.DB.batch([
      env.DB.prepare(`DELETE FROM links WHERE artifact_id IN (${EXPIRED})`).bind(cutoff),
      env.DB.prepare(`DELETE FROM versions WHERE artifact_id IN (${EXPIRED})`).bind(cutoff),
      env.DB.prepare("DELETE FROM artifacts WHERE created_by = 'e2e' AND created_at < ?").bind(cutoff),
    ]);
    expect(await takedownRows(artifactId)).toBe(0);
    expect(await env.DB.prepare(OLD.find).bind(artifactId).first()).toBeNull();
    expect((await env.ARTIFACTS.list({ prefix: `artifacts/${artifactId}/` })).objects).toEqual([]);
  });

  it("depends on the database enforcing foreign keys: a take-down of no artifact cannot be stored", async () => {
    const insert = env.DB.prepare("INSERT INTO takedowns (artifact_id, created_at, created_by) VALUES (?, ?, ?)");
    await expect(insert.bind("01890000-0000-7000-8000-00000000ffff", AT, "x").run()).rejects.toThrow();
  });
});

// The code in production before preview images (T-0040), and increment 1's, must still
// clean up once pages have images. Their statements are those of src/cleanup.ts at commit
// 18736ab and at b3b9bc8, and must not follow later changes. Neither names `images`: the
// rows go by the cascade, and the files stay, which is accepted (R-0005 §7.3).
describe("the clean-ups from before images, on pages that have them", () => {
  it.each([
    ["production's", `SELECT DISTINCT r2_key FROM versions WHERE artifact_id IN (${EXPIRED})`],
    ["increment 1's", `SELECT r2_key FROM versions WHERE artifact_id IN (${EXPIRED})`],
  ])("%s deletes an e2e page with an image, and keeps everyone else's page and image", async (_name, select) => {
    const made = async (label: string) => {
      const ctx = { principal: { label }, store: artifactStore(env), now: new Date(AT), viewBase: new URL("https://view.invalid") };
      const published = await publishArtifact({ title: "t", html: `${META}<p>${label}</p>` }, ctx);
      if (!published.ok) throw new Error(published.error.message);
      const { artifactId } = published.value;
      const added = await addPreviewImage({ artifactId, imageBase64: "iVBORw0KGgo=" }, ctx);
      if (!added.ok) throw new Error(added.error.message);
      return artifactId;
    };
    const mine = await made("agent:test");
    const e2e = await made("e2e");
    const rows = async (table: string, artifactId: string) =>
      env.DB.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE artifact_id = ?`).bind(artifactId).first<number>("n");

    const cutoff = "2026-06-01T00:00:00.000Z";
    const keys = await env.DB.prepare(select).bind(cutoff).all<{ r2_key: string }>();
    expect(keys.results.filter((k) => k.r2_key.includes("/images/"))).toEqual([]);
    await env.ARTIFACTS.delete(keys.results.map((k) => k.r2_key));
    await env.DB.batch([
      env.DB.prepare(`DELETE FROM links WHERE artifact_id IN (${EXPIRED})`).bind(cutoff),
      env.DB.prepare(`DELETE FROM versions WHERE artifact_id IN (${EXPIRED})`).bind(cutoff),
      env.DB.prepare("DELETE FROM artifacts WHERE created_by = 'e2e' AND created_at < ?").bind(cutoff),
    ]);

    expect(await env.DB.prepare(OLD.find).bind(e2e).first()).toBeNull();
    expect([await rows("images", e2e), await rows("images", mine), await rows("versions", mine)]).toEqual([0, 1, 1]);
    expect((await env.ARTIFACTS.list({ prefix: `artifacts/${mine}/` })).objects).toHaveLength(2);
  });
});
