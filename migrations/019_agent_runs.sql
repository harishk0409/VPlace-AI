CREATE TABLE IF NOT EXISTS agent_runs(
  id bigserial PRIMARY KEY,
  user_id int NOT NULL REFERENCES users ON DELETE CASCADE,
  goal text NOT NULL,
  weekly_minutes int NOT NULL DEFAULT 150 CHECK(weekly_minutes BETWEEN 30 AND 840),
  summary text NOT NULL DEFAULT '',
  tool_trace jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS agent_tasks(
  id bigserial PRIMARY KEY,
  run_id bigint NOT NULL REFERENCES agent_runs ON DELETE CASCADE,
  user_id int NOT NULL REFERENCES users ON DELETE CASCADE,
  day_no int NOT NULL CHECK(day_no BETWEEN 1 AND 7),
  title text NOT NULL,
  reason text NOT NULL DEFAULT '',
  action text NOT NULL CHECK(action IN ('practice_topic','coding_review','mock_interview','applications','resume')),
  args jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','started','done','skipped')),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS agent_runs_user_idx ON agent_runs(user_id,created_at DESC);
CREATE INDEX IF NOT EXISTS agent_tasks_user_status_idx ON agent_tasks(user_id,run_id,status,day_no);
