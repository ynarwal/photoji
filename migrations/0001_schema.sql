CREATE TABLE login_tokens (
  token_hash TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  used_at INTEGER,
  code TEXT,
  code_attempts INTEGER NOT NULL DEFAULT 0,
  browser_hash TEXT
);

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);

-- plan: events that exist before pricing keep the default; new events are created on the free plan.
-- near_limit_emailed_at, past_limit_emailed_at: when the host of a free event was emailed that it reached 8 guests, and that it passed 10. Null until sent.
-- logo: the id of the host's band logo, stored in R2 at events/<event id>/logo/<id>. Null when the event has no logo.
-- tier_limit_emailed_plan: the paid plan whose guest limit the host was last emailed about passing. Null until sent; a bigger tier can be emailed again.
-- flag_photos: 1 when AI checks each new guest photo. flag_emailed_at: when the host was last emailed about a flagged one.
-- likes_enabled, comments_enabled: whether guests can like and comment on photos. The host can turn each off; likes and comments already made are kept.
-- photo_limit_emailed_plan: the plan whose photo limit the host was last emailed about getting close to. Null until sent; a bigger tier can be emailed again.
-- warning_failed_at, warning_failures: an expiry warning the email provider refused is tried again by the five-minute job a few times within the hour.
-- When it last failed, and how many times it has failed since the nightly run before that.
-- limit_email_failed_at: when a limit email to the host last failed to send, so the five-minute job tries it again. Null when none is waiting.
-- end_date: the last day of an event that runs for several days. Null for an event on one day.
CREATE TABLE events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  host_email TEXT NOT NULL,
  name TEXT NOT NULL,
  event_date TEXT NOT NULL,
  share_token TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER,
  extended INTEGER NOT NULL DEFAULT 0,
  warned_60_at INTEGER,
  warned_80_at INTEGER,
  faces_enabled INTEGER NOT NULL DEFAULT 0,
  password_hash TEXT,
  password_salt TEXT,
  password_version INTEGER NOT NULL DEFAULT 0,
  cover_photo_id TEXT,
  welcome_note TEXT,
  approval_required INTEGER NOT NULL DEFAULT 0,
  invite_only INTEGER NOT NULL DEFAULT 0,
  download_token TEXT,
  just_me INTEGER NOT NULL DEFAULT 0,
  summary_sent_at INTEGER,
  reveal_mode TEXT NOT NULL DEFAULT 'now',
  reveal_at INTEGER,
  wrapper TEXT NOT NULL DEFAULT 'cobalt',
  checklist_done TEXT NOT NULL DEFAULT '',
  kit_line TEXT,
  welcome_signature TEXT,
  plan TEXT NOT NULL DEFAULT 'before_pricing',
  near_limit_emailed_at INTEGER,
  past_limit_emailed_at INTEGER,
  logo TEXT,
  tier_limit_emailed_plan TEXT,
  flag_photos INTEGER NOT NULL DEFAULT 0,
  flag_emailed_at INTEGER,
  likes_enabled INTEGER NOT NULL DEFAULT 1,
  comments_enabled INTEGER NOT NULL DEFAULT 1,
  photo_map INTEGER NOT NULL DEFAULT 0,
  site_id INTEGER REFERENCES sites(id),
  photo_limit_emailed_plan TEXT,
  warning_failed_at INTEGER,
  warning_failures INTEGER NOT NULL DEFAULT 0,
  limit_email_failed_at INTEGER,
  end_date TEXT
);
CREATE INDEX events_host_email ON events (host_email);
CREATE UNIQUE INDEX events_download_token ON events (download_token);
CREATE INDEX events_limit_email_failed ON events (limit_email_failed_at) WHERE limit_email_failed_at IS NOT NULL;

-- held: 1 when the photo came from a guest past the event's guest limit: only that guest and the host see it.
-- flag: why the check hid a photo: 'nudity', 'violence', 'hate' or 'unchecked'. Null when it didn't.
-- awaiting_original: 1 while a photo's thumbnail and display copy are stored but its original is still on its way.
-- shared_at: when a photo that waited for approval or an upgrade was shown to guests. Empty for one shown as it was added.
-- duration_ms: how long a video clip plays. Null for a photo.
CREATE TABLE photos (
  id TEXT PRIMARY KEY,
  event_id INTEGER NOT NULL REFERENCES events (id),
  guest_name TEXT NOT NULL,
  content_type TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  album_id INTEGER,
  guest_id TEXT,
  starred_at INTEGER,
  approved INTEGER NOT NULL DEFAULT 1,
  content_hash TEXT,
  original_bytes INTEGER,
  width INTEGER,
  height INTEGER,
  taken_at INTEGER,
  held INTEGER NOT NULL DEFAULT 0,
  flag TEXT,
  latitude REAL,
  longitude REAL,
  awaiting_original INTEGER NOT NULL DEFAULT 0,
  shared_at INTEGER,
  duration_ms INTEGER
);
CREATE INDEX photos_event_created ON photos (event_id, created_at);
CREATE UNIQUE INDEX photos_event_content_hash ON photos (event_id, content_hash);
CREATE INDEX photos_event_guest ON photos (event_id, guest_id, created_at);
CREATE INDEX photos_event_shared ON photos (event_id, shared_at) WHERE shared_at IS NOT NULL;
CREATE INDEX photos_event_duration ON photos (event_id, duration_ms);
CREATE INDEX photos_event_pending ON photos (event_id, created_at) WHERE approved = 0;
CREATE INDEX photos_event_held ON photos (event_id, created_at) WHERE held = 1;

