ALTER TABLE users ADD COLUMN IF NOT EXISTS role text DEFAULT 'student';
ALTER TABLE users ADD COLUMN IF NOT EXISTS dept text;
CREATE TABLE IF NOT EXISTS reviews(user_id int REFERENCES users ON DELETE CASCADE,problem_id int REFERENCES problems ON DELETE CASCADE,box int DEFAULT 1,due date NOT NULL,PRIMARY KEY(user_id,problem_id));
CREATE TABLE IF NOT EXISTS applications(id serial PRIMARY KEY,user_id int REFERENCES users ON DELETE CASCADE,company text NOT NULL,role text DEFAULT '',status text DEFAULT 'applied',notes text DEFAULT '',updated_at timestamptz DEFAULT now());
