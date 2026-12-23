-- Expand-only (T-0236, R-0027 §8): a space's own domain, and the short names of its pages. Nothing writes these tables yet except tests; naming a page (D2) and
-- connecting a domain (D3) come in later builds. The code in production before this file never names them and keeps working against them.
-- `domains.owner` is an account id (a Personal space) or a space id, as `artifacts.owner` is. `hostname` is the normalised host name (lower-case, punycode, no
-- trailing dot). `state` is 'waiting', 'issuing', 'live', 'failed' or 'removing'; only 'live' is served. `held` is 1 while Cloudflare may have the hostname (the cap's
-- mark). One row per owner that is not being removed, and one per hostname among rows past the DNS check (`held`, or issuing or live): a claim that has not passed
-- it blocks nobody. No foreign keys.
CREATE TABLE domains (
  id TEXT PRIMARY KEY,
  owner TEXT NOT NULL,
  hostname TEXT NOT NULL,
  token TEXT NOT NULL,
  state TEXT NOT NULL,
  held INTEGER NOT NULL DEFAULT 0,
  cf_id TEXT,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  checked_at TEXT
);
CREATE UNIQUE INDEX domains_owner ON domains (owner) WHERE state <> 'removing';
CREATE UNIQUE INDEX domains_hostname ON domains (hostname) WHERE state <> 'removing' AND (held = 1 OR state IN ('issuing', 'live'));
CREATE INDEX domains_by_host ON domains (hostname, state);
-- A page's short name under its space's domain. `owner` is the page's owner when the name was set: a page moved since then has another, and its name no longer resolves.
CREATE TABLE page_names (
  artifact_id TEXT PRIMARY KEY,
  owner TEXT NOT NULL,
  name TEXT NOT NULL,
  set_at TEXT NOT NULL
);
CREATE UNIQUE INDEX page_names_owner_name ON page_names (owner, name);
