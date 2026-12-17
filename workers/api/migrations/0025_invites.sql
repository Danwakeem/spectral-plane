-- Expand-only (T-0168, R-0024 I2, R-0020 §5.1 and §10): the invite link. One row per link made; only `kind = 'page'` is written in this task
-- (an organization's invite, `kind = 'org'`, is a later task, so `kind` is free text with no CHECK).
-- `fingerprint` is the SHA-256 of the secret in the link: the secret itself is never stored. `target_id` is the artifact id for a page.
-- `role` is 'view' or 'edit' for a page, never more. `created_by` is the inviter's account id; the account join moves it with the account.
-- A link is live while `used_at`, `revoked_at` are NULL and `expires_at` is in the future. No foreign keys: an invite of a page that is
-- archived or gone is simply not usable, and usable again if the page is put back before it expires.
-- The code in production before this file never names this table and keeps working against it.
CREATE TABLE invites (
  id TEXT PRIMARY KEY,
  fingerprint TEXT NOT NULL UNIQUE,
  kind TEXT NOT NULL,
  target_id TEXT NOT NULL,
  role TEXT NOT NULL,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  used_by TEXT,
  used_at TEXT,
  revoked_at TEXT
);
CREATE INDEX invites_target ON invites (kind, target_id);
