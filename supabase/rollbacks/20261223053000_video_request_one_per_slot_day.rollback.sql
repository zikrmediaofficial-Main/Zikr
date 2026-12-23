-- Rollback for supabase/migrations/20261223053000_video_request_one_per_slot_day.sql
--
-- Two things to undo: the index, and the stamp cleared on one superseded request.
--
-- The index goes first, because with it in place the update below is exactly what it forbids - the
-- pair it exists to prevent. Dropping it is therefore part of the reversal, not an obstacle to it.
--
-- If the migration never ran, both statements touch nothing: the drop is `if exists`, and the update
-- only matches the row while it still carries no stamp.

begin;

drop index if exists public.video_generation_requests_slot_day_unique;

update public.video_generation_requests
   set publish_slot_id = 'd59a9d14-db2d-437f-a564-9062998ecc53'::uuid
 where id = '229adcea-1e36-46cc-af3a-551b66647992'::uuid
   and publish_slot_id is null;

commit;
