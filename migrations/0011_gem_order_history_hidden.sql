CREATE TABLE IF NOT EXISTS gem_order_history_hidden (
 user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
 order_id TEXT NOT NULL REFERENCES gem_orders(id) ON DELETE CASCADE,
 hidden_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 PRIMARY KEY(user_id,order_id)
);
CREATE INDEX IF NOT EXISTS idx_gem_order_history_hidden_user ON gem_order_history_hidden(user_id,hidden_at);
