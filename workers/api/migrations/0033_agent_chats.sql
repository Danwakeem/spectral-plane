-- Expand-only (T-0263, R-0028 §3): the list of an account's chats with the in-app assistant. A chat's messages live in its Durable
-- Object (AgentChat), not here. The code in production before this file never names this table. `title` is the person's own first
-- words, cut; `status` is how the last turn ended ('new', 'made' or 'refused'); `artifact_id` is the page the chat made, if any.
CREATE TABLE agent_chats (
  id TEXT PRIMARY KEY,
  account TEXT NOT NULL,
  title TEXT NOT NULL,
  status TEXT NOT NULL,
  artifact_id TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX agent_chats_account ON agent_chats (account, updated_at);
