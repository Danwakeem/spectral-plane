import type { ArtifactRecord, ArtifactStore } from "@spectral/core";
import type { Env } from "./env";

export function artifactStore(env: Env): ArtifactStore {
  return {
    // R2 first, then one D1 transaction: the worst case is an orphan blob, never a dangling row.
    async create(a) {
      const key = `artifacts/${a.artifactId}/v${a.version}.html`;
      await env.ARTIFACTS.put(key, a.html, { httpMetadata: { contentType: "text/html; charset=utf-8" } });
      await env.DB.batch([
        env.DB.prepare(
          "INSERT INTO artifacts (id, title, current_version, created_at, created_by) VALUES (?, ?, ?, ?, ?)",
        ).bind(a.artifactId, a.title, a.version, a.createdAt, a.createdBy),
        env.DB.prepare(
          "INSERT INTO versions (artifact_id, version, r2_key, sha256, bytes, created_at, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)",
        ).bind(a.artifactId, a.version, key, a.sha256, a.html.byteLength, a.createdAt, a.createdBy),
        env.DB.prepare("INSERT INTO links (link_hash, artifact_id, created_at) VALUES (?, ?, ?)").bind(
          a.linkHash,
          a.artifactId,
          a.createdAt,
        ),
      ]);
    },

    async find(artifactId) {
      const row = await env.DB.prepare(
        `SELECT a.id, a.title, a.current_version, a.created_at, a.created_by,
                l.created_at AS link_created_at, l.revoked_at AS link_revoked_at
           FROM artifacts a LEFT JOIN links l ON l.artifact_id = a.id
          WHERE a.id = ?`,
      )
        .bind(artifactId)
        .first<Record<string, string | number | null>>();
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
      };
      return record;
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
  };
}
