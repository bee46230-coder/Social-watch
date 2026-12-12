-- Non-secret provider metadata snapshot for direct connections
-- (e.g. YouTube channel id/title/subscriber/video/view counts).
-- OAuth tokens remain in token_ciphertext, encrypted at rest.
ALTER TABLE social_connections ADD COLUMN metadata_json TEXT;
