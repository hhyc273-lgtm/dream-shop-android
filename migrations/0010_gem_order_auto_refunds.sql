ALTER TABLE gem_orders ADD COLUMN refunded_at TEXT;
CREATE TABLE IF NOT EXISTS gem_order_refunds (
 order_id TEXT PRIMARY KEY REFERENCES gem_orders(id),
 buyer_id TEXT NOT NULL REFERENCES users(user_id),
 amount INTEGER NOT NULL,
 refunded_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_gem_refunds_pending ON gem_order_refunds(refunded_at);
