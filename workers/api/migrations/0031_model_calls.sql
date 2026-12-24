-- Expand-only (T-0257): one row for each call to a model, written before the call at its worst case in neurons and settled after with
-- what the answer reported. `page` is 1 for the first call of one request for a page's data and 0 for its repair call, so the pages of
-- an account's day are SUM(page). The code in production before this file never names this table. No words of a person, no answer and
-- no request are kept: numbers only. No foreign key, so a count is one row written.
CREATE TABLE model_calls (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  day TEXT NOT NULL,
  account TEXT NOT NULL,
  page INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  neurons REAL NOT NULL,
  -- 'started', 'settled' (the reported figure), 'over' (the figure was above the worst case), 'unreported' (answered with no figure)
  -- or 'failed'. All but 'settled' keep the worst case.
  outcome TEXT NOT NULL
);
CREATE INDEX model_calls_day ON model_calls (day, account);
