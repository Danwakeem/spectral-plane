-- Expand-only (T-0102, R-0017 §2.1, task 3): the code in production before this file never names these columns and keeps
-- working against them. The picture a person chose from the provider they sign in with (profile picture, R-0017 §3).
-- The R2 key of the stored picture, `profiles/<account id>/<random>`; NULL: none. A new random key on every change.
ALTER TABLE accounts ADD COLUMN picture_key TEXT;
-- 'image/png' or 'image/jpeg', read from the bytes when it was stored.
ALTER TABLE accounts ADD COLUMN picture_type TEXT;
ALTER TABLE accounts ADD COLUMN picture_bytes INTEGER;
-- Which way it came from: 'github' or 'google' ('upload' is a later task).
ALTER TABLE accounts ADD COLUMN picture_from TEXT;
-- The provider's picture address at this identity's last sign-in. Never shown and never returned; fetched only when the
-- person presses "Use the picture from …". Overwritten at every sign-in, NULL when the provider gave none.
ALTER TABLE identities ADD COLUMN picture_url TEXT;
