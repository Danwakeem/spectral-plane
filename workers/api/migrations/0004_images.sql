-- Expand-only: a Worker rollback does not revert D1 (R-0003 §3.5). The code in production
-- before this table never names it. ON DELETE CASCADE: D1 enforces foreign keys, and the
-- nightly clean-up of that code deletes `artifacts` rows (R-0005 §7.3).
CREATE TABLE images (
  id_hash TEXT PRIMARY KEY,
  artifact_id TEXT NOT NULL REFERENCES artifacts(id) ON DELETE CASCADE,
  r2_key TEXT NOT NULL,
  content_type TEXT NOT NULL,
  sha256 TEXT NOT NULL,
  bytes INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  created_by TEXT NOT NULL
);
CREATE INDEX images_artifact ON images (artifact_id);
