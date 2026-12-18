-- «بحاجة إلى مصدر» is not «فشل».
--
-- The worker retries a rejected request until its attempt limit and then records failed.
-- That is right for a transient render failure and wrong for a content gap: on 18 December
-- a story request with no published source was attempted three times over two hours and
-- landed as «فاشل», which reads on the panel as a system fault when the truth is that the
-- story has no published source yet. A missing source cannot appear on the third attempt.
--
-- The worker now records that case as needs_source, terminally, with the reason in the
-- panel's own words (see classifyRequestRejection). This widens the status check so the
-- state can be written at all; nothing else about the table changes.
--
-- Existing rows are untouched: a row already recorded as failed keeps saying failed.

begin;

alter table public.video_generation_requests
  drop constraint if exists video_generation_requests_status_check;

alter table public.video_generation_requests
  add constraint video_generation_requests_status_check
  check (status in ('pending', 'processing', 'completed', 'failed', 'retry_wait', 'cancelled', 'needs_source'));

comment on column public.video_generation_requests.status is
  'pending, processing, completed, failed, retry_wait, cancelled, needs_source. needs_source is terminal: the row has no usable published source, which no retry can change.';

commit;
