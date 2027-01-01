ALTER TABLE ad_images ADD COLUMN file_id TEXT;

CREATE TABLE IF NOT EXISTS image_cleanup_queue (
 id TEXT PRIMARY KEY,
 file_id TEXT NOT NULL UNIQUE,
 ad_id TEXT NOT NULL,
 run_after TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'pending',
 attempts INTEGER NOT NULL DEFAULT 0,
 last_error TEXT,
 created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_image_cleanup_due ON image_cleanup_queue(status, run_after);
