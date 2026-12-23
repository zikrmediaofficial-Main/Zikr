-- One generation request per publish slot per Cairo day.
--
-- The scheduler dispatches generation for a slot and records the dispatch in
-- video_publish_slot_dispatches, whose unique key is (slot_id, slot_date). That protects the scheduler
-- from itself and from nothing else. The table it writes into had no such rule: the worker's own
-- six-hourly run never reads that ledger, and its automation key is type:day:ordinal with an ordinal
-- that moves as the day fills, so a second writer could mint a second row for the same slot and day
-- without colliding with anything. Two rows for one slot are two films for one publish time on the
-- channel, and the scheduler's own reconcile check would then treat the slot as covered.
--
-- The key is the Cairo day of created_at, not a date column, because the slot's publish date is a
-- Cairo wall-clock fact while the table stores UTC instants. timezone('Africa/Cairo', timestamptz) is
-- immutable, so the expression can be indexed.
--
-- ONE DATA CHANGE, AND IT IS NAMED. Production held exactly one conflicting pair when this was
-- measured on 2026-12-23: slot d59a9d14-db2d-437f-a564-9062998ecc53 (08:00) on Cairo day 2026-12-18,
-- where request 229adcea-1e36-46cc-af3a-551b66647992 (status cancelled, automation key
-- friday-quran:2026-12-18:superseded-no-longform) sat beside the completed film that replaced it,
-- 9cd628ae-66d3-4979-be9b-c2efb679e816. The superseded placeholder loses the slot stamp; the live row
-- keeps it. No row is deleted, nothing is unpublished and no content changes: a cancelled placeholder
-- stops claiming a slot it never filled.
--
-- The block below refuses rather than guesses. If the table no longer holds that pair, or holds any
-- other conflicting pair, it raises and changes nothing - a migration is not the place to decide which
-- of somebody's films to un-stamp.
--
-- migration: requires-row
--
-- This file asserts on data: the block below refuses the whole migration unless the pair it names is
-- present, both rows still fall on the Cairo day it names, and both still carry the slot. A replay
-- against an empty database therefore cannot pass it, and should not - the refusal is the point.
-- scripts/validate-migrations.mjs reads this marker, skips the replay, and still checks the version,
-- the filename and the rollback.
--
-- Rollback: supabase/rollbacks/20261223053000_video_request_one_per_slot_day.rollback.sql
--
-- TO REVERSE BY HAND, in this order, in one transaction - the rollback file does exactly this:
--   drop index if exists public.video_generation_requests_slot_day_unique;
--   update public.video_generation_requests
--      set publish_slot_id = 'd59a9d14-db2d-437f-a564-9062998ecc53'
--    where id = '229adcea-1e36-46cc-af3a-551b66647992';
-- The index has to go first or it will refuse the stamp being put back, which is the rule doing its
-- job rather than an obstacle: with the index in place that pair is exactly what it forbids.
do $$
declare
  v_slot        uuid := 'd59a9d14-db2d-437f-a564-9062998ecc53';
  v_day         date := date '2026-12-18';
  v_keep        uuid := '9cd628ae-66d3-4979-be9b-c2efb679e816';
  v_clear       uuid := '229adcea-1e36-46cc-af3a-551b66647992';
  v_stray       integer;
  v_clear_row   record;
  v_keep_row    record;
begin
  -- Any conflicting (slot, Cairo day) that is not the pair this migration was written for stops it.
  select count(*) into v_stray
    from (
      select publish_slot_id, (created_at at time zone 'Africa/Cairo')::date as d
        from public.video_generation_requests
       where publish_slot_id is not null
       group by 1, 2
      having count(*) > 1
    ) conflicting
   where not (conflicting.publish_slot_id = v_slot and conflicting.d = v_day);

  if v_stray > 0 then
    raise exception
      'refusing to un-stamp: % conflicting (slot, Cairo day) pair(s) exist that this migration did not measure. Nothing was changed. Resolve them by hand, then update this migration to name them.',
      v_stray;
  end if;

  select id, publish_slot_id, status, created_at into v_clear_row
    from public.video_generation_requests where id = v_clear;
  select id, publish_slot_id, status, created_at into v_keep_row
    from public.video_generation_requests where id = v_keep;

  if v_clear_row.id is null or v_keep_row.id is null then
    raise exception
      'refusing to un-stamp: the pair this migration was written for is not both present (slot %, Cairo day %, requests % and %). Nothing was changed.',
      v_slot, v_day, v_clear, v_keep;
  end if;

  if (v_clear_row.created_at at time zone 'Africa/Cairo')::date <> v_day
     or (v_keep_row.created_at at time zone 'Africa/Cairo')::date <> v_day then
    raise exception
      'refusing to un-stamp: those two requests no longer fall on Cairo day %. Nothing was changed.',
      v_day;
  end if;

  if v_clear_row.publish_slot_id is null then
    raise notice 'request % already carries no slot stamp; nothing to un-stamp', v_clear;
  elsif v_clear_row.publish_slot_id <> v_slot or v_keep_row.publish_slot_id <> v_slot then
    raise exception
      'refusing to un-stamp: those two requests no longer both carry slot %. Nothing was changed.',
      v_slot;
  else
    update public.video_generation_requests
       set publish_slot_id = null
     where id = v_clear
       and publish_slot_id = v_slot;
    if found then
      raise notice
        'un-stamped request % (slot %, Cairo day %, status %); the slot keeps request %',
        v_clear, v_slot, v_day, v_clear_row.status, v_keep;
    end if;
  end if;
end
$$;

-- The rule itself. A second row for one slot and one Cairo day now fails at the database, whichever
-- path writes it, and the writers catch this index by name so the failure reads as a no-op instead of
-- as a dead run (see src/features/videos/services/slot-request-guard.ts).
create unique index if not exists video_generation_requests_slot_day_unique
  on public.video_generation_requests (publish_slot_id, ((created_at at time zone 'Africa/Cairo')::date))
  where publish_slot_id is not null;
