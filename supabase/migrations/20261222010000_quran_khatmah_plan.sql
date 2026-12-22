-- The khatmah plan: the whole mushaf, in order, as units a film can be made from.
--
-- What this is for. He asked for a complete plan that holds the whole Quran and walks it in order, and for
-- the ability to generate the film for the next passage. A khatmah here is not a schedule of thirty nights;
-- it is a partition of the mushaf into ordered units that together cover every ayah exactly once, plus the
-- state that says which units have been filmed. Thirty nights is one way to walk it, not the plan itself.
--
-- Why a unit is a window and not a page or a juz. The renderer's identity for a quran film is the window
-- (`quran:105:1-5`, src/features/videos/services/quran-verse-span.ts): the card prints it, and the inventory
-- that decides whether a passage was already filmed reads it. A unit that is not a window cannot be matched
-- to a film, and a plan that cannot tell "already filmed" is a plan that re-films what exists.
--
-- The default plan is one unit per surah: 114 units, 6,236 ayahs. A whole chapter is exactly what the
-- bundled CC0 recording recites (bundled-quran-audio.ts), so every unit of that plan is the thing the
-- renderer can already make today. A chapter whose ayah boundaries were measured (QURAN_AYAH_TIMINGS,
-- fourteen chapters) can also be walked at passage granularity; the table allows that as a second plan and
-- the default plan does not do it, because a passage without measured boundaries cannot be cut and this
-- table must not invite one.
--
-- Nothing here changes a row that already exists. These are new tables, new views and one seeded plan.

CREATE TABLE IF NOT EXISTS public.quran_khatmah_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  name_ar text NOT NULL,
  -- 'surah' walks the mushaf one chapter at a time; 'passage' walks it in ayah ranges inside a chapter.
  unit_kind text NOT NULL DEFAULT 'surah' CHECK (unit_kind IN ('surah', 'passage')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'complete')),
  started_on date,
  completed_on date,
  note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.quran_khatmah_units (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id uuid NOT NULL REFERENCES public.quran_khatmah_plans(id) ON DELETE CASCADE,
  -- Position is the order the plan is walked in. It is stored rather than derived from the surah id,
  -- because a passage plan has several units inside one chapter and their order is the ayah order.
  position integer NOT NULL CHECK (position > 0),
  surah_id smallint NOT NULL REFERENCES public.quran_surahs(id),
  from_ayah smallint NOT NULL CHECK (from_ayah >= 1),
  to_ayah smallint NOT NULL CHECK (to_ayah >= 1),
  -- The state of this unit's film. 'awaiting_recording' is a real state and not a failure: most chapters
  -- have no licensed recitation in the checkout yet, and a plan that called that "pending" would promise
  -- a film it cannot make.
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'queued', 'generated', 'published', 'skipped', 'awaiting_recording')),
  request_id uuid REFERENCES public.video_generation_requests(id) ON DELETE SET NULL,
  video_id uuid REFERENCES public.videos(id) ON DELETE SET NULL,
  generated_at timestamptz,
  published_at timestamptz,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT quran_khatmah_units_range CHECK (to_ayah >= from_ayah),
  CONSTRAINT quran_khatmah_units_position UNIQUE (plan_id, position),
  CONSTRAINT quran_khatmah_units_window UNIQUE (plan_id, surah_id, from_ayah, to_ayah)
);

CREATE INDEX IF NOT EXISTS quran_khatmah_units_plan_status
  ON public.quran_khatmah_units (plan_id, status, position);

-- The identity a film of this unit carries, in the same shape the renderer writes: `quran:94:5` for one
-- ayah and `quran:94:5-6` for a range. One function, so the plan, the coverage view and the reader cannot
-- spell the id three ways.
CREATE OR REPLACE FUNCTION public.quran_khatmah_span_id(p_surah integer, p_from integer, p_to integer)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE
    WHEN p_from = p_to THEN 'quran:' || p_surah::text || ':' || p_from::text
    ELSE 'quran:' || p_surah::text || ':' || p_from::text || '-' || p_to::text
  END
$$;

