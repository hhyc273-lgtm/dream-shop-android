-- Indexes for frequent unread-message and reverse block lookups.
CREATE INDEX IF NOT EXISTS idx_messages_unread_by_conversation ON messages(conversation_id, read_at, sender_id);
CREATE INDEX IF NOT EXISTS idx_user_blocks_blocked ON user_blocks(blocked_id, blocker_id);
