-- Expand-only (T-0118, FDN-065): folders of the app's Pages screen. The code in production before this file never names these tables and keeps working against them.
-- Nothing here is read by the viewer, the key routes, the MCP tools, the screenshot code or the smoke's own pages.
-- A folder belongs to an account (the same owner id the list of one's own pages uses). `parent_id` is the folder it sits in, NULL at the top level.
-- No foreign keys: the code keeps the rows together (in one batch), as it does for the tables of the pages.
CREATE TABLE folders (
  id TEXT PRIMARY KEY,
  owner TEXT NOT NULL,
  name TEXT NOT NULL,
  parent_id TEXT,
  created_at TEXT NOT NULL
);
-- Two folders in one place may not share a name, whatever the case (the database says so too, not only the code).
CREATE UNIQUE INDEX folders_name ON folders (owner, COALESCE(parent_id, ''), name COLLATE NOCASE);
-- Which folder a page is in: one row at most for each page, none at the top level.
CREATE TABLE page_folders (
  artifact_id TEXT PRIMARY KEY,
  folder_id TEXT NOT NULL,
  owner TEXT NOT NULL
);
CREATE INDEX page_folders_folder ON page_folders (owner, folder_id);
