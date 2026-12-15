-- Add-only (T-0112, R-0018 §8): the code in production before this file never names this column and keeps working against it.
-- What the viewer adds to this version of a page for its link preview, decided once when the version is saved:
-- 0 nothing, 1 `og:image` (and its size), 2 those and `twitter:card`. NULL: not decided, served as 0. Versions saved before
-- this column exists stay NULL, so they are served as stored; a later revise of the page (or a restore of one of its versions) decides it.
ALTER TABLE versions ADD COLUMN preview_slot INTEGER;
