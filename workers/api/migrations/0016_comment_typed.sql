-- Expand-only (T-0101, R-0017 §4, task 2): the code in production before this file never names this column and keeps working
-- against it. How a comment was written, beyond the credential: 'view' when the chat interface's Save wrote it (the MCP tool
-- save_comment, a person's credential), and NULL for every other write. It is set by the tool's own name, never by an
-- argument. A label the chat app vouches for, never a permission.
ALTER TABLE comments ADD COLUMN typed TEXT;
