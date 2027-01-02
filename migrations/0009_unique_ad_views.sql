CREATE TABLE IF NOT EXISTS ad_views (
 ad_id TEXT NOT NULL,
 viewer_id TEXT NOT NULL,
 created_at TEXT NOT NULL,
 PRIMARY KEY (ad_id, viewer_id)
);
CREATE INDEX IF NOT EXISTS idx_ad_views_viewer ON ad_views(viewer_id);
