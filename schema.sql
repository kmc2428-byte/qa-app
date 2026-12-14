-- PostgreSQL 15以上。既存テーブルやデータを削除しない。
BEGIN;
CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  username VARCHAR(30) NOT NULL UNIQUE CHECK (length(btrim(username)) > 0),
  password_hash TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS questions (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  title VARCHAR(120) NOT NULL CHECK (length(btrim(title)) > 0),
  content TEXT NOT NULL CHECK (length(btrim(content)) BETWEEN 1 AND 10000),
  category TEXT NOT NULL CHECK (category IN ('授業', '課外活動', 'その他')),
  is_resolved BOOLEAN NOT NULL DEFAULT false,
  best_answer_id INTEGER,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS answers (
  id SERIAL PRIMARY KEY,
  question_id INTEGER NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id),
  content TEXT NOT NULL CHECK (length(btrim(content)) BETWEEN 1 AND 10000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (question_id, id)
);
-- 質問IDと回答IDの組で参照し、他の質問の回答が選ばれるのをDBでも防ぐ。
-- 回答削除時はbest_answer_idだけをNULLにする（PostgreSQL 15以上）。
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint
                 WHERE conname = 'questions_best_answer_fk'
                 AND conrelid = 'questions'::regclass) THEN
    ALTER TABLE questions ADD CONSTRAINT questions_best_answer_fk
      FOREIGN KEY (id, best_answer_id) REFERENCES answers(question_id, id)
      ON DELETE SET NULL (best_answer_id);
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS questions_created_idx ON questions(created_at DESC);
CREATE INDEX IF NOT EXISTS answers_question_idx ON answers(question_id);
CREATE TABLE IF NOT EXISTS session (
  sid VARCHAR NOT NULL PRIMARY KEY,
  sess JSON NOT NULL,
  expire TIMESTAMP(6) NOT NULL
);
CREATE INDEX IF NOT EXISTS session_expire_idx ON session(expire);
COMMIT;
