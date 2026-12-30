-- Per-user message hiding for "delete for me". Global deletion removes the message row.
CREATE TABLE IF NOT EXISTS message_hidden (
  user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  message_id TEXT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
  hidden_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY(user_id,message_id)
);
CREATE INDEX IF NOT EXISTS idx_message_hidden_message ON message_hidden(message_id);