CREATE TABLE likes (
  photo_id TEXT NOT NULL REFERENCES photos (id) ON DELETE CASCADE,
  guest_name TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (photo_id, guest_name)
);

-- guest_id: who wrote each comment, so one guest's comments in an hour can be counted. Null for the host and for comments made before.
-- by_host: 1 when the signed-in host wrote the comment, so a guest who calls themselves "Host" can't look like them.
CREATE TABLE comments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  photo_id TEXT NOT NULL REFERENCES photos (id) ON DELETE CASCADE,
  guest_name TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  guest_id TEXT,
  by_host INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX comments_photo ON comments (photo_id, id);
CREATE INDEX comments_guest ON comments (guest_id, created_at);

CREATE TABLE albums (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id INTEGER NOT NULL REFERENCES events (id),
  name TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  challenge_position INTEGER
);
CREATE INDEX albums_event ON albums (event_id, id);

CREATE TABLE password_attempts (
  event_id INTEGER NOT NULL,
  ip TEXT NOT NULL,
  attempted_at INTEGER NOT NULL
);
CREATE INDEX password_attempts_lookup ON password_attempts (event_id, ip, attempted_at);

CREATE TABLE digest_subscribers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id INTEGER NOT NULL REFERENCES events(id),
  email TEXT NOT NULL,
  guest_id TEXT,
  token TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL,
  last_sent_at INTEGER NOT NULL,
  recap_sent_at INTEGER,
  UNIQUE (event_id, email)
);

CREATE TABLE face_optins (
  event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  guest_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (event_id, guest_id)
);

CREATE TABLE guest_opens (
  event_id INTEGER NOT NULL,
  guest_id TEXT NOT NULL,
  opened_at INTEGER NOT NULL,
  PRIMARY KEY (event_id, guest_id)
);

