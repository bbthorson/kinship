CREATE TABLE IF NOT EXISTS waitlist (
  email_normalized TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
