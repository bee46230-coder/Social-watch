-- Align the production passwordless-auth cooldown field with the API worker.
-- Existing rows use created_at; copy that value so the resend cooldown remains accurate.
ALTER TABLE auth_codes ADD COLUMN requested_at INTEGER NOT NULL DEFAULT 0;
UPDATE auth_codes SET requested_at = created_at WHERE requested_at = 0;
