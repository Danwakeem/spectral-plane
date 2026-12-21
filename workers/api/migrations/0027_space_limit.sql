-- Expand-only (T-0210, R-0026 §2, S2): how many shared spaces a person may create. NULL means the default, SPACES_CREATED_DEFAULT (3) in the core. A larger number is
-- set by hand on the account's row for now; more than 3 spaces is meant to be part of a paid package later (FDN-092). The code before this file never names the column.
ALTER TABLE accounts ADD COLUMN limit_spaces INTEGER;
