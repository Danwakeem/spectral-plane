-- Expand-only: a Worker rollback does not revert D1 (R-0003 §3.5). The code in production
-- before these tables never names them. ON DELETE CASCADE: D1 enforces foreign keys, and the
-- nightly clean-up of that code deletes `artifacts` rows, as does erasing a page by hand
-- (R-0007 §4.3).
CREATE TABLE state_slots (
  artifact_id TEXT NOT NULL REFERENCES artifacts(id) ON DELETE CASCADE,
  key TEXT NOT NULL,
  -- JSON text, as stored; never interpreted.
  value TEXT NOT NULL,
  -- The page's change number of this slot's last change.
  seq INTEGER NOT NULL,
  updated_at TEXT NOT NULL,
  updated_by TEXT NOT NULL,
  PRIMARY KEY (artifact_id, key)
);
-- The last 1,000 changes of a page. A removal has a NULL value. The newest row is never
-- deleted, so the highest seq is the page's change counter.
CREATE TABLE state_changes (
  artifact_id TEXT NOT NULL REFERENCES artifacts(id) ON DELETE CASCADE,
  seq INTEGER NOT NULL,
  key TEXT NOT NULL,
  value TEXT,
  created_at TEXT NOT NULL,
  created_by TEXT NOT NULL,
  PRIMARY KEY (artifact_id, seq)
);
