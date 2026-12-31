-- Expand-only (T-0289, FDN-129): whether a domain's home page lists every public page of its owner, not only those with a short name. 0 is off, the default, so every
-- row that exists stays off. It is on the domain's row, not the space's: Personal spaces have no `spaces` row, and a new claim (a reconnect) starts off again.
-- The Worker in production before this file never names the column and keeps working against it.
ALTER TABLE domains ADD COLUMN list_all INTEGER NOT NULL DEFAULT 0;
