-- Expand-only (T-0100, R-0017 §2.1, task 1): the code in production before this file never names these columns and keeps
-- working against them. A person's display name: what comments and the app call them. NULL means not set, and the app falls
-- back to the name of the way they signed in by. Text from the person, untrusted: it is escaped wherever it is drawn.
ALTER TABLE accounts ADD COLUMN display_name TEXT;
-- When the profile last changed (an ISO time); NULL if it never did.
ALTER TABLE accounts ADD COLUMN profile_updated_at TEXT;
