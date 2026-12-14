-- Expand-only: the code in production before this file never names this table or these columns, and keeps working
-- against them (R-0012 §3 and A2, T-0080). An account may have several ways to sign in; each is an identity: a
-- provider and that provider's own unchanging identifier. `accounts.github_id` and `github_login` stay, and the new
-- code still writes them for GitHub sign-ins, so that a rollback finds every GitHub account.
CREATE TABLE identities (
  provider TEXT NOT NULL,       -- 'github' (more to come)
  subject TEXT NOT NULL,        -- the provider's own unchanging identifier, as text
  account_id TEXT NOT NULL REFERENCES accounts(id),
  display_name TEXT NOT NULL,   -- what the person was called at their last sign-in; never used to find an account
  created_at TEXT NOT NULL,
  -- HMAC-SHA-256 (Worker secret EMAIL_MATCH_KEY) of the provider's verified address, in hex. Never the address.
  -- NULL when the provider gave none or there is no key. Overwritten at every sign-in of this identity.
  email_hash TEXT,
  -- 1 when the provider runs that mailbox and says so now (only Google, for Gmail). Never 1 for GitHub.
  email_hosted INTEGER NOT NULL DEFAULT 0,
  -- How the identity came to the account: 'first' (it made the account), 'email', 'link'.
  added_how TEXT NOT NULL DEFAULT 'first',
  PRIMARY KEY (provider, subject)
);
CREATE INDEX identities_account ON identities (account_id, created_at);
CREATE INDEX identities_email_hash ON identities (email_hash);
-- 1 when the owner has switched off adding new sign-ins by matching address. NULL: on.
ALTER TABLE accounts ADD COLUMN email_join_off INTEGER;
-- Every account that has a GitHub number gets its identity. An account the old code makes between this migration and
-- the deploy is covered by the new code at that person's sign-in (workers/api/src/store.ts, `signIn`).
INSERT INTO identities (provider, subject, account_id, display_name, created_at)
  SELECT 'github', CAST(github_id AS TEXT), id, COALESCE(github_login, CAST(github_id AS TEXT)), created_at
    FROM accounts WHERE github_id IS NOT NULL;
