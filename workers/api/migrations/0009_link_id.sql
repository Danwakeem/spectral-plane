-- Expand-only: the code in production before this file never names this column, and inserts links without it.
-- The link's own id, kept for a page published from now on so that its owner's list can offer Open (R-0010 S9: A,
-- T-0064). NULL for every page that exists today. Never returned by /v1 or /mcp. A reader of the database can open
-- these pages, which the founder accepted.
ALTER TABLE links ADD COLUMN link_id TEXT;