CREATE TABLE upload_failures (
  event_id INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX upload_failures_event ON upload_failures (event_id);

CREATE TABLE invites (
  event_id INTEGER NOT NULL,
  email TEXT NOT NULL,
  token TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (event_id, email)
);

CREATE TABLE photo_uploaders (
  photo_id TEXT NOT NULL,
  guest_id TEXT NOT NULL,
  PRIMARY KEY (photo_id, guest_id)
);
CREATE INDEX photo_uploaders_guest ON photo_uploaders (guest_id, photo_id);

CREATE TABLE login_attempts (
  ip TEXT NOT NULL,
  attempted_at INTEGER NOT NULL
);
CREATE INDEX login_attempts_lookup ON login_attempts (ip, attempted_at);

CREATE TABLE photo_reports (
  photo_id TEXT NOT NULL,
  guest_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  resolved_at INTEGER,
  PRIMARY KEY (photo_id, guest_id)
);
CREATE INDEX photo_reports_open ON photo_reports (photo_id) WHERE resolved_at IS NULL;

CREATE TABLE event_guests (
  event_id INTEGER NOT NULL,
  guest_id TEXT NOT NULL,
  counted_at INTEGER NOT NULL,
  PRIMARY KEY (event_id, guest_id)
);

-- When each scheduled job last finished without an error. The nightly row starts at the time this migration ran, so a run that never finishes is still noticed.
CREATE TABLE job_runs (
  name TEXT PRIMARY KEY,
  finished_at INTEGER
);
INSERT INTO job_runs (name, finished_at) VALUES ('nightly', CAST(strftime('%s', 'now') AS INTEGER) * 1000);

-- One row per paid Stripe Checkout session, so an overpayment or an ignored payment can be found and refunded. No email or card data.
-- applied is 1 when the payment moved the event's plan up, 0 when the plan was already at or above it. Deleted with the event.
-- currency: the currency Stripe charged in.
CREATE TABLE payments (
  stripe_session_id TEXT PRIMARY KEY,
  event_id INTEGER NOT NULL,
  plan TEXT NOT NULL,
  amount INTEGER NOT NULL,
  applied INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'usd'
);
CREATE INDEX payments_event_id ON payments (event_id);

-- One row per photo a browser was given links to send straight to R2, until the photo is recorded or the nightly job clears it.
-- declared_hash, declared_original_bytes: the SHA-256 and size of the original that the phone declared when it starts a photo that sends its small copies first.
-- original_upload_id, clip_upload_id: a clip arrives in parts, so its row keeps the ids R2 gave the unfinished original and compressed copy.
-- room_freed_at: when an upload the event doesn't need gave its room back. Null while it still holds room.
CREATE TABLE pending_uploads (
  id TEXT PRIMARY KEY,
  event_id INTEGER NOT NULL,
  guest_id TEXT NOT NULL,
  content_type TEXT NOT NULL,
  album_id INTEGER,
  width INTEGER,
  height INTEGER,
  taken_at INTEGER,
  created_at INTEGER NOT NULL,
  latitude REAL,
  longitude REAL,
  declared_hash TEXT,
  declared_original_bytes INTEGER,
  duration_ms INTEGER,
  declared_clip_bytes INTEGER,
  original_upload_id TEXT,
  clip_upload_id TEXT,
  room_freed_at INTEGER
);
CREATE INDEX pending_uploads_event_guest ON pending_uploads (event_id, guest_id, created_at);

-- One row per event in a prepaid pack. A host uses one to upgrade an event without paying again.
-- number is 1 to the pack's size, so a repeated Stripe webhook can't add the same credit twice.
-- event_id and used_at are null until the credit is used. Rows outlive their event, so deleting it doesn't give the credit back.
CREATE TABLE pack_credits (
  id INTEGER PRIMARY KEY,
  stripe_session_id TEXT NOT NULL,
  number INTEGER NOT NULL,
  buyer_email TEXT NOT NULL,
  plan TEXT NOT NULL,
  event_id INTEGER,
  used_at INTEGER,
  created_at INTEGER NOT NULL,
  UNIQUE (stripe_session_id, number)
);
CREATE INDEX pack_credits_buyer_email ON pack_credits (buyer_email);

-- The logo and colour a host with a pack saves once, copied onto each event they use a prepaid event on.
-- logo is the id of a file kept at brands/<logo>. Either is null until the host saves it.
CREATE TABLE host_brands (
  email TEXT PRIMARY KEY,
  logo TEXT,
  wrapper TEXT
);

-- One row per Stripe payment for a pack, so a refund of that payment can find its credits.
-- payment_intent is null when Stripe sent none. Packs from before this table get a row when they are refunded.
-- refunded_at is set once Stripe says the payment was refunded in full, so a late repeat of the purchase adds nothing back.
CREATE TABLE credit_payments (
  stripe_session_id TEXT PRIMARY KEY,
  payment_intent TEXT UNIQUE,
  refunded_at INTEGER
);

-- A site is a company with its own web addresses. Events with no site_id belong to the main site.
-- Each site has at most one primary hostname, which is the address its guest links use.
-- Hostnames are stored lowercase with no trailing dot, the form requestHostname gives a request's.
CREATE TABLE sites (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE site_hostnames (
  hostname TEXT PRIMARY KEY CHECK (hostname = lower(hostname) AND hostname NOT LIKE '%.'),
  site_id INTEGER NOT NULL REFERENCES sites(id),
  is_primary INTEGER NOT NULL DEFAULT 0 CHECK (is_primary IN (0, 1))
);
CREATE UNIQUE INDEX site_hostnames_one_primary ON site_hostnames(site_id) WHERE is_primary = 1;

-- A member may manage every event of the site. Emails are stored lowercase, as sign-in stores them.
CREATE TABLE site_members (
  site_id INTEGER NOT NULL REFERENCES sites(id),
  email TEXT NOT NULL CHECK (email = lower(trim(email))),
  created_at INTEGER NOT NULL,
  PRIMARY KEY (site_id, email)
);
CREATE INDEX site_members_email ON site_members(email);

-- Every saved version of a company's theme. The highest version is the live one, so going back means saving an older theme again.
-- The theme is JSON that src/core/theme.ts parses. Its files live in R2 under sites/<site_id>/.
CREATE TABLE site_themes (
  site_id INTEGER NOT NULL REFERENCES sites(id),
  version INTEGER NOT NULL,
  theme TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (site_id, version)
);

-- Each device a host turned photo notifications on for, one row per event.
-- failed_at: when the last try to notify this device failed. Null once one gets through.
CREATE TABLE push_subscriptions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id INTEGER NOT NULL REFERENCES events(id),
  email TEXT NOT NULL,
  endpoint TEXT NOT NULL,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  notified_at INTEGER NOT NULL,
  failed_at INTEGER,
  UNIQUE (event_id, endpoint)
);

-- Each device a guest turned photo notifications on for, with what let them into the event at the time.
-- failed_at: when the last try to notify this device failed. Null once one gets through.
CREATE TABLE guest_push_subscriptions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id INTEGER NOT NULL REFERENCES events(id),
  guest_id TEXT NOT NULL,
  share_token TEXT NOT NULL,
  password_version INTEGER NOT NULL,
  invite_token TEXT,
  icon TEXT,
  endpoint TEXT NOT NULL,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  notified_at INTEGER NOT NULL,
  failed_at INTEGER,
  UNIQUE (event_id, endpoint)
);

