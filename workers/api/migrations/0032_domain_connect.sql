-- Expand-only (T-0260, R-0027 §2 and §4): what connecting a domain needs beside 0029. The Worker in production before this file never names these and keeps working against them.
-- `domains.reason`: why a row is 'failed', in our own words. `domains.held_at`: when the last create may have been sent, so that "not there" is believed only after a while.
ALTER TABLE domains ADD COLUMN reason TEXT;
ALTER TABLE domains ADD COLUMN held_at TEXT;
-- Cloudflare's own count of custom hostnames, as last read: one row.
CREATE TABLE domain_quota (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  used INTEGER NOT NULL,
  read_at TEXT NOT NULL
);