-- Every quran film in the catalog, read as the ayah range it covers.
--
-- The rule is the reader's own (src/features/videos/services/quran-window-identity.ts): an explicit range in
-- the row wins; a row that only says `quran:105:1` and plays the bundled chapter recording is the whole
-- chapter, which is what the rows written before the splitter existed mean. A row that says `quran:110:1-2`
-- and plays the chapter recording is ayahs 1-2, because the row said so - the card and the film have to
-- agree with the row, not with the file's length.
--
-- One ambiguity is inherited and named rather than fixed here: a real single-ayah film of ayah 1 of a
-- bundled chapter writes the same id as a legacy whole-chapter row, so it reads as the whole chapter. The
-- fix belongs in the writer that gives a single ayah its own id, not in a view.
CREATE OR REPLACE VIEW public.quran_film_windows AS
SELECT
  v.id AS video_id,
  v.published,
  v.created_at,
  parsed.surah_id,
  CASE WHEN parsed.whole_chapter_shape AND v.metadata->>'audioUrl' LIKE 'bundled-quran://surah/%'
       THEN 1
       ELSE parsed.from_ayah END AS from_ayah,
  CASE WHEN parsed.whole_chapter_shape AND v.metadata->>'audioUrl' LIKE 'bundled-quran://surah/%'
       THEN s.ayahs_count
       ELSE parsed.to_ayah END AS to_ayah
FROM public.videos v
CROSS JOIN LATERAL (
  SELECT
    parts.surah_id,
    parts.from_ayah,
    coalesce(parts.to_ayah, parts.from_ayah) AS to_ayah,
    (parts.to_ayah IS NULL AND parts.from_ayah = 1) AS whole_chapter_shape
  FROM (
    SELECT
      (regexp_match(v.metadata->'videoSpec'->>'sourceId', '^quran:(\d{1,3}):(\d{1,3})(?:-(\d{1,3}))?$'))[1]::integer AS surah_id,
      (regexp_match(v.metadata->'videoSpec'->>'sourceId', '^quran:(\d{1,3}):(\d{1,3})(?:-(\d{1,3}))?$'))[2]::integer AS from_ayah,
      (regexp_match(v.metadata->'videoSpec'->>'sourceId', '^quran:(\d{1,3}):(\d{1,3})(?:-(\d{1,3}))?$'))[3]::integer AS to_ayah
  ) AS parts
  WHERE parts.surah_id IS NOT NULL
) AS parsed
JOIN public.quran_surahs s ON s.id = parsed.surah_id;

-- Each unit with what has actually been filmed for it, counted in ayahs rather than in films.
--
-- A chapter can be filmed as one film or as several windows (Al-Masad is one whole-chapter film and two
-- passage films in the catalog). Counting films would call a half-filmed chapter covered; counting ayahs
-- covered says how much of the unit exists, and `complete` is the only answer that means "do not film it
-- again".
CREATE OR REPLACE VIEW public.quran_khatmah_unit_state AS
SELECT
  u.id,
  u.plan_id,
  u.position,
  u.surah_id,
  s.name_ar AS surah_name_ar,
  u.from_ayah,
  u.to_ayah,
  (u.to_ayah - u.from_ayah + 1) AS ayah_count,
  s.ayahs_count AS surah_ayah_count,
  (u.from_ayah = 1 AND u.to_ayah = s.ayahs_count) AS whole_chapter,
  public.quran_khatmah_span_id(u.surah_id, u.from_ayah, u.to_ayah) AS span_id,
  u.status,
  u.request_id,
  u.video_id,
  u.generated_at,
  u.published_at,
  u.last_error,
  coalesce(cov.covered_ayahs, 0) AS covered_ayahs,
  coalesce(cov.film_count, 0) AS film_count,
  coalesce(cov.any_published, false) AS covered_published,
  (coalesce(cov.covered_ayahs, 0) >= (u.to_ayah - u.from_ayah + 1)) AS complete
FROM public.quran_khatmah_units u
JOIN public.quran_surahs s ON s.id = u.surah_id
LEFT JOIN LATERAL (
  SELECT
    sum(least(u.to_ayah, w.to_ayah) - greatest(u.from_ayah, w.from_ayah) + 1) AS covered_ayahs,
    count(*) AS film_count,
    bool_or(w.published) AS any_published
  FROM public.quran_film_windows w
  WHERE w.surah_id = u.surah_id
    AND w.to_ayah >= u.from_ayah
    AND w.from_ayah <= u.to_ayah
) AS cov ON true;

