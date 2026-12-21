-- Expand-only (T-0229, FDN-097): the space a publish goes to when the call names none, kept for one credential: a person's publish key (kind 'key', id the key's id)
-- or an allowed agent (kind 'agent', id the OAuth grant's id). No row means no default: the person's own pages. A row is read only for the credential that is
-- calling (so a revoked key or agent never reads its row) and only for the account it was made under; the role in the space is checked again in the statement that
-- publishes. Revoking a key or an agent deletes its row. No foreign keys, as with the spaces tables. The code in production before this file never names the table.
CREATE TABLE agent_default_space (
  account_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  credential_id TEXT NOT NULL,
  space_id TEXT NOT NULL,
  set_at TEXT NOT NULL,
  PRIMARY KEY (account_id, kind, credential_id)
);
