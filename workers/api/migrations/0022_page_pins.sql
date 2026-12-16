-- Expand-only (T-0130, FDN-065): pinned pages of the app's Pages screen. The code in production before this file never names this table and keeps working against it.
-- Nothing here is read by the viewer, the key routes, the MCP tools, the screenshot code or the smoke's own pages.
-- A pin belongs to an account (the same owner id the list of one's own pages uses), not to the page: each person has their own. No foreign keys: a pin of a page that is
-- archived or gone is simply not shown, and shows again if the page is put back.
CREATE TABLE page_pins (
  owner TEXT NOT NULL,
  artifact_id TEXT NOT NULL,
  pinned_at TEXT NOT NULL,
  PRIMARY KEY (owner, artifact_id)
);
