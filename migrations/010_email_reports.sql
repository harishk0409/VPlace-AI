ALTER TABLE users ADD COLUMN IF NOT EXISTS daily_target int NOT NULL DEFAULT 3;
ALTER TABLE users ADD COLUMN IF NOT EXISTS weekly_target int NOT NULL DEFAULT 15;
ALTER TABLE users ADD COLUMN IF NOT EXISTS targets_configured boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS email_report_log (
  user_id int NOT NULL REFERENCES users ON DELETE CASCADE,
  send_date date NOT NULL,
  kind text NOT NULL CHECK (kind IN ('morning', 'evening')),
  status text NOT NULL DEFAULT 'sending',
  attempts int NOT NULL DEFAULT 1,
  updated_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz,
  PRIMARY KEY (user_id, send_date, kind)
);
