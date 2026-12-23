-- ZIKR queue and publishing ledger, on Cloudflare D1.
--
-- Why this exists: from 2026-12-21 the Supabase project returns 402 on every API request until
-- 6 January (organisation over the free-plan quota). The dashboard and SQL editor keep working;
-- the API does not. The generation queue and the publishing ledger are the two things that must
-- never stop, so they live here, in SQLite, on the same Cloudflare account the site deploys to.
--
-- WHAT IS HERE, and why each table is in the boundary:
--   video_generation_requests  the generation queue
--   social_publish_queue       the publishing ledger (six states, see the CHECK)
--   videos                     the catalog row the publisher reads for the URL and writes the
--                              provider id into
--   content_publish_queue      the film's appearance on the site
--   video_publish_slots        which publish times exist
--   video_publish_slot_versions every change to a slot, with a typed reason
--   video_publish_slot_dispatches one row per slot per date - the scheduler's idempotency key
--   video_automation_runs      per-run audit, read by the stall guard and the health checks
--   video_branch_skips         why a generation branch refused to produce
--   admin_settings             the gates the pipeline reads at run time
--   social_platform_credentials, social_platform_profiles, youtube_oauth_credentials,
--   youtube_sync_state         the provider credentials and state a publish needs
--   video_templates, video_template_versions, video_clip_library  what the renderer reads
--   quran_ayahs, hadiths, duas read-only mirrors of the source text the factory reads live.
--                              Mirrored because the baked copies in public/offline-content/v1
--                              are not the same set: hadith.json holds 2,964 rows against
--                              36,296 published hadiths, so the factory's pool cannot come
--                              from the baked file.
--
-- WHAT IS NOT HERE: everything else - articles, content_library, prophets, stories, kids,
-- site settings, profiles, users. Those are content and site tables with baked copies handled
-- by their own path, and none of them sits on the publish path.
--
-- THE DUPLICATE GUARD, exactly as it is in Postgres. Three mechanisms, not one:
--   1. video_generation_requests_content_hash_unique - UNIQUE (content_hash) WHERE NOT NULL.
--      The same render twice.
--   2. video_generation_requests_automation_key_unique and idx_social_publish_queue_automation_key
--      - UNIQUE (automation_key) WHERE NOT NULL. The scheduler queueing the same work twice.
--   3. The film guard: film_hash (PR #1425) plus assertNoDuplicateFilm, which refuses in the
--      writer so a failed film can be queued again. Deliberately NOT unique here or there: a
--      unique index would refuse the retry too.
--   Plus the claim: every claim is a conditional write carrying id AND status AND the exact
--   updated_at the candidate was read with, so a second claimer matches nothing. In SQLite that
--   is UPDATE ... WHERE id=? AND status=? AND updated_at=? RETURNING *.
--
-- TIME. Every timestamp is TEXT, ISO 8601 UTC with milliseconds and a trailing Z
-- (2026-12-20T02:39:13.620Z). Postgres had microseconds; the migration truncates to
-- milliseconds, so string comparison and ORDER BY are correct and identical on both sides.
--
-- JSON. jsonb columns are TEXT holding JSON; text[] columns are TEXT holding a JSON array.
-- The gateway converts on the way in and out, so a caller still sees an object and an array.

CREATE TABLE IF NOT EXISTS video_generation_requests (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT,
  category TEXT NOT NULL CHECK (category IN ('quran','hadith','story','dua','adhkar','other')),
  content TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(content)),
  duration INTEGER,
  thumbnail_url TEXT,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','processing','completed','failed','retry_wait','cancelled','needs_source','held')),
  youtube_id TEXT,
  facebook_id TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  error_message TEXT,
  error_details TEXT,
  heygen_video_id TEXT,
  heygen_status TEXT CHECK (heygen_status IS NULL OR heygen_status IN ('processing','completed','failed')),
  heygen_submitted_at TEXT,
  heygen_last_polled_at TEXT,
  automation_key TEXT,
  video_url TEXT,
  content_hash TEXT,
  source_hash TEXT,
  provider TEXT,
  provider_job_id TEXT,
  template_version TEXT,
  generation_attempts INTEGER NOT NULL DEFAULT 0,
  last_attempt_at TEXT,
  next_retry_at TEXT,
  published_at TEXT,
  publish_status TEXT,
  scene TEXT,
  render_duration_ms INTEGER CHECK (render_duration_ms IS NULL OR render_duration_ms >= 0),
  social_queue_enqueue_status TEXT,
  has_script INTEGER CHECK (has_script IS NULL OR has_script IN (0,1)),
  publish_slot_id TEXT,
  hold_reason TEXT,
  held_at TEXT,
  -- PR #1425: sha256 over category, sourceId, words and format joined by U+001F. Nullable and not
  -- unique on purpose; the refusal lives in the writer so a failed film can be queued again.
  film_hash TEXT
);

