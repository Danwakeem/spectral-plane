-- Expand-only (T-0110, R-0018 §7.5, task B2): the code in production before this file never names these columns or
-- tables and keeps working against them.
-- The R2 key of the screenshot of this version, `screenshots/<artifact id>/<version>.jpg`; NULL: none yet. Only the
-- newest version has one: storing a version's file deletes the file of every other version of the page.
ALTER TABLE versions ADD COLUMN screenshot_key TEXT;
-- The page's own picture for its link preview: the id hash of the picture its `og:image` names, if that is one of this
-- page's own `/i/` pictures. NULL: not looked at yet; '': looked at, there is none. Never an address, never the picture.
ALTER TABLE versions ADD COLUMN own_image TEXT;
-- One row for every call to Browser Run we asked for, written BEFORE the call (so that calls made at once cannot pass
-- the cap): `ms` starts as the 15,000 ms we assume and becomes the browser time Cloudflare reports. `day` is the UTC date.
CREATE TABLE screenshot_calls (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  day TEXT NOT NULL,
  owner TEXT NOT NULL,
  artifact_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  ms INTEGER NOT NULL,
  -- 'started', 'stored', 'discarded' (the page had moved on), 'refused' (a limit answer), 'failed'.
  outcome TEXT NOT NULL
);
CREATE INDEX screenshot_calls_day ON screenshot_calls (day, owner);
CREATE INDEX screenshot_calls_page ON screenshot_calls (artifact_id, version);
-- A UTC day on which Browser Run answered with a limit (429): no call is made again that day.
CREATE TABLE screenshot_stops (
  day TEXT PRIMARY KEY,
  created_at TEXT NOT NULL
);
