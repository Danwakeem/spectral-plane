-- Expand-only: a Worker rollback does not revert D1 (R-0003 §3.5).
-- NULL for rows written before this column: the title is then the artifact's (R-0005 §3.1).
ALTER TABLE versions ADD COLUMN title TEXT;
