-- Scene capture: every generated clip is kept as a reusable scene instead of being cut into one
-- render and dropped. Additive and nullable only, except the two flags that must never be null.
--
-- Mood and topic are closed vocabularies rather than free text: tags that drift make matching rot
-- within a month, and a scene reused in the wrong place is worse than a new one.
alter table public.video_clip_library
  add column if not exists origin text not null default 'manual' check (origin in ('manual', 'generated')),
  add column if not exists mood text check (mood is null or mood in ('calm', 'reflective', 'hopeful', 'solemn', 'warm', 'dramatic')),
  add column if not exists topic text check (topic is null or topic in ('quran', 'hadith', 'dua', 'adhkar', 'story', 'kids', 'general')),
  add column if not exists has_burned_text boolean not null default false,
  -- The theme the request asked the generator for (oasis-dawn, manuscript-library, ...), not a
  -- guess made from the pixels. This is the tag a later composition matches on.
  add column if not exists visual_theme text,
  add column if not exists content_hash text,
  -- The request that first produced the scene. On delete set null: deleting that video must not
  -- delete a scene that other videos can still use.
  add column if not exists source_request_id uuid references public.video_generation_requests(id) on delete set null;

-- The same scene regenerated twice must not become two rows.
create unique index if not exists video_clip_library_content_hash_uidx
  on public.video_clip_library (content_hash)
  where content_hash is not null;

-- Selection reads generated scenes by topic and register before it generates anything.
create index if not exists video_clip_library_scene_pick_idx
  on public.video_clip_library (status, origin, topic, mood, times_used)
  where status = 'approved';

-- The shelf is read by theme, so theme is the second half of that index rather than a scan.
create index if not exists video_clip_library_scene_theme_idx
  on public.video_clip_library (status, origin, visual_theme, times_used)
  where status = 'approved' and origin = 'generated';
