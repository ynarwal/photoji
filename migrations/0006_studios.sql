CREATE TABLE studios (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE,
  version INTEGER NOT NULL DEFAULT 0,
  state TEXT NOT NULL DEFAULT 'none' CHECK (state IN ('none', 'active', 'ending', 'late', 'stopping', 'ended')),
  customer_id TEXT,
  subscription_id TEXT UNIQUE,
  paid_until INTEGER,
  works_until INTEGER NOT NULL DEFAULT 0,
  why_ended TEXT CHECK (why_ended IN ('cancelled', 'unpaid', 'refunded')),
  end_applied INTEGER NOT NULL DEFAULT 1,
  check_at INTEGER,
  email_until INTEGER,
  CHECK ((state = 'none') = (subscription_id IS NULL)),
  CHECK ((subscription_id IS NULL) = (customer_id IS NULL)),
  CHECK ((subscription_id IS NULL) = (paid_until IS NULL)),
  CHECK ((state IN ('stopping', 'ended')) = (why_ended IS NOT NULL))
);
CREATE INDEX studios_check_at ON studios (check_at) WHERE check_at IS NOT NULL;

CREATE TABLE studio_checkouts (
  studio_id INTEGER PRIMARY KEY,
  claim TEXT NOT NULL UNIQUE,
  closes_at INTEGER NOT NULL,
  check_at INTEGER NOT NULL,
  session_id TEXT,
  url TEXT,
  CHECK ((session_id IS NULL) = (url IS NULL))
);

CREATE TABLE studio_payments (
  payment_intent TEXT PRIMARY KEY,
  studio_id INTEGER NOT NULL,
  subscription_id TEXT NOT NULL,
  is_first INTEGER NOT NULL,
  paid_at INTEGER NOT NULL,
  taken_back_at INTEGER
);
CREATE INDEX studio_payments_studio_id ON studio_payments (studio_id);

ALTER TABLE events ADD COLUMN studio_id INTEGER;
CREATE INDEX events_studio_id ON events (studio_id) WHERE studio_id IS NOT NULL;
