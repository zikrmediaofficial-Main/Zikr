-- The grid decides which family publishes at which minute, and on which days. The slots table is what
-- the scheduler dispatches from. For 16:00 the two disagreed, and this file is what makes them agree.
--
-- WHAT THIS FILE USED TO DO, so the next reader recognises the shape. It inserted a row at 960 only
-- when no row at 960 existed, then asserted that a row at 960 existed. A row at 960 did exist - seeded
-- on 2026-12-17 as a Friday-only programme hour from the worker's own Friday list - so the insert wrote
-- nothing, and the assertion passed on a fact the file had not produced. The apply would have gone
-- green while leaving kids publishing at 16:00 on Fridays only, while the autonomous run, which reads
-- the grid directly, published it seven days a week. A check that reports success on something it did
-- not measure - the same family as a panel that says zero for a value it never read.
--
-- WHAT THIS FILE DOES INSTEAD. It states the grid's slot table here, corrects every existing row whose
-- days disagree with it, inserts the rows that are missing, records a version row for each change, and
-- then reads the table back and raises unless every grid minute carries exactly the grid's days. It is
-- written generally rather than for 960, because the next row to drift should be corrected by this
-- file's shape rather than by a rewrite.
--
-- 11:30 and 13:30 are Friday rows that already exist and are not named by this grid yet: they are
-- added to it by the migration that follows, which is also the one that can assert that no row exists
-- at a minute the grid does not name. This file asserts only the minutes it states.
--
-- proof: public.video_publish_slots >= 5 where (minute_of_day, days_of_week) in ((390,'{0,1,2,3,4,5,6}'::smallint[]),(480,'{0,1,2,3,4,5,6}'::smallint[]),(960,'{0,1,2,3,4,5,6}'::smallint[]),(1080,'{0,1,2,3,4,5,6}'::smallint[]),(1200,'{0,1,2,3,4,5,6}'::smallint[]))

create temporary table video_grid_slot_days (
  minute_of_day smallint primary key,
  days_of_week smallint[] not null
) on commit drop;

insert into video_grid_slot_days (minute_of_day, days_of_week) values
  (390,  '{0,1,2,3,4,5,6}'),  -- 06:30 adhkar, every day
  (480,  '{0,1,2,3,4,5,6}'),  -- 08:00 quran, every day
  (960,  '{0,1,2,3,4,5,6}'),  -- 16:00 kids, every day
  (1080, '{0,1,2,3,4,5,6}'),  -- 18:00 hadith / story / dua, which together are every day
  (1200, '{0,1,2,3,4,5,6}');  -- 20:00 dua / story / quran, which together are every day

-- Record the correction before making it, so the ledger says what the row was as well as what it is.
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
       'فتحة 16:00 - الجدول يضع ست عائلات على خمسة أوقات، وهذه هي الدقيقة التي لم تكن لأي عائلة'
from public.video_publish_slots slot
join video_grid_slot_days grid on grid.minute_of_day = slot.minute_of_day
where not exists (
  select 1 from public.video_publish_slot_versions version where version.slot_id = slot.id
);

-- Read back what this left behind, row by row against the grid rather than by counting rows. A count
-- would pass on the state this file was written to fix.
do $$
declare
  missing text;
  mismatched text;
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
    raise exception 'video_publish_slots still disagrees with the grid: %', mismatched;
  end if;

  raise notice 'every grid minute now carries the grid''s own days';
end $$;
