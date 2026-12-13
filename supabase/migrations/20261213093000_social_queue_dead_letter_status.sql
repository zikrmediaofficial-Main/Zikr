-- The social queue may hold a row that has failed and must not be destroyed.
--
-- Until now the only two ways out of 'failed' were a retry or deletion, and the deletion
-- path ran automatically once a day. On 2026-12-13 that nearly erased a real video: the row
-- had never been attempted (no attempts, no platform results) and its content_id was the
-- only record that the video had been made. Unpublished work is not stale state.
--
-- 'dead_letter' is the third way out: the row leaves the claim path - the publisher only
-- claims queued and partial - and keeps its record, its metadata and its content_id, so a
-- human or a later run can see it and requeue it. Deletion now applies only to rows that
-- actually published.
alter table public.social_publish_queue
  drop constraint if exists social_publish_queue_status_check;

alter table public.social_publish_queue
  add constraint social_publish_queue_status_check
  check (status = any (array['queued'::text, 'processing'::text, 'published'::text, 'partial'::text, 'failed'::text, 'dead_letter'::text]));
