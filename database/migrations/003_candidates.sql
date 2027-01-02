ALTER TABLE users ADD COLUMN cohort TEXT NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN admin_note TEXT NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN admin_note_at TEXT;
ALTER TABLE users ADD COLUMN last_active_at TEXT;
UPDATE users SET last_active_at = created_at;
