-- The queue claim path reads and writes three ways, and only two of them were indexed.
--
-- 1. The candidate read filters on status and orders by created_at: covered since 2026-09-14 by
--    idx_video_generation_requests_status_created_at.
-- 2. The claim itself is a PATCH by id, status and the row version: covered by the primary key.
-- 3. The stale reclaim filters on status and updated_at, and the publish handoff filters on a key
--    inside the content JSON. Neither had an index, so both were sequential scans with a JSON
--    extraction on every row. At 71 rows that costs nothing; the point is that the cost grows with
--    the table, and the failure it produces is a statement timeout on the claim path, which takes
--    the whole run down with it.
--
-- The generated column is the JSON key the handoff reads, so the filter stops being an extraction
-- and becomes an indexed comparison.

alter table public.video_generation_requests
  add column if not exists social_queue_enqueue_status text
  generated always as (content ->> 'socialQueueEnqueueStatus') stored;

create index if not exists idx_video_generation_requests_status_updated_at
  on public.video_generation_requests (status, updated_at);

create index if not exists idx_video_generation_requests_social_enqueue
  on public.video_generation_requests (social_queue_enqueue_status)
  where social_queue_enqueue_status is not null;
