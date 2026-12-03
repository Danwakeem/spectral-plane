-- Expand-only: a Worker rollback does not revert D1 (R-0003 §3.5).
CREATE TABLE artifacts (id TEXT PRIMARY KEY, title TEXT NOT NULL, current_version INTEGER NOT NULL,
                        created_at TEXT NOT NULL, created_by TEXT NOT NULL);
CREATE TABLE versions  (artifact_id TEXT NOT NULL REFERENCES artifacts(id), version INTEGER NOT NULL,
                        r2_key TEXT NOT NULL, sha256 TEXT NOT NULL, bytes INTEGER NOT NULL,
                        created_at TEXT NOT NULL, created_by TEXT NOT NULL, PRIMARY KEY (artifact_id, version));
CREATE TABLE links     (link_hash TEXT PRIMARY KEY, artifact_id TEXT NOT NULL REFERENCES artifacts(id),
                        pinned_version INTEGER,            -- NULL = follow current_version (increment 2)
                        created_at TEXT NOT NULL, revoked_at TEXT);
CREATE INDEX links_artifact ON links (artifact_id);
CREATE INDEX artifacts_creator_age ON artifacts (created_by, created_at);
