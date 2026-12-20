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
};

export const READ_ONLY_TABLES: ReadonlySet<string> = new Set(Object.entries(QUEUE_TABLES).filter(([, t]) => t.readOnly).map(([name]) => name));

