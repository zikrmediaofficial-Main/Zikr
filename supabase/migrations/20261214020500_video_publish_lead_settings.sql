-- Four more editable video settings, for the derived generation lead.
--
-- The lead is a sum of terms: render p90 x videos per slot, one automatic repair (the retry wait plus
-- the retry's own render), and a decision margin. Each term is a setting so the screen can show the
-- arithmetic and every change writes a version row with the reason typed by whoever made it.
--
-- The value check on admin_setting_versions is replaced rather than extended in place: a check
-- constraint cannot be altered, and the original migration is already applied.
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
      WHEN setting_key = 'video_automation_daily_target' THEN
        CASE WHEN jsonb_typeof(value) = 'number' THEN
          (value #>> '{}')::numeric BETWEEN 1 AND 24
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

-- A baseline row per new setting, so the history panel has a first entry to show and a rollback target.
INSERT INTO public.admin_setting_versions (setting_key, value, operation, actor_user_id)
SELECT seed.setting_key, seed.value, 'baseline', NULL
FROM (VALUES
  ('video_automation_render_p90_seconds', '78'::jsonb),
  ('video_automation_repair_delay_minutes', '11'::jsonb),
  ('video_automation_lead_margin_minutes', '10'::jsonb),
  ('video_automation_first_slot_overnight', 'true'::jsonb)
) AS seed(setting_key, value)
WHERE NOT EXISTS (
  SELECT 1 FROM public.admin_setting_versions existing
  WHERE existing.setting_key = seed.setting_key AND existing.operation = 'baseline'
);

COMMIT;
