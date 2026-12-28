ALTER TABLE events ADD COLUMN face_key_id TEXT;

CREATE TABLE face_records (
  photo_id TEXT PRIMARY KEY,
  event_id INTEGER NOT NULL REFERENCES events (id),
  record TEXT NOT NULL
);
CREATE INDEX face_records_event ON face_records (event_id);
