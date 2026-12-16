-- The four Cairo publish times move into the table the screen and the scheduler read.
--
-- 20261214020000 created video_publish_slots and said "nothing reads these tables until the
-- scheduler and the screen land". Both landed. The table was never seeded, so the control centre
-- showed an empty schedule while the publisher acted on four constants in
-- src/features/social/services/video-publishing-schedule.ts, and publish-slot-scheduler logged
-- "no publish slots defined; nothing to prepare" on every tick. A screen that accepts an edit and
-- changes nothing is the defect this table exists to remove.
--
-- The four values are exactly the constants: Cairo 06:30, 08:00, 18:00 and 20:00, every day,
-- enabled. Nothing about the current rhythm changes. minute_of_day is minutes from midnight in
-- Africa/Cairo, which is the table's own convention.
--
-- Idempotent by construction: it seeds only an empty table, so a rerun cannot duplicate a slot and
-- cannot overwrite a time the owner has since changed.

insert into public.video_publish_slots (minute_of_day, days_of_week, platforms, enabled)
select seeded.minute_of_day, seeded.days_of_week, seeded.platforms, true
from (values
  (390::smallint,  '{0,1,2,3,4,5,6}'::smallint[], '{site,youtube,facebook}'::text[]),
  (480::smallint,  '{0,1,2,3,4,5,6}'::smallint[], '{site,youtube,facebook}'::text[]),
  (1080::smallint, '{0,1,2,3,4,5,6}'::smallint[], '{site,youtube,facebook}'::text[]),
  (1200::smallint, '{0,1,2,3,4,5,6}'::smallint[], '{site,youtube,facebook}'::text[])
) as seeded(minute_of_day, days_of_week, platforms)
where not exists (select 1 from public.video_publish_slots);

-- The history table is not optional: the control centre and the version trail both read it, and a
-- slot that appeared with no record is the thing the reason column exists to prevent.
insert into public.video_publish_slot_versions
  (slot_id, operation, minute_of_day, days_of_week, platforms, enabled, reason)
select slot.id, 'baseline', slot.minute_of_day, slot.days_of_week, slot.platforms, slot.enabled,
       'seeded from the four Cairo publish times in video-publishing-schedule.ts, 2026-12-16'
from public.video_publish_slots slot
where not exists (
  select 1 from public.video_publish_slot_versions version where version.slot_id = slot.id
);

-- Read back what this left behind, so the migration's own output says whether the schedule is now
-- real instead of leaving the next reader to query for it.
do $$
declare
  slot_count integer;
  minutes smallint[];
begin
  select count(*), array_agg(minute_of_day order by minute_of_day) into slot_count, minutes
  from public.video_publish_slots;
  if slot_count <> 4 then
    raise exception 'video_publish_slots should hold exactly 4 slots after seeding, found %', slot_count;
  end if;
  if minutes <> array[390, 480, 1080, 1200]::smallint[] then
    raise exception 'video_publish_slots holds % instead of the four Cairo times 06:30/08:00/18:00/20:00', minutes;
  end if;
  raise notice 'video_publish_slots seeded: % slots at % minutes', slot_count, minutes;
end $$;
