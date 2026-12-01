-- Store only a one-way hash of the client IP, never the raw address.
CREATE TABLE IF NOT EXISTS auth_ip_rate_limits (
  ip_hash TEXT NOT NULL,
  action TEXT NOT NULL,
  window_started INTEGER NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (ip_hash, action)
);
CREATE INDEX IF NOT EXISTS idx_auth_ip_rate_limits_window
  ON auth_ip_rate_limits(window_started);
