-- The video pipeline view asks one question of the script: does it exist.
-- It selected the whole jsonb content column for 200 rows to answer that, which is the largest
-- payload per row on the admin panel. Store the answer next to the row instead.
alter table public.video_generation_requests
  add column if not exists has_script boolean
  generated always as (
    content is not null
    and content::text not in ('null', '{}', '[]', '""')
  ) stored;

comment on column public.video_generation_requests.has_script is
  'True when the row carries a script payload. Generated from content so list views never select the script itself.';
