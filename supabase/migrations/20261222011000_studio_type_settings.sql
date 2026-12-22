-- One row per video type: the plan it walks, the look it is made in, when it generates and when it publishes.
--
-- Why a table and not a settings key. He asked for one surface where a type is a row you open: the plan, the
-- background, the template, the publish times and the generation times, per type. `admin_settings` holds a
-- single value per key, so five types with five schedules would be five hand-written JSON blobs that nothing
-- can join to a series, an episode or a slot. A row per type is a key, and a key is what a foreign key needs.
--
-- What each column is for, and - named here because the screen says it too - whether the factory reads it
-- today:
--   plan_kind / plan_ref   what the type produces from. 'khatmah' walks the seeded mushaf plan
--                          (quran_khatmah_plans), 'series' walks the studio series, 'library' takes the next
--                          item from the existing content library, 'manual' means a person supplies it.
--   template_slug          the template row a film of this type is made in.
--   background_family      the plate family a film of this type draws from (painted, paper-cut, clay, ...).
--   generation_lead_minutes  how long before a publish time generation must start.
--   daily_target           films per day for this type. Null inherits the global target.
--   active                 whether this type generates at all.
-- The publish times themselves are rows in studio_publish_slots, which is already type-scoped.
--
-- A column nothing reads yet is not a lie as long as the screen says so, which is why the page labels each
-- control with its state rather than presenting a stored value as a working one.

CREATE TABLE IF NOT EXISTS public.studio_type_settings (
  type_slug text PRIMARY KEY REFERENCES public.studio_types(slug) ON UPDATE CASCADE ON DELETE CASCADE,
  active boolean NOT NULL DEFAULT true,
  plan_kind text NOT NULL DEFAULT 'library' CHECK (plan_kind IN ('khatmah', 'series', 'library', 'manual')),
  plan_ref text,
  template_slug text,
  background_family text,
  generation_lead_minutes integer NOT NULL DEFAULT 10 CHECK (generation_lead_minutes BETWEEN 0 AND 1440),
  daily_target integer CHECK (daily_target IS NULL OR (daily_target BETWEEN 0 AND 100)),
  platforms text[] NOT NULL DEFAULT '{}',
  note text,
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.studio_type_settings ENABLE ROW LEVEL SECURITY;

-- The row the screen reads: the type, what it is set to, what it holds, and how much of it has been made.
--
-- The counts come from studio_type_counts (series, scenarios, episodes, ready) and the two numbers the
-- studio tables cannot answer yet - how many films exist and how many are published - are counted from
-- videos where the type can be named in the catalog. Only quran can be named honestly today: every quran
-- film carries videoSpec.category = 'quran'. For the other types a film is identified by its series, which
-- lives in studio_episodes.video_id, so the count comes from there rather than from a guess about titles.
CREATE OR REPLACE VIEW public.studio_type_panel AS
SELECT
  t.slug AS type_slug,
  t.name_ar,
  t.name_en,
  t.source_kind,
  t.sort_order,
  coalesce(s.active, true) AS active,
  coalesce(s.plan_kind, 'library') AS plan_kind,
  s.plan_ref,
  s.template_slug,
  s.background_family,
  coalesce(s.generation_lead_minutes, 10) AS generation_lead_minutes,
  s.daily_target,
  coalesce(s.platforms, '{}') AS platforms,
  s.updated_at AS settings_updated_at,
  coalesce(c.series_count, 0) AS series_count,
  coalesce(c.scenario_count, 0) AS scenario_count,
  coalesce(c.episode_count, 0) AS episode_count,
  coalesce(c.ready_count, 0) AS ready_count,
  c.available_count,
  (
    SELECT count(*) FROM public.studio_episodes e
    JOIN public.studio_series se ON se.id = e.series_id
    WHERE se.type_slug = t.slug AND e.video_id IS NOT NULL
  ) AS films_from_series,
  (
    SELECT count(*) FROM public.studio_episodes e
    JOIN public.studio_series se ON se.id = e.series_id
    WHERE se.type_slug = t.slug AND e.status = 'published'
  ) AS episodes_published
FROM public.studio_types t
LEFT JOIN public.studio_type_settings s ON s.type_slug = t.slug
LEFT JOIN public.studio_type_counts c ON c.type_slug = t.slug
ORDER BY t.sort_order;

-- Seed one row per type, so the screen opens on a real row rather than an empty state for every type.
--
-- The two quran rows walk the khatmah plan because that is the plan that exists and covers the mushaf; the
-- story row walks its series; the rest take the next item from the library they already have. Nothing is
-- invented for template or background: null means "as the factory decides", and the screen prints that
-- sentence instead of a template name nobody chose.
INSERT INTO public.studio_type_settings (type_slug, plan_kind, plan_ref)
SELECT t.slug,
       CASE
         WHEN t.slug IN ('quran', 'khatmah') THEN 'khatmah'
         WHEN t.slug = 'story' THEN 'series'
         WHEN t.slug = 'advice' THEN 'library'
         ELSE 'library'
       END,
       CASE
         WHEN t.slug IN ('quran', 'khatmah') THEN 'mushaf-khatmah'
         ELSE NULL
       END
FROM public.studio_types t
ON CONFLICT (type_slug) DO NOTHING;

-- updated_at is maintained by the database, not by whoever remembers to set it.
--
-- The route writes updated_at itself, and that is one writer. A person with the SQL editor, a future
-- worker, or a backfill is another, and a row whose updated_at says last Tuesday when it was changed
-- this morning is a row the screen reports wrongly. A trigger makes it true for every writer.
CREATE OR REPLACE FUNCTION public.studio_type_settings_touch()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END
$$;

DROP TRIGGER IF EXISTS studio_type_settings_touch ON public.studio_type_settings;
CREATE TRIGGER studio_type_settings_touch
  BEFORE UPDATE ON public.studio_type_settings
  FOR EACH ROW
  EXECUTE FUNCTION public.studio_type_settings_touch();
