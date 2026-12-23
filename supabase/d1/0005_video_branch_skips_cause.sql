-- The mirror carries the skip cause.
--
-- Postgres added video_branch_skips.cause on 2026-12-23 (20261223100000_video_branch_skips_cause).
-- The mirror reads every column of the table and writes what it reads, so a column the D1 copy does
-- not have is an insert that fails, not a column that is quietly dropped.
--
-- Nullable, and null means the row was written before the column existed - the same meaning it has in
-- Postgres. A duplicate row is still a row here: the D1 copy is the raw table, and the signal view is
-- a reading convenience on the Postgres side.

ALTER TABLE video_branch_skips ADD COLUMN cause TEXT
  CHECK (cause IS NULL OR cause IN ('no-content','refused','duplicate','fault'));

CREATE INDEX IF NOT EXISTS video_branch_skips_cause_recent_idx
  ON video_branch_skips (cause, created_at DESC);
