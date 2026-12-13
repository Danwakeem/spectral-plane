-- Expand-only: a Worker rollback does not revert D1 (R-0003 §3.5). The code in production before this
-- file never names these tables or `artifacts.owner`: a page it makes has no owner, which is a house page.
-- Accounts own pages; a person's key is stored only as the SHA-256 of the key (R-0010 §6.1, T-0061).
CREATE TABLE accounts (
  id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL
);
CREATE TABLE account_keys (
  id TEXT PRIMARY KEY,
  fingerprint TEXT NOT NULL UNIQUE,
  account_id TEXT NOT NULL REFERENCES accounts(id),
  name TEXT NOT NULL,
  created_at TEXT NOT NULL,
  revoked_at TEXT
);
CREATE INDEX account_keys_account ON account_keys (account_id);
-- NULL for every page that exists today, and for every page a house key makes.
ALTER TABLE artifacts ADD COLUMN owner TEXT;
CREATE INDEX artifacts_owner_age ON artifacts (owner, created_at);
