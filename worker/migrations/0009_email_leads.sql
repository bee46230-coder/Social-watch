CREATE TABLE IF NOT EXISTS email_leads(id TEXT PRIMARY KEY,email TEXT NOT NULL UNIQUE,source TEXT NOT NULL DEFAULT 'homepage',consent_at TEXT NOT NULL,created_at TEXT NOT NULL,unsubscribed_at TEXT);
CREATE INDEX IF NOT EXISTS idx_email_leads_created ON email_leads(created_at);
