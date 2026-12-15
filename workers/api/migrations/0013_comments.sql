-- Expand-only: a Worker rollback does not revert D1 (R-0003 §3.5). The code in production before these tables never
-- names them. ON DELETE CASCADE: D1 enforces foreign keys, and the nightly clean-up of the `e2e` pages and erasing a
-- page by hand delete `artifacts` rows (R-0016 §3, §9).
CREATE TABLE comment_threads (
  id TEXT PRIMARY KEY,
  artifact_id TEXT NOT NULL REFERENCES artifacts(id) ON DELETE CASCADE,
  -- #1, #2 … on this page, for people and the chat line.
  number INTEGER NOT NULL,
  -- The page version the thread was started on.
  version INTEGER NOT NULL,
  -- JSON, validated by the core (R-0016 §4.2); NULL is the whole page. Never interpreted here.
  anchor TEXT,
  created_at TEXT NOT NULL,
  UNIQUE (artifact_id, number)
);
CREATE TABLE comments (
  id TEXT PRIMARY KEY,
  thread_id TEXT NOT NULL REFERENCES comment_threads(id) ON DELETE CASCADE,
  artifact_id TEXT NOT NULL REFERENCES artifacts(id) ON DELETE CASCADE,
  -- Plain text, never interpreted.
  body TEXT NOT NULL,
  -- The credential's label (user:<account>, agent:<name>, e2e, founder), never a key.
  label TEXT NOT NULL,
  -- 'session', 'oauth', 'account-key', 'key-secret' or 'legacy-list': how the caller was found.
  via TEXT NOT NULL,
  -- The key's name, or the allowed agent's name (the client's own claim, at most 100 characters); NULL for a session.
  via_name TEXT,
  -- The page version when it was written.
  version INTEGER NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX comments_by_thread ON comments (thread_id);
CREATE INDEX comments_by_artifact ON comments (artifact_id);
-- One row per write: a new comment, a resolve, a reopen. The highest seq is the page's comment change number.
CREATE TABLE comment_changes (
  artifact_id TEXT NOT NULL REFERENCES artifacts(id) ON DELETE CASCADE,
  seq INTEGER NOT NULL,
  thread_id TEXT NOT NULL REFERENCES comment_threads(id) ON DELETE CASCADE,
  -- 'comment', 'resolve' or 'reopen'.
  kind TEXT NOT NULL,
  comment_id TEXT,
  label TEXT NOT NULL,
  via TEXT NOT NULL,
  via_name TEXT,
  -- What the write added (the note and the anchor, in UTF-8 bytes): counted toward the account's storage.
  bytes INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (artifact_id, seq)
);
CREATE INDEX comment_changes_by_thread ON comment_changes (thread_id, seq);
