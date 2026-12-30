-- Reminder entries, encrypted (D92). The next migration drops the old tables, once no Worker uses them.
-- An old entry is not taken over: the phone finds that it is gone and makes a new one.
CREATE TABLE entries (
  id TEXT PRIMARY KEY,
  secret_hash TEXT NOT NULL,
  -- A fingerprint made with a key, so that one phone has one entry.
  address TEXT NOT NULL UNIQUE,
  -- Push address, times, time zone and “quiet until”.
  sealed TEXT NOT NULL,
  next_send INTEGER NOT NULL,
  retry_slot INTEGER,
  failed_days INTEGER NOT NULL DEFAULT 0,
  -- The start of a day, not the moment.
  used_day INTEGER NOT NULL
);
CREATE INDEX entries_due ON entries (next_send);
CREATE INDEX entries_used ON entries (used_day);