CREATE TABLE IF NOT EXISTS social_publish_queue (
  id TEXT PRIMARY KEY,
  content_type TEXT NOT NULL,
  content_id TEXT,
  title TEXT NOT NULL,
  body TEXT,
  image_url TEXT,
  video_url TEXT,
  target_platforms TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(target_platforms)),
  status TEXT NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued','processing','published','partial','failed','retired')),
  scheduled_at TEXT,
  published_at TEXT,
  error_message TEXT,
  metadata TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(metadata)),
  automation_key TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS videos (
  id TEXT PRIMARY KEY,
  category_id TEXT,
  title TEXT NOT NULL,
  slug TEXT NOT NULL,
  description TEXT,
  youtube_id TEXT,
  thumbnail_url TEXT,
  duration INTEGER,
  views INTEGER DEFAULT 0,
  published INTEGER DEFAULT 1 CHECK (published IS NULL OR published IN (0,1)),
  metadata TEXT DEFAULT '{}' CHECK (metadata IS NULL OR json_valid(metadata)),
  created_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS content_publish_queue (
  id TEXT PRIMARY KEY,
  content_table TEXT NOT NULL,
  content_id TEXT NOT NULL,
  scheduled_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued',
  created_by TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  published_at TEXT,
  error_message TEXT
);

CREATE TABLE IF NOT EXISTS video_publish_slots (
  id TEXT PRIMARY KEY,
  minute_of_day INTEGER NOT NULL CHECK (minute_of_day BETWEEN 0 AND 1439),
  days_of_week TEXT NOT NULL DEFAULT '[0,1,2,3,4,5,6]' CHECK (json_valid(days_of_week)),
  platforms TEXT NOT NULL DEFAULT '["site"]' CHECK (json_valid(platforms)),
  enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0,1)),
  created_by TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS video_publish_slot_versions (
  id TEXT PRIMARY KEY,
  slot_id TEXT NOT NULL,
  operation TEXT NOT NULL CHECK (operation IN ('baseline','update','disable','enable','delete')),
  minute_of_day INTEGER NOT NULL CHECK (minute_of_day BETWEEN 0 AND 1439),
  days_of_week TEXT NOT NULL CHECK (json_valid(days_of_week)),
  platforms TEXT NOT NULL CHECK (json_valid(platforms)),
  enabled INTEGER NOT NULL CHECK (enabled IN (0,1)),
  reason TEXT NOT NULL CHECK (length(trim(reason)) BETWEEN 3 AND 500),
  actor_user_id TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS video_publish_slot_dispatches (
  id TEXT PRIMARY KEY,
  slot_id TEXT NOT NULL,
  slot_date TEXT NOT NULL,
  dispatched_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  workflow_run_id TEXT,
  lead_minutes INTEGER NOT NULL,
  reconciled_at TEXT,
  note TEXT
);

CREATE TABLE IF NOT EXISTS video_automation_runs (
  id TEXT PRIMARY KEY,
  run_type TEXT NOT NULL,
  started_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  finished_at TEXT,
  created_count INTEGER NOT NULL DEFAULT 0,
  processed_count INTEGER NOT NULL DEFAULT 0,
  completed_count INTEGER NOT NULL DEFAULT 0,
  failed_count INTEGER NOT NULL DEFAULT 0,
  provider_stats TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(provider_stats)),
  error_summary TEXT,
  metadata TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(metadata))
);

CREATE TABLE IF NOT EXISTS video_branch_skips (
  id TEXT PRIMARY KEY,
  branch TEXT NOT NULL,
  automation_key TEXT NOT NULL,
  cause TEXT CHECK (cause IS NULL OR cause IN ('no-content','refused','duplicate','fault')),
  reason_ar TEXT NOT NULL,
  refused_ids TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(refused_ids)),
  publish_slot_id TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS admin_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(value)),
  description TEXT,
  updated_by TEXT,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS social_platform_credentials (
  platform TEXT PRIMARY KEY,
  page_id TEXT NOT NULL,
  page_name TEXT,
  page_access_token TEXT NOT NULL,
  is_enabled INTEGER NOT NULL DEFAULT 0 CHECK (is_enabled IN (0,1)),
  token_type TEXT NOT NULL DEFAULT 'page',
  expires_at TEXT,
  granted_permissions TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(granted_permissions)),
  connection_status TEXT NOT NULL DEFAULT 'connected',
  last_validated_at TEXT,
  last_error_code TEXT,
  last_error_message TEXT,
  connected_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  facebook_reels_next_allowed_at TEXT
);

