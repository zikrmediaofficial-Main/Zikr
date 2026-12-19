-- The pacing target gets a place in the settings value check.
--
-- video_automation_pacing_target is new (2026-12-19): the "due by now" check used the daily target
-- for pacing, so a quota of 20 asked for twenty films across a day the publish schedule can express
-- four slots in. The registry defines the key and its default of 4; this check is the guard against
-- garbage, so it accepts 1..50 whole numbers and refuses anything else, the same shape the daily
-- target uses. Without this row the save looks like it worked and the database refuses the version
-- row, which is the failure mode 20261214021000 was written to end.
BEGIN;

ALTER TABLE public.admin_setting_versions
  DROP CONSTRAINT IF EXISTS admin_setting_versions_value_check;

ALTER TABLE public.admin_setting_versions
  ADD CONSTRAINT admin_setting_versions_value_check CHECK (
    CASE
      WHEN setting_key IN (
        'require_mfa_for_destructive',
        'maintenance_mode',
        'admin_alerts_enabled',
        'video_automation_enabled',
        'video_automation_auto_publish',
        'video_automation_ai_enabled',
        'video_automation_first_slot_overnight'
      ) THEN jsonb_typeof(value) = 'boolean'
      WHEN setting_key = 'search_result_limit' THEN
        CASE WHEN jsonb_typeof(value) = 'number' THEN
          (value #>> '{}')::numeric BETWEEN 10 AND 100
          AND (value #>> '{}')::numeric = trunc((value #>> '{}')::numeric)
        ELSE false END
      WHEN setting_key = 'video_automation_batch_size' THEN
        CASE WHEN jsonb_typeof(value) = 'number' THEN
          (value #>> '{}')::numeric BETWEEN 1 AND 10
          AND (value #>> '{}')::numeric = trunc((value #>> '{}')::numeric)
        ELSE false END
      -- Matches MAX_VIDEO_DAILY_TARGET = 50 in the registry. Was 24 here; the two now agree.
      WHEN setting_key = 'video_automation_daily_target' THEN
        CASE WHEN jsonb_typeof(value) = 'number' THEN
          (value #>> '{}')::numeric BETWEEN 1 AND 50
          AND (value #>> '{}')::numeric = trunc((value #>> '{}')::numeric)
        ELSE false END
      WHEN setting_key = 'video_automation_ai_attempts_per_run' THEN
        CASE WHEN jsonb_typeof(value) = 'number' THEN
          (value #>> '{}')::numeric BETWEEN 0 AND 4
          AND (value #>> '{}')::numeric = trunc((value #>> '{}')::numeric)
        ELSE false END
      WHEN setting_key = 'video_automation_video_seconds' THEN
        CASE WHEN jsonb_typeof(value) = 'number' THEN
          (value #>> '{}')::numeric BETWEEN 10 AND 45
          AND (value #>> '{}')::numeric = trunc((value #>> '{}')::numeric)
        ELSE false END
      WHEN setting_key = 'video_automation_render_p90_seconds' THEN
        CASE WHEN jsonb_typeof(value) = 'number' THEN
          (value #>> '{}')::numeric BETWEEN 30 AND 600
          AND (value #>> '{}')::numeric = trunc((value #>> '{}')::numeric)
        ELSE false END
      WHEN setting_key = 'video_automation_repair_delay_minutes' THEN
        CASE WHEN jsonb_typeof(value) = 'number' THEN
          (value #>> '{}')::numeric BETWEEN 1 AND 60
          AND (value #>> '{}')::numeric = trunc((value #>> '{}')::numeric)
        ELSE false END
      -- The pacing target is a cadence, not a ceiling: 1..50 like the daily target it used to be
      -- confused with, and the registry is where the intended default of 4 lives.
      WHEN setting_key = 'video_automation_pacing_target' THEN
        CASE WHEN jsonb_typeof(value) = 'number' THEN
          (value #>> '{}')::numeric BETWEEN 1 AND 50
          AND (value #>> '{}')::numeric = trunc((value #>> '{}')::numeric)
        ELSE false END
      WHEN setting_key = 'video_automation_lead_margin_minutes' THEN
        CASE WHEN jsonb_typeof(value) = 'number' THEN
          (value #>> '{}')::numeric BETWEEN 0 AND 120
          AND (value #>> '{}')::numeric = trunc((value #>> '{}')::numeric)
        ELSE false END
      ELSE false
    END
  );

COMMIT;
