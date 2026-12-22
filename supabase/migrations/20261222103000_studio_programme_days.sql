-- The types a Cairo day makes, when the owner has swapped one of them.
--
-- A day is four films: the batch stops at the number of publish moments both schedules can express, so the
-- programme's four positions are the day. A type with its own publish time moves its film to that time; a type
-- the programme does not reach has nothing to move, and setting a time on it would do nothing at all.
--
-- This table is the answer to that: one row per day that names which four types make it. The owner picks which
-- type gives way, so no rule is invented here and the count cannot change - one out, one in, four either way.
-- No row for a day means the default four, which is exactly today's behaviour.
--
-- The list is stored rather than derived because it is a decision: two days with the same stored list are two
-- days the owner decided the same thing, and a derivation from the times would change the day silently when a
-- time is edited.
CREATE TABLE IF NOT EXISTS public.studio_programme_days (
  day date PRIMARY KEY,
  -- Four slugs, in publish order. The check is a bound rather than the exact number: the schedule can express
  -- more than four once video_publish_slots holds more, and a hard-coded 4 here would be the constant this
  -- table exists to avoid. The worker refuses a list whose length does not match the day it can express.
  type_slugs text[] NOT NULL CHECK (array_length(type_slugs, 1) BETWEEN 1 AND 6),
  note text,
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.studio_programme_days ENABLE ROW LEVEL SECURITY;

-- The rows are read and written by the worker and the admin route through the service role only. Nobody
-- signed in as a browser user needs this table, so it is not granted to them.
REVOKE ALL PRIVILEGES ON public.studio_programme_days FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.studio_programme_days TO service_role;

-- updated_at is maintained by the database for the same reason it is on studio_type_settings: a person with
-- the SQL editor is a writer too, and a row whose updated_at is a lie is a row the screen reports wrongly.
CREATE OR REPLACE FUNCTION public.studio_programme_days_touch()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END
$$;

DROP TRIGGER IF EXISTS studio_programme_days_touch ON public.studio_programme_days;
CREATE TRIGGER studio_programme_days_touch
  BEFORE UPDATE ON public.studio_programme_days
  FOR EACH ROW
  EXECUTE FUNCTION public.studio_programme_days_touch();

COMMENT ON TABLE public.studio_programme_days IS
  'Which video types make a Cairo day, when the owner has swapped one of the four. No row means the default four.';
COMMENT ON COLUMN public.studio_programme_days.type_slugs IS
  'Type slugs in publish order. The worker falls back to the default four if this length does not match the day it can express.';
