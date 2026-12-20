-- D1 mirror of 20261221030000_social_publish_queue_awaiting_creator.sql.
--
-- SQLite cannot alter a CHECK constraint, so the table is rebuilt with the same
-- columns and one new allowed status. Columns are listed explicitly rather than
-- selected with *, so a drifted table fails loudly here instead of silently copying
-- the wrong columns into the new shape.
--
-- The four indexes from 0002 are recreated on the new table, because dropping the old
-- table drops them with it.
PRAGMA foreign_keys = OFF;

BEGIN;

CREATE TABLE social_publish_queue_new (
  id TEXT PRIMARY KEY,
  content_type TEXT NOT NULL,
  content_id TEXT,
  title TEXT NOT NULL,
  body TEXT,
  image_url TEXT,
  video_url TEXT,
  target_platforms TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(target_platforms)),
  status TEXT NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued','processing','published','awaiting_creator','partial','failed','retired')),
  scheduled_at TEXT,
  published_at TEXT,
  error_message TEXT,
  metadata TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(metadata)),
  automation_key TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

INSERT INTO social_publish_queue_new (
  id, content_type, content_id, title, body, image_url, video_url, target_platforms,
  status, scheduled_at, published_at, error_message, metadata, automation_key,
  created_at, updated_at
)
SELECT
  id, content_type, content_id, title, body, image_url, video_url, target_platforms,
  status, scheduled_at, published_at, error_message, metadata, automation_key,
  created_at, updated_at
FROM social_publish_queue;

DROP TABLE social_publish_queue;

ALTER TABLE social_publish_queue_new RENAME TO social_publish_queue;

CREATE UNIQUE INDEX IF NOT EXISTS idx_social_publish_queue_automation_key
  ON social_publish_queue (automation_key) WHERE (automation_key IS NOT NULL);
CREATE INDEX IF NOT EXISTS idx_social_publish_queue_content
  ON social_publish_queue (content_type, content_id);
CREATE INDEX IF NOT EXISTS idx_social_publish_queue_created_at
  ON social_publish_queue (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_social_publish_queue_status_scheduled
  ON social_publish_queue (status, scheduled_at, created_at);

COMMIT;

PRAGMA foreign_keys = ON;
