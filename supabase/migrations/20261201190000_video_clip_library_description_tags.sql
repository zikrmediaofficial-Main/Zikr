-- Additive and nullable only: Arabic/English descriptions and tags for library clips.
-- Nothing existing is changed or removed. The worker and admin API do not select these columns,
-- so code keeps working whether or not this migration has been applied.
alter table public.video_clip_library
  add column if not exists description_en text check (description_en is null or char_length(description_en) <= 500),
  add column if not exists description_ar text check (description_ar is null or char_length(description_ar) <= 500),
  add column if not exists tags text[] not null default '{}'::text[] check (cardinality(tags) <= 20);
