begin;

-- Occasion reminders ride the existing push delivery queue instead of inventing a
-- second sender. The queue's kind check is widened, not replaced: every existing
-- kind keeps its exact behaviour and only 'occasion' is added.
alter table public.prayer_notification_deliveries
  drop constraint if exists prayer_notification_deliveries_notification_kind_check;

alter table public.prayer_notification_deliveries
  add constraint prayer_notification_deliveries_notification_kind_check
  check (notification_kind in ('prayer', 'dhikr', 'salawat', 'occasion'));

-- prayer_name is also a closed list. An occasion delivery needs its own identity in the
-- queue's unique key, so the list gains an 'occasion:<slug>:<days>' form and nothing else.
alter table public.prayer_notification_deliveries
  drop constraint if exists prayer_notification_deliveries_prayer_name_check;

alter table public.prayer_notification_deliveries
  add constraint prayer_notification_deliveries_prayer_name_check
  check (
    prayer_name in ('Fajr', 'Sunrise', 'Dhuhr', 'Asr', 'Maghrib', 'Isha', 'Dhikr', 'Salawat')
    or prayer_name like 'occasion:%'
  );

commit;

-- Rollback (run only after the occasion planner is removed from the worker):
-- delete from public.prayer_notification_deliveries where notification_kind = 'occasion';
-- alter table public.prayer_notification_deliveries
--   drop constraint if exists prayer_notification_deliveries_notification_kind_check;
-- alter table public.prayer_notification_deliveries
--   add constraint prayer_notification_deliveries_notification_kind_check
--   check (notification_kind in ('prayer', 'dhikr', 'salawat'));
-- alter table public.prayer_notification_deliveries
--   drop constraint if exists prayer_notification_deliveries_prayer_name_check;
-- alter table public.prayer_notification_deliveries
--   add constraint prayer_notification_deliveries_prayer_name_check
--   check (prayer_name in ('Fajr', 'Sunrise', 'Dhuhr', 'Asr', 'Maghrib', 'Isha', 'Dhikr', 'Salawat'));
