ALTER TABLE events ADD COLUMN booking_name TEXT;
ALTER TABLE events ADD COLUMN booking_shown INTEGER NOT NULL DEFAULT 0 CHECK (booking_shown = 0 OR booking_name IS NOT NULL);

CREATE TABLE leads (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id INTEGER NOT NULL REFERENCES events (id),
  name TEXT NOT NULL,
  contact_kind TEXT NOT NULL CHECK (contact_kind IN ('email', 'phone')),
  contact TEXT NOT NULL,
  message TEXT,
  created_at INTEGER NOT NULL,
  emailed_at INTEGER
);
CREATE INDEX leads_event ON leads (event_id, id);
CREATE INDEX leads_unsent ON leads (created_at) WHERE emailed_at IS NULL;

CREATE TABLE lead_attempts (
  event_id INTEGER NOT NULL,
  ip TEXT NOT NULL,
  attempted_at INTEGER NOT NULL
);
CREATE INDEX lead_attempts_lookup ON lead_attempts (event_id, attempted_at);
