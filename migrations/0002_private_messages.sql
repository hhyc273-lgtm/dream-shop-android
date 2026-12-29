-- Private direct messages
CREATE TABLE IF NOT EXISTS conversations (
  id TEXT PRIMARY KEY,
  user_low TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  user_high TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  last_message_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE(user_low,user_high),
  CHECK(user_low < user_high)
);
CREATE INDEX IF NOT EXISTS idx_conversations_low ON conversations(user_low,last_message_at DESC);
CREATE INDEX IF NOT EXISTS idx_conversations_high ON conversations(user_high,last_message_at DESC);
CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  sender_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  body TEXT NOT NULL CHECK(length(body) BETWEEN 1 AND 2000),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  read_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_messages_conversation ON messages(conversation_id,created_at DESC);
