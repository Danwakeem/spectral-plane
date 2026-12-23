-- Expand-only (T-0239): the day counts of signs of abuse, and what the nightly check found worth telling. Numbers only: a subject is
-- a key's or grant's id, a house key's label, an account id, or '' for everyone with no valid credential. Rows are removed after 30
-- days by the nightly cron. The code in production before this file never names these tables. No foreign keys, no other index: one
-- count is one row written.
CREATE TABLE abuse_counts (
  day TEXT NOT NULL,
  kind TEXT NOT NULL,
  subject TEXT NOT NULL,
  account TEXT NOT NULL,
  n INTEGER NOT NULL,
  PRIMARY KEY (day, kind, subject)
) WITHOUT ROWID;
CREATE TABLE abuse_notices (
  day TEXT NOT NULL,
  kind TEXT NOT NULL,
  subject TEXT NOT NULL,
  account TEXT NOT NULL,
  n INTEGER NOT NULL,
  usual INTEGER,
  PRIMARY KEY (day, kind, subject)
) WITHOUT ROWID;
