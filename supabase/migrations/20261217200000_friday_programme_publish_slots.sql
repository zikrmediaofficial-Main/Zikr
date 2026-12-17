-- The Friday programme's own hours become rows in the schedule.
--
-- On 2026-12-18 a Friday programme row was queued for 16:00 Cairo, which is one of the programme's four
-- hours and was none of the schedule's four (06:30, 08:00, 18:00, 20:00). The control centre reads
-- video_publish_slots, so it could never have shown that publish: a film was going out at an hour the
-- owner's own screen does not have. The worker now refuses to reserve a named time the table does not
-- hold, which stops new rows - but refusing alone would silently move the Friday programme onto the four
-- daily hours, and the Friday programme is a real part of the channel, not a mistake.
--
-- So the table gains the three hours it was missing, on Fridays only. After this, every hour either
-- programme can name is an hour the schedule holds and the screen displays:
--   08:00 already exists as a daily slot, so it is not repeated here.
--   11:30, 13:30 and 16:00 are Friday-only.
--
-- Idempotent by construction: each row is inserted only when no slot already holds that minute on exactly
-- Friday, so a rerun cannot duplicate a time and cannot overwrite one the owner has since changed.

insert into public.video_publish_slots (minute_of_day, days_of_week, platforms, enabled)
select seeded.minute_of_day, '{5}'::smallint[], seeded.platforms, true
from (values
  (690::smallint,  '{site,youtube,facebook}'::text[]),
  (810::smallint,  '{site,youtube,facebook}'::text[]),
  (960::smallint,  '{site,youtube,facebook}'::text[])
) as seeded(minute_of_day, platforms)
where not exists (
  select 1
  from public.video_publish_slots existing
  where existing.minute_of_day = seeded.minute_of_day
    and existing.days_of_week = '{5}'::smallint[]
);

-- The history table is not optional: a slot that appeared with no record is the thing the reason column
-- exists to prevent. One baseline row per new slot, and none for a slot that already had one.
insert into public.video_publish_slot_versions
  (slot_id, operation, minute_of_day, days_of_week, platforms, enabled, reason)
select slot.id, 'baseline', slot.minute_of_day, slot.days_of_week, slot.platforms, slot.enabled,
       'Friday programme hour added from the worker''s own Friday list, 2026-12-17'
from public.video_publish_slots slot
where slot.days_of_week = '{5}'::smallint[]
  and slot.minute_of_day in (690, 810, 960)
  and not exists (
    select 1 from public.video_publish_slot_versions version where version.slot_id = slot.id
  );

-- Read back what this left behind, so the migration's own output says whether the Friday programme is now
-- visible instead of leaving the next reader to query for it.
do $$
declare
  friday_minutes smallint[];
  daily_count integer;
begin
  select array_agg(minute_of_day order by minute_of_day) into friday_minutes
  from public.video_publish_slots
  where days_of_week = '{5}'::smallint[];

  if friday_minutes is distinct from array[690, 810, 960]::smallint[] then
    raise exception 'the Friday slots should be exactly 11:30, 13:30 and 16:00 (690, 810, 960), found %', friday_minutes;
  end if;

  -- The four daily hours must be untouched: this migration adds Friday, it does not move the week.
  select count(*) into daily_count
  from public.video_publish_slots
  where days_of_week = '{0,1,2,3,4,5,6}'::smallint[];
  if daily_count <> 4 then
    raise exception 'the four daily slots must survive this migration unchanged, found %', daily_count;
  end if;

  raise notice 'friday programme slots: % (daily slots unchanged: %)', friday_minutes, daily_count;
end $$;
