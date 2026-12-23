/**
 * What the queue gateway knows about each table in the D1 boundary.
 *
 * Generated from the live Postgres schema and the D1 schema in supabase/d1/0001_queue_schema.sql.
 * `columns` maps a column to the shape it must be converted to on the way out of SQLite:
 *   bool  stored as 0/1, returned as true/false, because callers compare with === true
 *   json  stored as TEXT holding JSON, returned parsed, because callers read object keys
 *   array stored as TEXT holding a JSON array, returned as a JS array, because callers call .includes
 * Anything not listed is a scalar and passes through untouched.
 *
 * A table not in this map is not in the boundary: the gateway refuses it, so a missed writer
 * fails loudly at the gateway instead of quietly writing to a table nobody moved.
 */

export type ColumnKind = 'bool' | 'json' | 'array';

export type QueueTable = {
  columns: Record<string, ColumnKind>;
  /** Mirrors are read-only: the factory never writes source text. */
  readOnly?: true;
  /** Primary key, used by INSERT ... ON CONFLICT and by ordered scans. */
  primaryKey: string;
};

export const QUEUE_TABLES: Record<string, QueueTable> = {
  video_generation_requests: {
    primaryKey: 'id',
    columns: { content: 'json', has_script: 'bool' },
  },
  social_publish_queue: {
    primaryKey: 'id',
    columns: { target_platforms: 'array', metadata: 'json' },
  },
  videos: {
    primaryKey: 'id',
    columns: { published: 'bool', metadata: 'json' },
  },
  content_publish_queue: {
    primaryKey: 'id',
    columns: {  },
  },
  video_publish_slots: {
    primaryKey: 'id',
    columns: { days_of_week: 'array', platforms: 'array', enabled: 'bool' },
  },
  video_publish_slot_versions: {
    primaryKey: 'id',
    columns: { days_of_week: 'array', platforms: 'array', enabled: 'bool' },
  },
  video_publish_slot_dispatches: {
    primaryKey: 'id',
    columns: {  },
  },
  video_automation_runs: {
    primaryKey: 'id',
    columns: { provider_stats: 'json', metadata: 'json' },
  },
  video_branch_skips: {
    primaryKey: 'id',
    columns: { refused_ids: 'array' },
  },
  admin_settings: {
    primaryKey: 'key',
    columns: { value: 'json' },
  },
  social_platform_credentials: {
    primaryKey: 'platform',
    columns: { is_enabled: 'bool', granted_permissions: 'array' },
  },
  social_platform_profiles: {
    primaryKey: 'platform',
    columns: {  },
  },
  youtube_oauth_credentials: {
    primaryKey: 'provider',
    columns: { granted_scopes: 'array' },
  },
  youtube_sync_state: {
    primaryKey: 'id',
    columns: { playlists: 'json' },
  },
  video_templates: {
    primaryKey: 'id',
    columns: {  },
  },
  video_template_versions: {
    primaryKey: 'id',
    columns: { config: 'json', is_system_seed: 'bool' },
  },
  video_clip_library: {
    primaryKey: 'id',
    columns: { audio_muted: 'bool', tags: 'array', has_burned_text: 'bool' },
  },
  content_cache_version: {
    primaryKey: 'id',
    columns: {  },
  },
  quran_ayahs: {
    primaryKey: 'id',
  readOnly: true,
    columns: { sajda: 'bool' },
  },
  hadiths: {
    primaryKey: 'id',
  readOnly: true,
    columns: { published: 'bool' },
  },
  duas: {
    primaryKey: 'id',
  readOnly: true,
    columns: { published: 'bool', metadata: 'json' },
  },
  // The tables below are here for the 2026-12-21 restriction, not for a D1 cutover.
  //
  // Every write and read in the video worker goes through supabaseServerAdminRequest, so a table
  // outside this map is a call that leaves for /rest/v1 and dies at the gateway with 402
  // exceed_egress_quota. Each of these was reached that way from scripts/run-background-jobs.ts on
  // the video run's own path, and each is a single-table PostgREST shape the translator already
  // covers - no embed, no aggregate, no filter outside eq/in/is/like/cs/jsonb->>.
  //
  // The primary keys and column shapes are read from the live Postgres schema, because the only
  // consumer of `primaryKey` here is INSERT ... ON CONFLICT and the only consumer of `columns` is
  // the array/json conversion on the way in and out.
  quran_surahs: {
    primaryKey: 'id',
    readOnly: true,
    columns: {  },
  },
  video_categories: {
    primaryKey: 'id',
    readOnly: true,
    columns: { published: 'bool', is_active: 'bool' },
  },
  media_assets: {
    primaryKey: 'id',
    columns: { published: 'bool', rights_verified: 'bool', verified_rights: 'bool', metadata: 'json' },
  },
  social_post_insights: {
    primaryKey: 'queue_id',
    readOnly: true,
    columns: { metrics: 'json' },
  },
  admin_audit_events: {
    primaryKey: 'id',
    columns: { metadata: 'json' },
  },
  admin_queue_alert_deliveries: {
    primaryKey: 'alert_key',
    columns: { webhook_sent: 'bool', email_sent: 'bool', payload: 'json' },
  },
  articles: {
    primaryKey: 'id',
    columns: { published: 'bool', featured: 'bool', metadata: 'json', tags: 'array' },
  },
  stories: {
    primaryKey: 'id',
    columns: { published: 'bool', is_approved: 'bool', metadata: 'json' },
  },
  // The slot scheduler's two type-scoped reads, added with it on 2026-12-23 for the same reason as
  // the block above: the tick reads them, and a table outside this map leaves for /rest/v1 and dies
  // at the gateway with 402. They are small single-table shapes - a select, an eq on a boolean, no
  // embed - so the translator covers them as they stand.
  //
  // studio_publish_slots.time_local is a `time` and stays a string ('HH:MM:SS'), which is the shape
  // minuteOfLocalTime() parses; studio_type_settings.type_slug is the primary key because it is one
  // row per type.
  studio_publish_slots: {
    primaryKey: 'id',
    columns: { platforms: 'array', active: 'bool' },
  },
  studio_type_settings: {
    primaryKey: 'type_slug',
    columns: { active: 'bool', platforms: 'array' },
  },
};

export const READ_ONLY_TABLES: ReadonlySet<string> = new Set(Object.entries(QUEUE_TABLES).filter(([, t]) => t.readOnly).map(([name]) => name));

