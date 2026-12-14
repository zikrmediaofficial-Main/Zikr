-- The daily video target: one ceiling, in the place that owns the policy.
--
-- Two places state this limit today: the settings registry allows up to 50
-- (MAX_VIDEO_DAILY_TARGET in src/features/videos/config/daily-target.ts), while the value check in
-- 20261125064252_zikr_admin_setting_versions caps the same setting at 24. That disagreement is the
-- worst of the three possible states: the screen accepts 30, the save looks like it worked, and the
-- database refuses the version row - so the setting silently stays at its old value.
--
-- The registry is where the intended limit is expressed and reviewed; this check is a guard against
-- garbage, not a second opinion about policy. So the guard widens to match, and both numbers are
-- named here so the next person does not find 50 in one file and 24 in the other and pick one.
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
      WHEN setting_key = 'video_automation_lead_margin_minutes' THEN
        CASE WHEN jsonb_typeof(value) = 'number' THEN
          (value #>> '{}')::numeric BETWEEN 0 AND 120
          AND (value #>> '{}')::numeric = trunc((value #>> '{}')::numeric)
        ELSE false END
      ELSE false
    END
  );

COMMIT;