-- How far the plan has walked, and which unit is next. One row per plan, so a page can read the state
-- without assembling it from four counts.
CREATE OR REPLACE VIEW public.quran_khatmah_progress AS
SELECT
  p.id AS plan_id,
  p.slug,
  p.name_ar,
  p.status,
  count(u.id) AS units_total,
  count(*) FILTER (WHERE u.status = 'published') AS units_published,
  count(*) FILTER (WHERE u.status = 'generated') AS units_generated,
  count(*) FILTER (WHERE u.status = 'queued') AS units_queued,
  count(*) FILTER (WHERE u.status = 'awaiting_recording') AS units_awaiting_recording,
  count(*) FILTER (WHERE u.status IN ('pending', 'queued', 'awaiting_recording')) AS units_open,
  coalesce(sum(u.to_ayah - u.from_ayah + 1), 0) AS ayahs_total,
  coalesce(sum(u.to_ayah - u.from_ayah + 1) FILTER (WHERE u.status IN ('generated', 'published')), 0) AS ayahs_filmed,
  (
    SELECT s.id FROM public.quran_khatmah_units n JOIN public.quran_surahs s ON s.id = n.surah_id
    WHERE n.plan_id = p.id AND n.status IN ('pending', 'awaiting_recording')
    ORDER BY n.position ASC LIMIT 1
  ) AS next_surah_id,
  (
    SELECT n.from_ayah FROM public.quran_khatmah_units n
    WHERE n.plan_id = p.id AND n.status IN ('pending', 'awaiting_recording')
    ORDER BY n.position ASC LIMIT 1
  ) AS next_from_ayah,
  (
    SELECT n.to_ayah FROM public.quran_khatmah_units n
    WHERE n.plan_id = p.id AND n.status IN ('pending', 'awaiting_recording')
    ORDER BY n.position ASC LIMIT 1
  ) AS next_to_ayah
FROM public.quran_khatmah_plans p
LEFT JOIN public.quran_khatmah_units u ON u.plan_id = p.id
GROUP BY p.id, p.slug, p.name_ar, p.status;

-- The plan is read by the admin surfaces through the service role, and by nobody else. RLS on with no
-- policy is the same rule the studio tables use: a plan of what to film is not public content.
ALTER TABLE public.quran_khatmah_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quran_khatmah_units ENABLE ROW LEVEL SECURITY;

-- The default plan: the whole mushaf, one unit per surah, in mushaf order.
--
-- Seeded from quran_surahs rather than from a list typed here, because that table is the mushaf this
-- application already reads: 114 rows and 6,236 ayahs, measured in production on 22 December 2026. A
-- hardcoded list would be a second copy of the mushaf that can drift from the first.
INSERT INTO public.quran_khatmah_plans (slug, name_ar, unit_kind, status, started_on, note)
VALUES (
  'mushaf-khatmah',
  'الختمة الكاملة — المصحف كله',
  'surah',
  'active',
  DATE '2026-12-22',
  'وحدة لكل سورة، بترتيب المصحف. الوحدة هي ما يستطيع المصنع تصويره اليوم: تلاوة السورة كاملة من المجموعة المرخّصة.'
)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.quran_khatmah_units (plan_id, position, surah_id, from_ayah, to_ayah)
SELECT
  p.id,
  s.id,
  s.id,
  1,
  s.ayahs_count
FROM public.quran_khatmah_plans p
JOIN public.quran_surahs s ON true
WHERE p.slug = 'mushaf-khatmah'
ON CONFLICT (plan_id, position) DO NOTHING;

-- A plan that does not cover the mushaf is not a khatmah, so the file refuses to finish quietly on a
-- database where the mushaf table disagrees with it. Guarded on the surah table having rows at all, because
-- this chain is replayed on an empty database where quran_surahs exists and holds nothing yet.
DO $$
DECLARE
  surah_count integer;
  ayah_total integer;
  unit_count integer;
  unit_total integer;
BEGIN
  SELECT count(*), coalesce(sum(ayahs_count), 0) INTO surah_count, ayah_total FROM public.quran_surahs;
  IF surah_count = 0 THEN
    RETURN;
  END IF;
  SELECT count(*), coalesce(sum(to_ayah - from_ayah + 1), 0) INTO unit_count, unit_total
  FROM public.quran_khatmah_units u
  JOIN public.quran_khatmah_plans p ON p.id = u.plan_id
  WHERE p.slug = 'mushaf-khatmah';
  IF surah_count <> 114 OR ayah_total <> 6236 THEN
    RAISE EXCEPTION 'the mushaf table is not the mushaf: % surahs and % ayahs', surah_count, ayah_total;
  END IF;
  IF unit_count <> surah_count OR unit_total <> ayah_total THEN
    RAISE EXCEPTION 'the khatmah plan does not cover the mushaf: % units / % ayahs against % / %',
      unit_count, unit_total, surah_count, ayah_total;
  END IF;
END
$$;
