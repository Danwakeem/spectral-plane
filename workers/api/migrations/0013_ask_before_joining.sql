-- Expand-only (T-0094, R-0012 Amendment 2): the code in production before this file never names these tables or columns
-- and keeps working against them. The new code tolerates rows the old code made (a session with no `via_provider`).
-- Which way a session came in by: the provider of the identity whose sign-in made it. NULL for a session the code
-- before this made; such a session is treated as of unknown origin (it may neither see nor dismiss the notice of a way
-- added by address, and may not remove an older way inside the window).
ALTER TABLE sessions ADD COLUMN via_provider TEXT;
-- 1 once a way that was added because its address matched was removed: matching stays off for good and the switch cannot
-- turn it on again (N2 of T-0091's review). `email_join_off` is set at the same time, so the code before this still
-- finds matching off.
ALTER TABLE accounts ADD COLUMN email_join_locked INTEGER;
-- A new identity waiting for the answer to "is this you?" (R-0012 Amendment 2). Nothing here grants access: it is not a
-- session and is read by one route only. Only the SHA-256 of the secret the browser holds is kept, never the secret;
-- `email_hash` is the keyed hash already kept in `identities`, never an address. Single use (deleted when answered or
-- found expired) and short-lived (`expires_at`, a stored time compared when it is used).
CREATE TABLE pending_joins (
  fingerprint TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  subject TEXT NOT NULL,
  display_name TEXT NOT NULL,
  email_hash TEXT NOT NULL,
  email_hosted INTEGER NOT NULL,
  account_id TEXT NOT NULL,   -- the one account the question is about
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE INDEX pending_joins_identity ON pending_joins (provider, subject);
-- An identity whose person answered "No, keep them separate": it is never asked again, even if its way is later removed
-- and it signs in as a new identity once more.
CREATE TABLE join_declined (
  provider TEXT NOT NULL,
  subject TEXT NOT NULL,
  declined_at TEXT NOT NULL,
  PRIMARY KEY (provider, subject)
);
