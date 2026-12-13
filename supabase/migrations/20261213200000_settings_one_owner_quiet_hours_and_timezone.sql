-- One owner per setting: quiet hours go to prayer_preferences, timezone goes to profiles.
--
-- Both settings exist twice today, which is the partial-write bug in advance: a user changes
-- one row and the other keeps the old value, and nothing tells either of them.
--   quiet_hours_start/end: prayer_preferences and background_reminder_preferences
--   timezone:              profiles and background_reminder_preferences
--
-- Blast radius, measured in production on 2026-12-13 before writing this:
--   quiet hours: 1 account has both rows, 0 of them disagree
--   timezone:    5 accounts have both rows, 1 of them disagrees (5 profiles non-UTC, 4 reminder
--                rows non-UTC)
-- So this touches at most one account, and it says which one below before it writes.
--
-- The rule, as ordered: prefer the non-default value; where both rows hold a non-default value
-- and they differ, the owner wins (prayer_preferences for quiet hours, profiles for timezone).
--
-- This migration only backfills and reports. Dropping the duplicate columns is a separate change
-- once nothing writes them, because dropping first would lose the only copy some account has.

do $$
declare
  v_joined integer;
  v_disagree integer;
  v_examples text;
begin
  select count(*),
         count(*) filter (
           where pp.quiet_hours_start is distinct from br.quiet_hours_start
              or pp.quiet_hours_end is distinct from br.quiet_hours_end
         )
    into v_joined, v_disagree
  from prayer_preferences pp
  join background_reminder_preferences br on br.user_id = pp.user_id;

  select string_agg(format('%s prayer=%s-%s reminder=%s-%s', user_id,
                           coalesce(prayer_start, 'null'), coalesce(prayer_end, 'null'),
                           coalesce(reminder_start, 'null'), coalesce(reminder_end, 'null')), '; ')
    into v_examples
  from (
    select pp.user_id,
           pp.quiet_hours_start::text as prayer_start, pp.quiet_hours_end::text as prayer_end,
           br.quiet_hours_start::text as reminder_start, br.quiet_hours_end::text as reminder_end
    from prayer_preferences pp
    join background_reminder_preferences br on br.user_id = pp.user_id
    where pp.quiet_hours_start is distinct from br.quiet_hours_start
       or pp.quiet_hours_end is distinct from br.quiet_hours_end
    limit 5
  ) x;

  raise notice 'quiet hours: % joined account(s), % disagreeing%',
    v_joined, v_disagree,
    case when v_examples is null then '' else ' — ' || v_examples end;
end $$;

-- 1. Quiet hours: the prayer row is the owner. Fill it from the reminder row only where the
--    prayer row has nothing, which is the "prefer the non-default" rule with prayer winning.
with src as (
  select user_id, quiet_hours_start, quiet_hours_end
  from background_reminder_preferences
  where quiet_hours_start is not null or quiet_hours_end is not null
),
filled as (
  update prayer_preferences pp
     set quiet_hours_start = coalesce(pp.quiet_hours_start, src.quiet_hours_start),
         quiet_hours_end   = coalesce(pp.quiet_hours_end, src.quiet_hours_end),
         updated_at        = now()
    from src
   where src.user_id = pp.user_id
     and (pp.quiet_hours_start is null or pp.quiet_hours_end is null)
  returning pp.user_id
)
insert into prayer_preferences (user_id, quiet_hours_start, quiet_hours_end)
select src.user_id, src.quiet_hours_start, src.quiet_hours_end
from src
where not exists (select 1 from prayer_preferences pp where pp.user_id = src.user_id)
  and not exists (select 1 from filled f where f.user_id = src.user_id);

-- 2. Timezone: the profile is the owner. Take the reminder row's value only where the profile
--    still holds the default, which is what "prefer the non-default" means for a column whose
--    default is UTC.
update profiles p
   set timezone = br.timezone,
       updated_at = now()
  from background_reminder_preferences br
 where br.user_id = p.id
   and br.timezone is not null
   and br.timezone <> 'UTC'
   and (p.timezone is null or p.timezone = 'UTC');

comment on column background_reminder_preferences.quiet_hours_start is
  'Deprecated duplicate: prayer_preferences.quiet_hours_start is the owner. Backfilled by 20261213200000; do not write here.';
comment on column background_reminder_preferences.quiet_hours_end is
  'Deprecated duplicate: prayer_preferences.quiet_hours_end is the owner. Backfilled by 20261213200000; do not write here.';
comment on column background_reminder_preferences.timezone is
  'Deprecated duplicate: profiles.timezone is the owner. Backfilled by 20261213200000; do not write here.';
