-- Rollback for supabase/migrations/20270107120000_retire_duplicate_kafirun_catalog_row.sql
--
-- Restores the duplicate card and the request row's previous status. The status is read back from
-- error_details, which the migration wrote as 'retired_duplicate; previous_status=<status>', so the
-- restore does not assume 'completed'.
--
-- If the migration never ran, both statements touch nothing.

begin;

update public.videos
   set published = true,
       updated_at = now()
 where metadata->>'videoGenerationRequestId' = '6a588c95-8e18-49bf-9c8a-e6dfe7963f47'
   and published is not true;

update public.video_generation_requests
   set status = coalesce(
         substring(error_details from 'previous_status=([a-z_]+)'),
         'completed'
       ),
       error_message = null,
       error_details = null,
       updated_at = now()
 where id = '6a588c95-8e18-49bf-9c8a-e6dfe7963f47'::uuid
   and error_message like 'duplicate generated content; retired 2027-01-07%';

commit;
