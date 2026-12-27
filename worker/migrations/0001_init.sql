CREATE TABLE reminders (
  id TEXT PRIMARY KEY,
  secret_hash TEXT NOT NULL,
  endpoint TEXT NOT NULL UNIQUE,
  times TEXT NOT NULL,
  time_zone TEXT NOT NULL,
  quiet_until TEXT,
  next_send INTEGER NOT NULL,
  retry_slot INTEGER,
  used_at INTEGER NOT NULL
);
CREATE INDEX reminders_due ON reminders (next_send);
CREATE INDEX reminders_used ON reminders (used_at);

CREATE TABLE sync (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL,
  version INTEGER NOT NULL,
  data TEXT NOT NULL,
  used_at INTEGER NOT NULL
);
CREATE INDEX sync_used ON sync (used_at);

CREATE TABLE usage (
  day TEXT NOT NULL,
  key TEXT NOT NULL,
  count INTEGER NOT NULL,
  PRIMARY KEY (day, key)
);
