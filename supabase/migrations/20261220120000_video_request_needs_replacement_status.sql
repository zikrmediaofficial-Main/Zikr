-- «بحاجة إلى استبدال الفيلم» is not «فشل» and it is not work in progress.
--
-- On 2026-12-20 a P08 revalidation pass measured the stored film on six rows that record a film
-- placed by hand, refused each one, and put it back to pending with «إعادة رندر». None of those
-- rows carries a narration, a template version or a source hash, because the pipeline never made
-- those films: the row holds the finished file. The render worker claimed all six, could not
-- render them, refused each three times, and left four terminal as «فشل» with a message about a
-- narration length none of them has.
--
-- The worker no longer claims a placement row, and the revalidation pass no longer sends one back
-- to pending. It records needs_replacement instead: the film exists and the QA refused it, and the
-- only thing that moves the row is a person placing a corrected film. The criterion that failed is
-- written to error_details on the row, so the panel says why.
--
-- Existing rows are untouched. This widens the status check so the state can be written at all.
-- needs_source came from 20261218200000 and stays in the list; the two states are different gaps
-- with different owners and both are terminal.

begin;

alter table public.video_generation_requests
  drop constraint if exists video_generation_requests_status_check;

alter table public.video_generation_requests
  add constraint video_generation_requests_status_check
  check (status in ('pending', 'processing', 'completed', 'failed', 'retry_wait', 'cancelled', 'needs_source', 'needs_replacement'));

comment on column public.video_generation_requests.status is
  'pending, processing, completed, failed, retry_wait, cancelled, needs_source, needs_replacement. needs_source and needs_replacement are terminal: no retry changes either. needs_source means there is no usable published source; needs_replacement means a film placed by hand failed its QA and a person has to place a corrected one.';

commit;
