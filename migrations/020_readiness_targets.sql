CREATE TABLE IF NOT EXISTS readiness_targets (
  user_id int PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  company text NOT NULL DEFAULT '',
  job_title text NOT NULL DEFAULT '',
  job_description text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (char_length(company) <= 120),
  CHECK (char_length(job_title) <= 120),
  CHECK (char_length(job_description) <= 20000)
);
