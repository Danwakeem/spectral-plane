-- Expand-only (T-0091, R-0012 §4, A5, A6): the code in production before this file never names these columns and
-- keeps working against them.
-- An empty account that was absorbed into another (A6) says into which. The row stays; nothing is deleted, and it
-- has no identity left, so nobody signs in to it again.
ALTER TABLE accounts ADD COLUMN absorbed_into TEXT;
-- 1 once the owner dismissed the notice that a way was added to the account because its address matched.
ALTER TABLE identities ADD COLUMN notice_dismissed INTEGER NOT NULL DEFAULT 0;
