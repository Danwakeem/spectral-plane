-- Expand-only: a Worker rollback does not revert D1 (R-0003 §3.5). The code in production
-- before this table never names it. ON DELETE CASCADE: D1 enforces foreign keys, and the
-- nightly clean-up of that code deletes `artifacts` rows (R-0005 §6.2).
CREATE TABLE takedowns (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  artifact_id TEXT NOT NULL REFERENCES artifacts(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  created_by TEXT NOT NULL,
  undone_at TEXT,
  undone_by TEXT
);
CREATE INDEX takedowns_artifact ON takedowns (artifact_id, id);