-- One row per zip opened from an iPhone's Home Screen app: who asked and which photos they chose, until it expires and the nightly job clears it.
CREATE TABLE zip_links (
  token TEXT PRIMARY KEY,
  event_id INTEGER NOT NULL REFERENCES events(id),
  guest_id TEXT,
  sees_everyone INTEGER NOT NULL,
  is_host INTEGER NOT NULL,
  photo_ids TEXT,
  expires_at INTEGER NOT NULL
);
CREATE INDEX zip_links_expires ON zip_links (expires_at);

-- One like per guest. The likes table has one per name, so two guests with the same name shared a like.
-- Its rows don't say which guest they came from, so they still count but no guest can take one back.
CREATE TABLE guest_likes (
  photo_id TEXT NOT NULL REFERENCES photos (id) ON DELETE CASCADE,
  guest_id TEXT NOT NULL,
  guest_name TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (photo_id, guest_id)
);

CREATE TABLE feedback_notes (
  id INTEGER PRIMARY KEY,
  token TEXT NOT NULL UNIQUE,
  kind TEXT NOT NULL,
  message TEXT NOT NULL,
  email TEXT,
  answer TEXT,
  created_at INTEGER NOT NULL,
  emailed_at INTEGER
);
CREATE INDEX feedback_notes_emailed_at ON feedback_notes (emailed_at);

CREATE TABLE feedback_attempts (
  ip TEXT NOT NULL,
  attempted_at INTEGER NOT NULL
);
CREATE INDEX feedback_attempts_lookup ON feedback_attempts (ip, attempted_at);

CREATE TABLE login_code_attempts (
  ip TEXT NOT NULL,
  attempted_at INTEGER NOT NULL
);
CREATE INDEX login_code_attempts_lookup ON login_code_attempts (ip, attempted_at);

-- One row per invitation email sent, with the host who sent it in sender, and per request for one from an invite-only event's email page. Kept for a day to limit how many go out.
CREATE TABLE invite_sends (
  sender TEXT,
  ip TEXT,
  email TEXT,
  sent_at INTEGER NOT NULL
);
CREATE INDEX invite_sends_sender ON invite_sends (sender, sent_at);
CREATE INDEX invite_sends_email ON invite_sends (email, sent_at);
CREATE INDEX invite_sends_ip ON invite_sends (ip, sent_at);

-- One row per Stripe payment for one event's plan, kept so money can be given back. No email or card data. Rows outlive their event.
-- payment_intent is the Stripe payment a refund names, or null when Stripe sent none.
-- plan_before is the plan the event had when the payment arrived, or null when the event was already gone.
-- returned_cents is what the app gave back by itself, because the payment bought nothing or cost more than was due.
-- refunded_at is set once Stripe says the whole payment was refunded, and the event went back to plan_before.
CREATE TABLE payment_refunds (
  stripe_session_id TEXT PRIMARY KEY,
  payment_intent TEXT UNIQUE,
  plan_before TEXT,
  returned_cents INTEGER,
  returned_at INTEGER,
  refunded_at INTEGER
);

-- Secrets the Worker keeps for itself, such as the key that signs guest ids. Never sent to a browser.
CREATE TABLE signing_keys (
  name TEXT PRIMARY KEY,
  secret TEXT NOT NULL
);
INSERT INTO signing_keys (name, secret) VALUES ('guest_id', lower(hex(randomblob(32))));

-- Each like or unlike a guest makes, so one guest's in an hour can be counted. Rows older than an hour are cleared.
CREATE TABLE like_attempts (
  event_id INTEGER NOT NULL,
  guest_id TEXT NOT NULL,
  attempted_at INTEGER NOT NULL
);
CREATE INDEX like_attempts_lookup ON like_attempts (event_id, guest_id, attempted_at);
