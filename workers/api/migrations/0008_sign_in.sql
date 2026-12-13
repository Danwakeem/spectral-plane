-- Expand-only: the code in production before this file never names these columns or this table. Both columns stay
-- NULL for every account that exists today; an account made by the founder's key has no GitHub number, and sign-in
-- finds or makes accounts by GitHub number alone (R-0010 §6.2, T-0063).
ALTER TABLE accounts ADD COLUMN github_id INTEGER;
ALTER TABLE accounts ADD COLUMN github_login TEXT;
-- An account is keyed by GitHub's number, never by user name: names change hands. NULLs do not collide.
CREATE UNIQUE INDEX accounts_github_id ON accounts (github_id);
-- A session is 32 random bytes in the browser's cookie; only their SHA-256 is stored.
CREATE TABLE sessions (
  fingerprint TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id),
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE INDEX sessions_account ON sessions (account_id);
