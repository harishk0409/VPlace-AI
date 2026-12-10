ALTER TABLE users ADD COLUMN IF NOT EXISTS email_morning boolean NOT NULL DEFAULT true;
ALTER TABLE users ADD COLUMN IF NOT EXISTS email_evening boolean NOT NULL DEFAULT true;
