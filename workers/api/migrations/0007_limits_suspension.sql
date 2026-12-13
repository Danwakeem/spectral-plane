-- Expand-only: the code in production before this file never names these columns, and a column left NULL
-- means "not suspended" and "the default limit" (R-0010 S2, T-0062).
ALTER TABLE accounts ADD COLUMN suspended_at TEXT;
-- An account's own limits, for storage in bytes, pages, and publishes and updates a day. NULL: the defaults
-- in packages/core. Nothing sets them yet but tests and a hand-run change.
ALTER TABLE accounts ADD COLUMN limit_bytes INTEGER;
ALTER TABLE accounts ADD COLUMN limit_pages INTEGER;
ALTER TABLE accounts ADD COLUMN limit_per_day INTEGER;
