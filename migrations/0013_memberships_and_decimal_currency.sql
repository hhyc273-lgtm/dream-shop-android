ALTER TABLE gem_orders ADD COLUMN membership_code TEXT NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS trader_membership_prices (
 trader_id TEXT NOT NULL REFERENCES trusted_traders(user_id) ON DELETE CASCADE,
 membership_code TEXT NOT NULL CHECK(membership_code IN ('monthly','weekly','weekly_lite')),
 price INTEGER NOT NULL CHECK(price > 0 AND price <= 100000000),
 updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 PRIMARY KEY(trader_id,membership_code)
);

DROP INDEX IF EXISTS idx_gem_orders_one_pending_pack;
CREATE UNIQUE INDEX idx_gem_orders_one_pending_item
 ON gem_orders(buyer_id,trader_id,player_id,diamonds,membership_code)
 WHERE status='pending' AND refunded_at IS NULL;
