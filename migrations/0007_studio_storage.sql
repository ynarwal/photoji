ALTER TABLE events ADD COLUMN photo_bytes INTEGER;
ALTER TABLE events ADD COLUMN copy_bytes INTEGER;

ALTER TABLE photos ADD COLUMN copy_bytes INTEGER;

ALTER TABLE pending_uploads ADD COLUMN declared_copy_bytes INTEGER;

ALTER TABLE studios ADD COLUMN storage_told TEXT NOT NULL DEFAULT 'nothing' CHECK (storage_told IN ('nothing', 'nearly full', 'full'));

ALTER TABLE payment_refunds ADD COLUMN expires_before INTEGER;
