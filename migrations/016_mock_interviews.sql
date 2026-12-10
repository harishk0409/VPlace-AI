CREATE TABLE IF NOT EXISTS mock_interview_sessions(
  id bigserial PRIMARY KEY,
  user_id int NOT NULL REFERENCES users ON DELETE CASCADE,
  role text NOT NULL,
  round text NOT NULL CHECK(round IN ('Mixed','Technical','HR')),
  created_at timestamptz NOT NULL DEFAULT now(),
  ended_at timestamptz
);

CREATE TABLE IF NOT EXISTS mock_interview_answers(
  id bigserial PRIMARY KEY,
  session_id bigint NOT NULL REFERENCES mock_interview_sessions ON DELETE CASCADE,
  user_id int NOT NULL REFERENCES users ON DELETE CASCADE,
  question text NOT NULL,
  answer text NOT NULL,
  score numeric(3,1) NOT NULL CHECK(score >= 0 AND score <= 10),
  feedback_good text NOT NULL DEFAULT '',
  feedback_improve text NOT NULL DEFAULT '',
  ideal_answer text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS mock_interview_sessions_user_idx ON mock_interview_sessions(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS mock_interview_answers_session_idx ON mock_interview_answers(session_id, created_at);
