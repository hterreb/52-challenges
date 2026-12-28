-- Days in a row on which the push service refused the reminder, and the last of them. A success sets both back.
ALTER TABLE reminders ADD COLUMN failed_days INTEGER NOT NULL DEFAULT 0;
ALTER TABLE reminders ADD COLUMN failed_on TEXT;
