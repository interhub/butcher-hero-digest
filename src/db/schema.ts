export const SCHEMA = `
CREATE TABLE IF NOT EXISTS items (
  key TEXT PRIMARY KEY,
  data TEXT NOT NULL,
  first_seen TEXT NOT NULL,
  published_at TEXT NOT NULL,
  topic_id INTEGER
);
CREATE TABLE IF NOT EXISTS excluded (
  key TEXT PRIMARY KEY,
  data TEXT NOT NULL,
  reason TEXT NOT NULL,
  first_seen TEXT NOT NULL,
  published_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS topics (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  card TEXT NOT NULL,
  created_on TEXT NOT NULL,
  updated_on TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS issues (
  date TEXT PRIMARY KEY,
  updated_at TEXT NOT NULL,
  ai_status TEXT NOT NULL,
  ai_note TEXT
);
CREATE TABLE IF NOT EXISTS issue_cards (
  issue_date TEXT NOT NULL,
  topic_id INTEGER NOT NULL,
  card TEXT NOT NULL,
  PRIMARY KEY (issue_date, topic_id)
);
CREATE TABLE IF NOT EXISTS issue_queue (
  issue_date TEXT NOT NULL,
  key TEXT NOT NULL,
  PRIMARY KEY (issue_date, key)
);
CREATE TABLE IF NOT EXISTS counters (
  name TEXT PRIMARY KEY,
  value INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS source_checks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  issue_date TEXT NOT NULL,
  source_id TEXT NOT NULL,
  data TEXT NOT NULL
);
`;
