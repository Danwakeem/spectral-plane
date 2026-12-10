import type { ArtifactRecord, ArtifactStore, StoredVersion, Takedown, VersionSummary } from "@spectral/core";
import type { Env } from "./env";

// These tables are never read through withSession: a lagging copy could show what
// was since revoked, or refuse an agent its own update (R-0005 §3.3).
export function artifactStore(env: Env): ArtifactStore {
  const put = (key: string, html: Uint8Array) =>
    env.ARTIFACTS.put(key, html, { httpMetadata: { contentType: "text/html; charset=utf-8" } });
  const versionOf: ArtifactStore["versionOf"] = (artifactId, version) =>
    env.DB.prepare(
      `SELECT v.r2_key AS key, v.sha256, v.bytes, v.created_by AS createdBy, COALESCE(v.title, a.title) AS title
         FROM versions v JOIN artifacts a ON a.id = v.artifact_id
        WHERE v.artifact_id = ? AND v.version = ?`,
    )
      .bind(artifactId, version)
      .first<StoredVersion>();

  return {
    // R2 first, then one D1 transaction: the worst case is an orphan blob, never a dangling row.
    async create(a) {
      const key = `artifacts/${a.artifactId}/v${a.version}.html`;
      await put(key, a.html);
      await env.DB.batch([
        env.DB.prepare(
          "INSERT INTO artifacts (id, title, current_version, created_at, created_by) VALUES (?, ?, ?, ?, ?)",
        ).bind(a.artifactId, a.title, a.version, a.createdAt, a.createdBy),
        env.DB.prepare(
          "INSERT INTO versions (artifact_id, version, r2_key, sha256, bytes, created_at, created_by, title) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        ).bind(a.artifactId, a.version, key, a.sha256, a.html.byteLength, a.createdAt, a.createdBy, a.title),
        env.DB.prepare("INSERT INTO links (link_hash, artifact_id, created_at) VALUES (?, ?, ?)").bind(
          a.linkHash,
          a.artifactId,
          a.createdAt,
        ),
      ]);
    },

    async find(artifactId, versionLimit) {
      // One transaction, so the current version and the history agree.
      const [artifact, versions, takedowns] = await env.DB.batch<Record<string, string | number | null>>([
        env.DB.prepare(
          `SELECT a.id, a.title, a.current_version, a.created_at, a.created_by,
                  l.created_at AS link_created_at, l.revoked_at AS link_revoked_at
             FROM artifacts a LEFT JOIN links l ON l.artifact_id = a.id
            WHERE a.id = ?`,
        ).bind(artifactId),
        env.DB.prepare(
          `SELECT v.version, COALESCE(v.title, a.title) AS title, v.created_at AS createdAt,
                  v.created_by AS createdBy, v.bytes, v.sha256
             FROM versions v JOIN artifacts a ON a.id = v.artifact_id
            WHERE v.artifact_id = ?
            ORDER BY v.version DESC LIMIT ?`,
        ).bind(artifactId, versionLimit),
        env.DB.prepare(
          `SELECT id, created_at AS createdAt, created_by AS createdBy
             FROM takedowns WHERE artifact_id = ? ORDER BY id DESC LIMIT 1`,
        ).bind(artifactId),
      ]);
      const row = artifact!.results[0];
      if (!row) return null;
      const record: ArtifactRecord = {
        artifactId: row.id as string,
        title: row.title as string,
        version: row.current_version as number,
        createdAt: row.created_at as string,
        createdBy: row.created_by as string,
        link: row.link_created_at
          ? { createdAt: row.link_created_at as string, revokedAt: row.link_revoked_at as string | null }
          : null,
        takedown: (takedowns!.results[0] as unknown as Takedown | undefined) ?? null,
        versions: versions!.results as unknown as VersionSummary[],
      };
      return record;
    },

    async findByLink(linkHash) {
      return env.DB.prepare("SELECT artifact_id FROM links WHERE link_hash = ?")
        .bind(linkHash)
        .first<string>("artifact_id");
    },

    async stateOf(artifactId) {
      const row = await env.DB.prepare(
        `SELECT a.created_by AS createdBy, a.current_version AS currentVersion,
                EXISTS (SELECT 1 FROM links l WHERE l.artifact_id = a.id AND l.revoked_at IS NULL) AS live
           FROM artifacts a WHERE a.id = ?`,
      )
        .bind(artifactId)
        .first<{ createdBy: string; currentVersion: number; live: number }>();
      return row && { ...row, live: row.live === 1 };
    },

    versionOf,

    async readVersion(artifactId, version) {
      const row = await versionOf(artifactId, version);
      // A file erased by hand leaves its row behind; that version is gone (R-0005 §3.2).
      const object = row && (await env.ARTIFACTS.get(row.key));
      return object ? { title: row.title, html: new Uint8Array(await object.arrayBuffer()) } : null;
    },

    async putFile(artifactId, version, html) {
      // Random: two updates from the same base must never write the same file (R-0005 §3.3).
      const key = `artifacts/${artifactId}/v${version}-${crypto.randomUUID()}.html`;
      await put(key, html);
      return key;
    },

    async hasFile(key) {
      return (await env.ARTIFACTS.head(key)) !== null;
    },

    async addVersion(v) {
      // Every statement repeats the condition: one that matches nothing does not fail the batch.
      const results = await env.DB.batch([
        // A version written before titles were kept takes the title that is about to change.
        env.DB.prepare(
          `UPDATE versions SET title = (SELECT title FROM artifacts WHERE id = ?1)
            WHERE artifact_id = ?1 AND version = ?2 AND title IS NULL
              AND EXISTS (SELECT 1 FROM artifacts WHERE id = ?1 AND current_version = ?2)`,
        ).bind(v.artifactId, v.baseVersion),
        env.DB.prepare(
          `INSERT INTO versions (artifact_id, version, r2_key, sha256, bytes, created_at, created_by, title)
           SELECT id, ?2 + 1, ?3, ?4, ?5, ?6, ?7, COALESCE(?8, title)
             FROM artifacts WHERE id = ?1 AND current_version = ?2`,
        ).bind(v.artifactId, v.baseVersion, v.key, v.sha256, v.bytes, v.createdAt, v.createdBy, v.title),
        env.DB.prepare(
          `UPDATE artifacts SET current_version = ?2 + 1, title = COALESCE(?3, title)
            WHERE id = ?1 AND current_version = ?2`,
        ).bind(v.artifactId, v.baseVersion, v.title),
      ]);
      return results[2]!.meta.changes === 1;
    },

    async addImage(image) {
      const key = `artifacts/${image.artifactId}/images/${crypto.randomUUID()}`;
      await env.ARTIFACTS.put(key, image.bytes, { httpMetadata: { contentType: image.contentType } });
      await env.DB.prepare(
        "INSERT INTO images (id_hash, artifact_id, r2_key, content_type, sha256, bytes, created_at, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      )
        .bind(
          image.idHash,
          image.artifactId,
          key,
          image.contentType,
          image.sha256,
          image.bytes.byteLength,
          image.createdAt,
          image.createdBy,
        )
        .run();
    },

    async readImage(idHash) {
      const row = await env.DB.prepare(
        `SELECT i.r2_key, i.content_type
           FROM images i
          WHERE i.id_hash = ?
            AND EXISTS (SELECT 1 FROM links l WHERE l.artifact_id = i.artifact_id AND l.revoked_at IS NULL)`,
      )
        .bind(idHash)
        .first<{ r2_key: string; content_type: string }>();
      // A file erased by hand leaves its row behind; that image is gone.
      const object = row && (await env.ARTIFACTS.get(row.r2_key));
      return object ? { contentType: row.content_type, bytes: new Uint8Array(await object.arrayBuffer()) } : null;
    },

    async readLinked(linkHash) {
      const row = await env.DB.prepare(
        `SELECT v.r2_key
           FROM links l
           JOIN artifacts a ON a.id = l.artifact_id
           JOIN versions v ON v.artifact_id = a.id AND v.version = COALESCE(l.pinned_version, a.current_version)
          WHERE l.link_hash = ? AND l.revoked_at IS NULL`,
      )
        .bind(linkHash)
        .first<{ r2_key: string }>();
      if (!row) return null;
      const object = await env.ARTIFACTS.get(row.r2_key);
      // Rows are written only after their blob, so this is damage, not "no such link".
      if (!object) throw new Error("a linked version has no stored bytes");
      return new Uint8Array(await object.arrayBuffer());
    },

    async takeDown({ artifactId, at, by }) {
      const [inserted] = await env.DB.batch<{ id: number }>([
        env.DB.prepare("INSERT INTO takedowns (artifact_id, created_at, created_by) VALUES (?1, ?2, ?3) RETURNING id").bind(
          artifactId,
          at,
          by,
        ),
        env.DB.prepare("UPDATE links SET revoked_at = ?2 WHERE artifact_id = ?1").bind(artifactId, at),
      ]);
      // The row this very statement created. Never a later SELECT MAX(id): another
      // take-down may have come in between (R-0005 §6.2).
      const id = inserted!.results[0]?.id;
      if (typeof id !== "number" || !Number.isSafeInteger(id) || id < 1) throw new Error("a take-down was not numbered");
      return id;
    },

    async putBack({ artifactId, takedownId, at, by }) {
      // Both statements repeat the condition: one that matches nothing does not fail the batch.
      const results = await env.DB.batch([
        env.DB.prepare(
          `UPDATE takedowns SET undone_at = ?3, undone_by = ?4
            WHERE id = ?2 AND artifact_id = ?1 AND undone_at IS NULL
              AND id = (SELECT MAX(id) FROM takedowns WHERE artifact_id = ?1)`,
        ).bind(artifactId, takedownId, at, by),
        env.DB.prepare(
          `UPDATE links SET revoked_at = NULL
            WHERE artifact_id = ?1 AND ?2 = (SELECT MAX(id) FROM takedowns WHERE artifact_id = ?1)`,
        ).bind(artifactId, takedownId),
      ]);
      // A repeat with the latest number changes no take-down but still matches the links.
      return results[1]!.meta.changes > 0;
    },
  };
}
