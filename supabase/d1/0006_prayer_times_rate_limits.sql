-- Cloudflare D1 fixed-window rate limiter for the public prayer-times proxy.
--
-- actor_id is the opaque UUID produced by getContactRateLimitActorId (HMAC-SHA256).
-- Raw IP addresses and other client identifiers are never stored in this table.
-- A single row per actor is updated atomically for each one-minute window.
CREATE TABLE IF NOT EXISTS prayer_times_rate_limits (
  actor_id TEXT PRIMARY KEY,
  window_started_at INTEGER NOT NULL,
  request_count INTEGER NOT NULL CHECK (request_count >= 0),
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS prayer_times_rate_limits_updated_at_idx
  ON prayer_times_rate_limits (updated_at);
