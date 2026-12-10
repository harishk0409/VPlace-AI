CREATE TABLE IF NOT EXISTS admin_student_notes (
  id bigserial PRIMARY KEY,
  student_id int NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  admin_id int NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  note_type text NOT NULL DEFAULT 'coaching' CHECK(note_type IN ('coaching','meeting','follow_up','general')),
  note text NOT NULL CHECK(char_length(trim(note)) BETWEEN 3 AND 3000),
  follow_up_on date,
  status text NOT NULL DEFAULT 'open' CHECK(status IN ('open','done')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS admin_student_notes_due_idx ON admin_student_notes(status,follow_up_on,student_id);
CREATE INDEX IF NOT EXISTS admin_student_notes_student_idx ON admin_student_notes(student_id,created_at DESC);
