-- Expand-only (T-0209, R-0026 §2, S1): shared spaces and who belongs to them. Nothing writes these tables yet except tests; the capabilities that create a
-- space and invite into it come in later builds. The code in production before this file never names them and keeps working against them.
-- A shared space owns pages: `artifacts.owner` holds the space's id (as it holds an account's id for a personal page). A personal space is implicit: its id is the
-- account id, it has no row here. `created_by` is the creator's account id (the space is not served while that account is suspended); the account join moves it.
-- `public_pages` is 1 (public pages allowed, the start value) or 0. A NULL limit means the default of ACCOUNT_LIMITS, as on `accounts`.
-- `space_members.role` is 'viewer', 'contributor' or 'admin' (free text with no CHECK: a role this code does not know gives no access). No foreign keys.
-- Removing a member is deleting the row: no role is kept anywhere else.
CREATE TABLE spaces (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  public_pages INTEGER NOT NULL DEFAULT 1,
  limit_bytes INTEGER,
  limit_pages INTEGER,
  limit_per_day INTEGER
);
CREATE TABLE space_members (
  space_id TEXT NOT NULL,
  account_id TEXT NOT NULL,
  role TEXT NOT NULL,
  added_at TEXT NOT NULL,
  PRIMARY KEY (space_id, account_id)
);
CREATE INDEX space_members_account ON space_members (account_id);
