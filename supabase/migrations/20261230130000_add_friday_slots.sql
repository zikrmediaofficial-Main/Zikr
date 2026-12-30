-- Friday's 11:30 and 13:30, as minutes the scheduler and the grid both name.
--
-- Both times published films before today, from an array inside the worker that nothing else knew
-- about: the scheduler never dispatched them, the control centre never showed them, and the grid could
-- not name them. Moving the autonomous run onto the grid without naming them here would have dropped
-- two Friday films a week - a silent cut in what the channel publishes, made in the name of tidiness.
--
-- The families are the week's two thinnest. On Friday the grid already carries adhkar at 06:30, quran
-- at 08:00, kids at 16:00, dua at 18:00 and quran at 20:00; hadith is the family the week is shortest
-- of and dua the next, so 11:30 makes hadith and 13:30 makes dua. 11:30 is the morning people are
-- gathering for the prayer and 13:30 is right after it, which is when a Friday dua is actually made.
--
-- Both rows already exist: they were seeded 2026-12-17 as Friday programme hours from the worker's own
-- list. So this file's work is not to insert them but to make them part of the grid that the code now
-- reads, and to assert that the table and the grid agree about every minute - including that no row
-- sits at a minute the grid does not name, which is the check the previous migration could not make
-- because the grid was not yet complete there.
--
-- It is written the same way as that one: state the grid, correct what disagrees, record each change,
-- then read the table back row by row. The correction is a no-op today, which is the point - the file
-- states the property rather than the incident, so the next row to drift is caught by the same code.
--
-- proof: public.video_publish_slots >= 7 where (minute_of_day, days_of_week) in ((390,'{0,1,2,3,4,5,6}'::smallint[]),(480,'{0,1,2,3,4,5,6}'::smallint[]),(690,'{5}'::smallint[]),(810,'{5}'::smallint[]),(960,'{0,1,2,3,4,5,6}'::smallint[]),(1080,'{0,1,2,3,4,5,6}'::smallint[]),(1200,'{0,1,2,3,4,5,6}'::smallint[]))

create temporary table video_grid_slot_days (
  minute_of_day smallint primary key,
  days_of_week smallint[] not null
) on commit drop;

insert into video_grid_slot_days (minute_of_day, days_of_week) values
  (390,  '{0,1,2,3,4,5,6}'),  -- 06:30 adhkar, every day
  (480,  '{0,1,2,3,4,5,6}'),  -- 08:00 quran, every day
  (690,  '{5}'),              -- 11:30 hadith, Friday only
  (810,  '{5}'),              -- 13:30 dua, Friday only
  (960,  '{0,1,2,3,4,5,6}'),  -- 16:00 kids, every day
  (1080, '{0,1,2,3,4,5,6}'),  -- 18:00 hadith / story / dua, which together are every day
  (1200, '{0,1,2,3,4,5,6}');  -- 20:00 dua / story / quran, which together are every day

insert into public.video_publish_slot_versions
  (slot_id, operation, minute_of_day, days_of_week, platforms, enabled, reason)
select slot.id, 'update', grid.minute_of_day, grid.days_of_week, slot.platforms, slot.enabled,
       'الجدول يحدد أيام كل دقيقة: كانت ' || slot.days_of_week::text || ' وصارت ' || grid.days_of_week::text
from public.video_publish_slots slot
join video_grid_slot_days grid on grid.minute_of_day = slot.minute_of_day
where slot.days_of_week <> grid.days_of_week;

update public.video_publish_slots slot
set days_of_week = grid.days_of_week, updated_at = now()
from video_grid_slot_days grid
where grid.minute_of_day = slot.minute_of_day
  and slot.days_of_week <> grid.days_of_week;

insert into public.video_publish_slots (minute_of_day, days_of_week, platforms, enabled)
select grid.minute_of_day, grid.days_of_week, '{site,youtube,facebook}'::text[], true
from video_grid_slot_days grid
where not exists (
  select 1 from public.video_publish_slots slot where slot.minute_of_day = grid.minute_of_day
);

insert into public.video_publish_slot_versions
  (slot_id, operation, minute_of_day, days_of_week, platforms, enabled, reason)
select slot.id, 'insert', slot.minute_of_day, slot.days_of_week, slot.platforms, slot.enabled,
       'فتحة الجمعة ' || (slot.minute_of_day / 60) || ':' || lpad((slot.minute_of_day % 60)::text, 2, '0')
         || ' - كانت في مصفوفة داخل العامل ولا يعرفها الجدول، فصارت صفًا يراه المجدول ولوحة التحكم'
from public.video_publish_slots slot
join video_grid_slot_days grid on grid.minute_of_day = slot.minute_of_day
where not exists (
  select 1 from public.video_publish_slot_versions version where version.slot_id = slot.id
);

do $$
declare
  missing text;
  mismatched text;
  unlisted text;
begin
  select string_agg(grid.minute_of_day::text, ', ')
    into missing
  from video_grid_slot_days grid
  where not exists (
    select 1 from public.video_publish_slots slot where slot.minute_of_day = grid.minute_of_day
  );
  if missing is not null then
    raise exception 'the grid names minutes that have no slot row: %', missing;
  end if;

  select string_agg(
           format('%s has %s where the grid says %s', slot.minute_of_day, slot.days_of_week, grid.days_of_week),
           '; '
         )
    into mismatched
  from public.video_publish_slots slot
  join video_grid_slot_days grid on grid.minute_of_day = slot.minute_of_day
  where slot.days_of_week <> grid.days_of_week;
  if mismatched is not null then
    raise exception 'video_publish_slots disagrees with the grid: %', mismatched;
  end if;

  -- The grid is complete from here, so a slot row it does not name is drift: something dispatches at a
  -- minute nothing can describe the family of.
  select string_agg(slot.minute_of_day::text, ', ')
    into unlisted
  from public.video_publish_slots slot
  where not exists (
    select 1 from video_grid_slot_days grid where grid.minute_of_day = slot.minute_of_day
  );
  if unlisted is not null then
    raise exception 'video_publish_slots holds minutes the grid does not name: %', unlisted;
  end if;

  raise notice 'every slot row carries the grid''s own days, and the grid names every row';
end $$;