CREATE TABLE IF NOT EXISTS social_platform_profiles (
  platform TEXT PRIMARY KEY,
  external_id TEXT,
  handle TEXT,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  category TEXT,
  website TEXT,
  avatar_url TEXT,
  cover_url TEXT,
  page_url TEXT NOT NULL,
  subscribers_count INTEGER,
  followers_count INTEGER,
  likes_count INTEGER,
  following_count INTEGER,
  view_count INTEGER,
  video_count INTEGER,
  synced_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  status TEXT NOT NULL DEFAULT 'ok',
  last_error TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS youtube_oauth_credentials (
  provider TEXT PRIMARY KEY,
  refresh_token TEXT NOT NULL,
  granted_scopes TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(granted_scopes)),
  channel_id TEXT NOT NULL,
  channel_name TEXT,
  connected_by TEXT,
  connected_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS youtube_sync_state (
  id TEXT PRIMARY KEY,
  channel_id TEXT,
  status TEXT NOT NULL DEFAULT 'never_synced',
  last_attempted_at TEXT,
  last_success_at TEXT,
  last_error TEXT,
  next_allowed_sync_at TEXT,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  playlists TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(playlists))
);

CREATE TABLE IF NOT EXISTS video_templates (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  audience TEXT NOT NULL,
  asset_key TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS video_template_versions (
  id TEXT PRIMARY KEY,
  template_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  config TEXT NOT NULL CHECK (json_valid(config)),
  status TEXT NOT NULL DEFAULT 'draft',
  is_system_seed INTEGER NOT NULL DEFAULT 0 CHECK (is_system_seed IN (0,1)),
  created_by TEXT,
  reviewed_by TEXT,
  reviewed_at TEXT,
  activated_by TEXT,
  activated_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS video_clip_library (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  audience TEXT NOT NULL DEFAULT 'general',
  video_url TEXT NOT NULL,
  cloudinary_public_id TEXT NOT NULL,
  width INTEGER NOT NULL,
  height INTEGER NOT NULL,
  duration_seconds INTEGER NOT NULL,
  audio_muted INTEGER NOT NULL DEFAULT 1 CHECK (audio_muted IN (0,1)),
  source_kind TEXT NOT NULL,
  rights_license TEXT NOT NULL,
  rights_evidence TEXT NOT NULL,
  rights_reviewer TEXT NOT NULL,
  rights_reviewed_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  times_used INTEGER NOT NULL DEFAULT 0,
  last_used_at TEXT,
  created_by TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  description_en TEXT,
  description_ar TEXT,
  tags TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(tags)),
  origin TEXT NOT NULL DEFAULT 'manual',
  mood TEXT,
  topic TEXT,
  has_burned_text INTEGER NOT NULL DEFAULT 0 CHECK (has_burned_text IN (0,1)),
  visual_theme TEXT,
  content_hash TEXT,
  source_request_id TEXT,
  text_screen_verdict TEXT,
  text_screen_frames_flagged INTEGER,
  text_screen_frames_sampled INTEGER,
  text_screen_band TEXT,
  text_screen_score INTEGER,
  text_screen_screened_at TEXT,
  text_screen_note TEXT
);

-- Read-only source-text mirrors. The factory reads these live from the Supabase API today; with
-- the API returning 402 it reads them here. They are mirrors, not new sources: no writer in the
-- factory inserts into them, and the only writer is the nightly refresh.
CREATE TABLE IF NOT EXISTS quran_ayahs (
  id TEXT PRIMARY KEY,
  surah_id INTEGER NOT NULL,
  ayah_number INTEGER NOT NULL,
  text_ar TEXT,
  text_uthmani TEXT,
  text_simple TEXT,
  page INTEGER,
  juz INTEGER,
  hizb INTEGER,
  rub INTEGER
);

CREATE TABLE IF NOT EXISTS hadiths (
  id TEXT PRIMARY KEY,
  book_id TEXT,
  hadith_number TEXT,
  text_ar TEXT,
  text_en TEXT,
  narrator_ar TEXT,
  grade_ar TEXT,
  ref TEXT,
  published INTEGER CHECK (published IS NULL OR published IN (0,1)),
  created_at TEXT
);

CREATE TABLE IF NOT EXISTS duas (
  id TEXT PRIMARY KEY,
  slug TEXT,
  title_ar TEXT,
  text_ar TEXT,
  occasion_ar TEXT,
  source_ar TEXT,
  category_id TEXT,
  published INTEGER CHECK (published IS NULL OR published IN (0,1)),
  created_at TEXT
);

-- The migration's own record, so a later reader can see what was copied, when, and how many
-- rows each side held at the time.
CREATE TABLE IF NOT EXISTS d1_migration_runs (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  started_at TEXT NOT NULL,
  finished_at TEXT,
  source_counts TEXT,
  d1_counts TEXT,
  note TEXT
);

-- The publish token the Worker reads to retire its page cache (worker.ts, cacheVersion).
-- One row. It is in the boundary because the publisher bumps it on every publish: if the bump
-- stays on Supabase it 402s, the token never moves, and the site keeps serving yesterday's HTML
-- after a film goes out - a silent failure of exactly the kind this move exists to prevent.
CREATE TABLE IF NOT EXISTS content_cache_version (
  id TEXT PRIMARY KEY,
  version INTEGER NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
