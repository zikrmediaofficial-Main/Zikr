-- The studio library: series, scenarios, episodes, ideas, characters, slots, stats.
--
-- Today a "series" is a free-text key inside videos.metadata, used by 11 of 116 catalog rows (105
-- carry none), and one of those stores a JSON object in the text field. The seven video types are
-- code paths in scripts/jobs/template-video-automation.ts, so adding one needs a deploy. Nothing
-- here is a rewrite: these are new tables, and the only existing rows touched are the eleven the
-- backfill reads.
--
-- Two keys carry the design:
--   * studio_episodes points at BOTH the generation request and the catalog row. That is what stops
--     a registry and a video library from drifting: one row says which episode this is, what
--     rendered it, and where it is published.
--   * studio_episodes.scenario_id makes the scenario the unit of work, not the render: an episode is
--     a scenario plus a render, so a scenario can be edited into a new version and re-run without
--     touching the old render.
--
-- Every row is data. A new type, series, character, idea, scenario, slot or episode is an INSERT.

CREATE TABLE IF NOT EXISTS public.studio_types (
  slug text PRIMARY KEY,
  name_ar text NOT NULL,
  name_en text NOT NULL,
  active boolean NOT NULL DEFAULT true,
  default_platforms text[] NOT NULL DEFAULT '{}',
  sort_order integer NOT NULL DEFAULT 100,
  spec_schema jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.studio_characters (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  name_ar text NOT NULL,
  sheet_md text,
  reference_media jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.studio_series (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  type_slug text NOT NULL REFERENCES public.studio_types(slug) ON UPDATE CASCADE,
  slug text NOT NULL UNIQUE,
  name_ar text NOT NULL,
  name_en text,
  description text,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'complete')),
  -- Content type, not audience: everything is for a general audience, children's stories included.
  -- A story sits beside a documentary on the same shelf and the viewer chooses.
  format text CHECK (format IN ('story', 'programme', 'documentary', 'clip', 'film')),
  episodes_planned integer,
  cadence text,
  default_platforms text[] NOT NULL DEFAULT '{}',
  character_ids uuid[] NOT NULL DEFAULT '{}',
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.studio_ideas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  type_slug text NOT NULL REFERENCES public.studio_types(slug) ON UPDATE CASCADE,
  title text NOT NULL,
  body text,
  source text,
  status text NOT NULL DEFAULT 'idea' CHECK (status IN ('idea', 'promoted', 'dropped')),
  promoted_series_id uuid REFERENCES public.studio_series(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.studio_scenarios (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  series_id uuid REFERENCES public.studio_series(id) ON DELETE CASCADE,
  type_slug text NOT NULL REFERENCES public.studio_types(slug) ON UPDATE CASCADE,
  part_number integer NOT NULL DEFAULT 1,
  episode_number integer,
  title text NOT NULL,
  scenario_body text NOT NULL,
  spec jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'approved', 'used', 'retired')),
  version integer NOT NULL DEFAULT 1,
  source text NOT NULL DEFAULT 'human',
  approved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- One scenario version per episode. A new version is a new row, so an episode keeps the scenario
-- it was rendered from while a newer one waits.
CREATE UNIQUE INDEX IF NOT EXISTS studio_scenarios_episode_version
  ON public.studio_scenarios (series_id, part_number, episode_number, version)
  WHERE series_id IS NOT NULL AND episode_number IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.studio_episodes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  series_id uuid NOT NULL REFERENCES public.studio_series(id) ON DELETE CASCADE,
  scenario_id uuid REFERENCES public.studio_scenarios(id) ON DELETE SET NULL,
  -- A series runs in parts. The part is explicit on every episode, never implied: an implied part
  -- is how episode 13 of part one gets generated when the writer meant part two episode one.
  part_number integer NOT NULL DEFAULT 1,
  episode_number integer NOT NULL,
  status text NOT NULL DEFAULT 'scenario_ready'
    CHECK (status IN ('scenario_ready', 'queued', 'generating', 'ready', 'published', 'failed')),
  request_id uuid REFERENCES public.video_generation_requests(id) ON DELETE SET NULL,
  video_id uuid REFERENCES public.videos(id) ON DELETE SET NULL,
  caption_standard_version integer,
  render_attempts integer NOT NULL DEFAULT 0,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- The idempotency of "next episode": two presses insert the same key, one wins, and the handler
-- returns the row that exists. No lock, nothing to deadlock, and it self-heals.
CREATE UNIQUE INDEX IF NOT EXISTS studio_episodes_series_part_number
  ON public.studio_episodes (series_id, part_number, episode_number);

CREATE TABLE IF NOT EXISTS public.studio_publish_slots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  type_slug text REFERENCES public.studio_types(slug) ON UPDATE CASCADE,
  weekday smallint NOT NULL CHECK (weekday BETWEEN 0 AND 6),
  time_local time NOT NULL,
  timezone text NOT NULL DEFAULT 'Africa/Cairo',
  platforms text[] NOT NULL DEFAULT '{}',
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.studio_stats (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  platform text NOT NULL CHECK (platform IN ('youtube', 'facebook', 'tiktok', 'instagram')),
  platform_post_id text NOT NULL,
  video_id uuid REFERENCES public.videos(id) ON DELETE SET NULL,
  captured_at timestamptz NOT NULL DEFAULT now(),
  metrics jsonb NOT NULL DEFAULT '{}'::jsonb,
  availability jsonb NOT NULL DEFAULT '{}'::jsonb,
  source text NOT NULL DEFAULT 'api' CHECK (source IN ('api', 'manual')),
  error text
);

CREATE UNIQUE INDEX IF NOT EXISTS studio_stats_daily
  ON public.studio_stats (platform, platform_post_id, (date(captured_at AT TIME ZONE 'Africa/Cairo')));

CREATE INDEX IF NOT EXISTS studio_episodes_status ON public.studio_episodes (status);
CREATE INDEX IF NOT EXISTS studio_scenarios_series ON public.studio_scenarios (series_id, episode_number);

-- The studio is an admin surface: the service role writes, and nothing here is public. RLS on with
-- no policy means anon and authenticated read nothing, which is what a control panel needs.
ALTER TABLE public.studio_types ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.studio_characters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.studio_series ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.studio_ideas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.studio_scenarios ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.studio_episodes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.studio_publish_slots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.studio_stats ENABLE ROW LEVEL SECURITY;

INSERT INTO public.studio_types (slug, name_ar, name_en, sort_order) VALUES
  ('quran', 'القرآن', 'Quran', 10),
  ('adhkar', 'الأذكار', 'Adhkar', 20),
  ('dua', 'الدعاء', 'Dua', 30),
  ('hadith', 'الحديث', 'Hadith', 40),
  ('story', 'القصص', 'Story', 50),
  ('promo', 'الترويج', 'Promo', 70)
ON CONFLICT (slug) DO NOTHING;

-- A character is not usable in a talking scene until its speech shapes exist. That is a fact the
-- table carries, not something people remember: a film generated with a character who has no
-- speech shapes produces a silent figure in a talking scene, and the failure is found in the edit
-- rather than at the point of the mistake.
--
-- The state has three values, not two, because a cat that does not talk is complete, not missing:
--   present        the asset exists
--   missing        the asset is required and has not been made yet
--   not_applicable the asset is deliberately absent for this character
CREATE TABLE IF NOT EXISTS public.studio_character_assets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  character_id uuid NOT NULL REFERENCES public.studio_characters(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('turnaround', 'expressions', 'poses', 'speech_shapes', 'blink', 'head_turn', 'behaviour_states')),
  state text NOT NULL DEFAULT 'missing' CHECK (state IN ('present', 'missing', 'not_applicable')),
  asset_url text,
  note text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS studio_character_assets_kind
  ON public.studio_character_assets (character_id, kind);

ALTER TABLE public.studio_character_assets ENABLE ROW LEVEL SECURITY;

-- "4 of 6" without counting a deliberate absence as a gap, and the one flag a generate action needs.
CREATE OR REPLACE VIEW public.studio_character_readiness AS
SELECT
  c.id AS character_id,
  c.slug,
  c.name_ar,
  count(*) FILTER (WHERE a.state = 'present') AS present_count,
  count(*) FILTER (WHERE a.state <> 'not_applicable') AS required_count,
  bool_or(a.kind = 'speech_shapes' AND a.state = 'not_applicable') AS never_speaks,
  coalesce(bool_or(a.kind = 'speech_shapes' AND a.state = 'present'), false) AS can_speak,
  coalesce(bool_and(a.state <> 'missing'), false) AS complete
FROM public.studio_characters c
LEFT JOIN public.studio_character_assets a ON a.character_id = c.id
GROUP BY c.id, c.slug, c.name_ar;

-- Two more types the studio names, and both are real: ختمة exists as a generator in
-- scripts/jobs/template-video-automation.ts (the quran-khatmah series program), and نصائح exists
-- only as a segment inside a film template ("advice" in hook/advice/story/reflection/closing), so
-- it is a type with no generator behind it yet. The library shows the count rather than omitting a
-- type that has nothing in it.
INSERT INTO public.studio_types (slug, name_ar, name_en, sort_order) VALUES
  ('khatmah', 'ختمة', 'Khatmah', 15),
  ('advice', 'نصائح', 'Advice', 45)
ON CONFLICT (slug) DO NOTHING;

-- Every episode declares its characters, and there is no half state: either it has characters and
-- all of them are complete, or it has none. A film generated with a character who cannot speak
-- produces a silent figure in a talking scene, and that is found in the edit rather than at the
-- mistake, so the generate action refuses an incomplete cast by name.
ALTER TABLE public.studio_episodes ADD COLUMN IF NOT EXISTS character_ids uuid[] NOT NULL DEFAULT '{}';

-- A type needs to say where its episodes come from, because not every type generates.
--   generated  a generator produces the episode from its scenario (quran, khatmah, adhkar, dua, hadith, story, promo)
--   assembled  the episode is cut out of a finished film - نصائح is the advice beat of every film,
--              cut out as its own short clip that points at the film. No second pipeline, and it
--              feeds the requirement that every film over a minute also ships as clips.
--   manual     a person supplies the file
-- The counts view reports available_count only for generated types: for an assembled type the
-- inventory of cuttable beats has no table yet, so it reports null rather than a number nobody read.
ALTER TABLE public.studio_types ADD COLUMN IF NOT EXISTS source_kind text NOT NULL DEFAULT 'generated'
  CHECK (source_kind IN ('generated', 'assembled', 'manual'));

UPDATE public.studio_types SET source_kind = 'assembled' WHERE slug = 'advice';

-- The per-type counts the library reads instead of assembling numbers by hand. available_count is
-- reported only for generated types: an assembled type's cuttable inventory has no table yet, and
-- null is the truth where a number nobody read would not be.
-- Created, not dropped-and-recreated: a view that does not exist for a few minutes reads as zero to
-- every reader, and none of them can tell zero from broken. On a fresh replay this file is the only
-- definition; changing an existing view in place needs CREATE OR REPLACE and appended columns only.
CREATE OR REPLACE VIEW public.studio_type_counts AS
SELECT
  t.slug AS type_slug,
  t.name_ar,
  t.source_kind,
  (SELECT count(*) FROM public.studio_series s WHERE s.type_slug = t.slug) AS series_count,
  (SELECT count(*) FROM public.studio_scenarios sc WHERE sc.type_slug = t.slug) AS scenario_count,
  (SELECT count(*) FROM public.studio_episodes e JOIN public.studio_series s2 ON s2.id = e.series_id WHERE s2.type_slug = t.slug) AS episode_count,
  (SELECT count(*) FROM public.studio_episodes e JOIN public.studio_series s3 ON s3.id = e.series_id WHERE s3.type_slug = t.slug AND e.status IN ('ready', 'published')) AS ready_count,
  CASE WHEN t.source_kind = 'generated'
       THEN (SELECT count(*) FROM public.studio_scenarios sc2 WHERE sc2.type_slug = t.slug AND sc2.status = 'approved')
       ELSE NULL END AS available_count
FROM public.studio_types t
ORDER BY t.sort_order;

CREATE OR REPLACE VIEW public.studio_episode_readiness AS
SELECT
  e.id AS episode_id,
  e.series_id,
  e.part_number,
  e.episode_number,
  coalesce(array_length(e.character_ids, 1), 0) AS character_count,
  CASE WHEN coalesce(array_length(e.character_ids, 1), 0) = 0 THEN true
       ELSE coalesce(bool_and(r.complete), false) END AS characters_complete,
  array_agg(c.name_ar) FILTER (WHERE r.complete IS FALSE) AS incomplete_names
FROM public.studio_episodes e
LEFT JOIN unnest(e.character_ids) AS cid ON true
LEFT JOIN public.studio_characters c ON c.id = cid
LEFT JOIN public.studio_character_readiness r ON r.character_id = cid
GROUP BY e.id, e.series_id, e.part_number, e.episode_number, e.character_ids;

