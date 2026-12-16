-- One account-owned row for the settings that had no column of their own.
--
-- Everything with an existing home keeps it: profiles (name, locale, wird target,
-- reciter, timezone), prayer_preferences (calculation choices, per-prayer
-- reminders), background_reminder_preferences (dhikr, salawat, Quran reminder,
-- quiet hours), prayer_locations (the one saved location). This table stores only
-- what none of those could hold: per-prayer adhan recordings, the reader's type
-- size and night paper, the zakat reminder, the family settings, the audio
-- choices, the companion's read-aloud mode, and which governorate was picked.

BEGIN;

CREATE TABLE IF NOT EXISTS public.user_preferences (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  settings jsonb NOT NULL DEFAULT '{}'::jsonb,
  schema_version integer NOT NULL DEFAULT 1,
  device_migrated_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.user_preferences ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS user_preferences_select_own ON public.user_preferences;
DROP POLICY IF EXISTS user_preferences_insert_own ON public.user_preferences;
DROP POLICY IF EXISTS user_preferences_update_own ON public.user_preferences;

CREATE POLICY user_preferences_select_own ON public.user_preferences
  FOR SELECT USING ((SELECT auth.uid()) = user_id);
CREATE POLICY user_preferences_insert_own ON public.user_preferences
  FOR INSERT WITH CHECK ((SELECT auth.uid()) = user_id);
CREATE POLICY user_preferences_update_own ON public.user_preferences
  FOR UPDATE USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

REVOKE ALL PRIVILEGES ON TABLE public.user_preferences FROM anon;

CREATE OR REPLACE FUNCTION public.touch_user_preferences_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS user_preferences_updated_at ON public.user_preferences;
CREATE TRIGGER user_preferences_updated_at
  BEFORE UPDATE ON public.user_preferences
  FOR EACH ROW EXECUTE FUNCTION public.touch_user_preferences_updated_at();

COMMENT ON TABLE public.user_preferences IS
  'Settings that had no column of their own: adhan recordings per prayer, reader type size and night paper, zakat reminder, family settings, audio choices, companion read-aloud, chosen governorate.';

COMMIT;
