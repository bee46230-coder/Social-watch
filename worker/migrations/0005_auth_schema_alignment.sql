-- Repair schema drift caused by the two historical 0003 migrations.
-- Preserve any existing rows while aligning defaults with worker/src/index.ts.
CREATE TABLE sessions_repaired (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
INSERT INTO sessions_repaired(token_hash,user_id,expires_at,created_at)
SELECT token_hash,user_id,expires_at,
       CASE WHEN typeof(created_at)='integer'
            THEN strftime('%Y-%m-%dT%H:%M:%fZ',created_at,'unixepoch')
            ELSE COALESCE(created_at,strftime('%Y-%m-%dT%H:%M:%fZ','now')) END
FROM sessions;
DROP TABLE sessions;
ALTER TABLE sessions_repaired RENAME TO sessions;
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expiry ON sessions(expires_at);

CREATE TABLE auth_codes_repaired (
  email TEXT PRIMARY KEY,
  code_hash TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  requested_at INTEGER NOT NULL DEFAULT 0
);
INSERT INTO auth_codes_repaired(email,code_hash,expires_at,attempts,requested_at)
SELECT email,code_hash,expires_at,attempts,
       COALESCE(requested_at,created_at,0)
FROM auth_codes;
DROP TABLE auth_codes;
ALTER TABLE auth_codes_repaired RENAME TO auth_codes;
