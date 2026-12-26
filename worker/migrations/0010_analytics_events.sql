-- Privacy-respecting first-party product analytics (aggregate counts only).
-- No IP address, user agent, cookie, session, user id, or free-text values.
-- event/page/source are enforced by server-side allowlists in worker/src/index.ts.
CREATE TABLE IF NOT EXISTS analytics_events (
  id TEXT PRIMARY KEY,
  event TEXT NOT NULL,
  page TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT '',
  day TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_analytics_day_event ON analytics_events(day, event, source);
