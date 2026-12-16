-- Expand-only (T-0124, R-0020 §5.1 B1): a page is public or restricted, and a person chooses what their new pages start as.
-- `artifacts.visibility`: NULL is public (every page that exists, and every row written by code that does not know the column); 'restricted' is served only in the app and the chat view.
-- `accounts.new_pages`: NULL is restricted (R-0020 V5 b); 'public' makes the person's new pages public, as they were before.
-- The code in production before this file never names these columns and keeps working against them: its pages are public, as they were.
ALTER TABLE artifacts ADD COLUMN visibility TEXT;
ALTER TABLE accounts ADD COLUMN new_pages TEXT;
