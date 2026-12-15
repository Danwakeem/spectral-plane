-- Expand-only (T-0094, R-0012 Amendment 2): the code in production before this file never names these tables or columns
-- and keeps working against them. The new code tolerates rows the old code made (a session with no `via_provider`).
-- Which way a session came in by: the provider of the identity whose sign-in made it. NULL for a session the code
-- before this made; such a session is treated as of unknown origin (it may neither see nor dismiss the notice of a way
-- added by address, and may not remove an older way inside the window). The record of a join, not the ways the account has now,
-- decides the hold.
ALTER TABLE sessions ADD COLUMN via_provider TEXT;
-- The subject of that identity, so that "the way it came in by" is one identity and not only a provider: a way removed and
-- added again is a different row with a new `created_at`, and a session made before is not its session.
ALTER TABLE sessions ADD COLUMN via_subject TEXT;
-- The durable record of a join by address (T-0094, after review round 2): when a new identity was added to this account because
-- its address matched, which provider, and whether the owner dismissed the notice. Written in the same batch that adds the
-- identity and never cleared, so removing the joined way does not erase it. NULL for an account that never had one; the code
-- before this never names these columns.
ALTER TABLE accounts ADD COLUMN email_joined_at TEXT;
ALTER TABLE accounts ADD COLUMN email_joined_provider TEXT;
ALTER TABLE accounts ADD COLUMN email_joined_dismissed INTEGER;
-- An account that already has a way added by address (made before this record existed) gets the record from it.
UPDATE accounts SET
  email_joined_at = (SELECT MAX(i.created_at) FROM identities i WHERE i.account_id = accounts.id AND i.added_how = 'email'),
  email_joined_provider = (SELECT i.provider FROM identities i WHERE i.account_id = accounts.id AND i.added_how = 'email' ORDER BY i.created_at DESC LIMIT 1),
  email_joined_dismissed = (SELECT i.notice_dismissed FROM identities i WHERE i.account_id = accounts.id AND i.added_how = 'email' ORDER BY i.created_at DESC LIMIT 1)
 WHERE EXISTS (SELECT 1 FROM identities i WHERE i.account_id = accounts.id AND i.added_how = 'email');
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
