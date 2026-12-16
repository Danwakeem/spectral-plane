-- Expand-only (T-0148, R-0022 §2.1): a public page lets visitors who hold only its link change its data (its state) when the owner turned this on in the app.
-- `artifacts.visitor_edits`: NULL is off (every page that exists, and every row written by code that does not know the column); 'on' is on.
-- Only a signed-in owner sets it, through the app; making a page restricted clears it.
-- The code in production before this file never names this column and keeps working against it.
ALTER TABLE artifacts ADD COLUMN visitor_edits TEXT;
