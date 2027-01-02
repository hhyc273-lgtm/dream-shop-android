CREATE TABLE IF NOT EXISTS trusted_traders (
 user_id TEXT PRIMARY KEY REFERENCES users(user_id) ON DELETE CASCADE,
 added_by TEXT NOT NULL REFERENCES users(user_id),
 active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
 created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE IF NOT EXISTS trader_gem_prices (
 trader_id TEXT NOT NULL REFERENCES trusted_traders(user_id) ON DELETE CASCADE,
 diamonds INTEGER NOT NULL CHECK(diamonds IN (100,500,1000,2500,5600)),
 price INTEGER NOT NULL CHECK(price > 0 AND price <= 100000000),
 updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 PRIMARY KEY(trader_id,diamonds)
);
CREATE TABLE IF NOT EXISTS gem_orders (
 id TEXT PRIMARY KEY,
 buyer_id TEXT NOT NULL REFERENCES users(user_id),
 trader_id TEXT NOT NULL REFERENCES users(user_id),
 player_id TEXT NOT NULL,
 diamonds INTEGER NOT NULL CHECK(diamonds IN (100,500,1000,2500,5600)),
 amount INTEGER NOT NULL CHECK(amount > 0),
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','completed')),
 created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 completed_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_gem_orders_trader_status ON gem_orders(trader_id,status,created_at);
CREATE INDEX IF NOT EXISTS idx_gem_orders_buyer ON gem_orders(buyer_id,created_at);
CREATE TABLE IF NOT EXISTS gem_order_payouts (
 order_id TEXT PRIMARY KEY REFERENCES gem_orders(id),
 trader_id TEXT NOT NULL REFERENCES users(user_id),
 amount INTEGER NOT NULL,
 credited INTEGER NOT NULL DEFAULT 0 CHECK(credited IN (0,1)),
 created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
