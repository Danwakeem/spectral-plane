-- Expand-only (T-0166, R-0024 I1, R-0020 §5.1): who besides a page's owner holds a role on it. Nothing writes this table yet except tests;
-- the invite that does comes in a later task. The code in production before this file never names this table and keeps working against it.
-- Nothing here is read by the viewer, the screenshot code or the smoke's own pages.
-- A grant names a page and a grantee: `grantee_kind` is 'account' for now (free text with no CHECK, so a later kind needs no migration), `grantee_id` an account id.
-- `role` is 'view' or 'edit'. No foreign keys: a grant of a page that is archived or gone is simply not read, and reads again if the page is put back.
-- `granted_by` is the granting person's account id; the account join moves it with the grantee.
CREATE TABLE page_grants (
  artifact_id TEXT NOT NULL,
  grantee_kind TEXT NOT NULL,
  grantee_id TEXT NOT NULL,
  role TEXT NOT NULL,
  granted_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (artifact_id, grantee_kind, grantee_id)
);
CREATE INDEX page_grants_grantee ON page_grants (grantee_kind, grantee_id);
