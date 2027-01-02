CREATE UNIQUE INDEX IF NOT EXISTS idx_gem_orders_one_pending_pack
ON gem_orders(buyer_id, trader_id, player_id, diamonds)
WHERE status='pending' AND refunded_at IS NULL;
