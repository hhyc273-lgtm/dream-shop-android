ALTER TABLE user_settings ADD COLUMN language TEXT NOT NULL DEFAULT 'ar';
ALTER TABLE user_settings ADD COLUMN bio TEXT NOT NULL DEFAULT '';
ALTER TABLE user_settings ADD COLUMN avatar_url TEXT;
ALTER TABLE user_settings ADD COLUMN avatar_file_id TEXT;
