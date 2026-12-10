CREATE TABLE IF NOT EXISTS announcement_reads(
  user_id int NOT NULL REFERENCES users ON DELETE CASCADE,
  announcement_id int NOT NULL REFERENCES announcements ON DELETE CASCADE,
  read_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(user_id, announcement_id)
);

CREATE INDEX IF NOT EXISTS announcement_reads_user_idx ON announcement_reads(user_id, read_at DESC);
