-- Expand-only: the code in production before this table never names it (T-0088). One row for every fetch of a
-- picture by its address an account asked for, whether or not a picture was stored: the day's count is the rows
-- since the day began (R-0014 section 4, correction 6 of T-0082). No address, no page, no picture: nothing about
-- what was fetched is kept.
CREATE TABLE image_fetches (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  owner TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX image_fetches_owner_day ON image_fetches (owner, created_at);
