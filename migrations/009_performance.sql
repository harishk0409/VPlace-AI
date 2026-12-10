-- Support the app's frequent per-user progress and due-review lookups.
CREATE INDEX IF NOT EXISTS attempts_user_kind_ref_idx
  ON attempts(user_id, kind, ref_id);

CREATE INDEX IF NOT EXISTS attempts_user_kind_topic_created_idx
  ON attempts(user_id, kind, topic, created_at DESC);

CREATE INDEX IF NOT EXISTS reviews_user_due_idx
  ON reviews(user_id, due, box);

CREATE INDEX IF NOT EXISTS applications_user_updated_idx
  ON applications(user_id, updated_at DESC);
