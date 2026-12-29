import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const migration = readFileSync("supabase/d1/0006_prayer_times_rate_limits.sql", "utf8");
assert.match(migration, /CREATE TABLE IF NOT EXISTS prayer_times_rate_limits/i);
assert.match(migration, /actor_id TEXT PRIMARY KEY/i);
assert.match(migration, /window_started_at INTEGER NOT NULL/i);
assert.match(migration, /request_count INTEGER NOT NULL CHECK \(request_count >= 0\)/i);
assert.match(migration, /updated_at INTEGER NOT NULL/i);
assert.match(migration, /CREATE INDEX IF NOT EXISTS prayer_times_rate_limits_updated_at_idx/i);
assert.doesNotMatch(migration, /ip_address|client_ip|raw_ip/i);

console.log("D1 prayer-times migration: additive opaque-actor schema passed");
