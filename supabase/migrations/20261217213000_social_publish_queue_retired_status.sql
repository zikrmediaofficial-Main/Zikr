-- A row that can never publish is retired, not left queued.
--
-- On 2026-12-17 three queue rows lost their media and stayed status='queued' with a null video_url. The
-- publisher skipped them at its platform gate and the stall guard counted them as due work, so the guard,
-- the channel watch and the owner all read three dead rows as a stopped pipeline for nine hours.
--
-- 'retired' is terminal and separate from 'failed': failed rows are retried, retired rows are kept for the
-- record and never attempted again. The publisher's candidate query asks for queued/partial/failed, so a
-- retired row is invisible to it without any other change.

ALTER TABLE public.social_publish_queue
  DROP CONSTRAINT IF EXISTS social_publish_queue_status_check;

ALTER TABLE public.social_publish_queue
  ADD CONSTRAINT social_publish_queue_status_check
  CHECK (status IN ('queued','processing','published','partial','failed','retired'));

COMMENT ON COLUMN public.social_publish_queue.status IS
  'queued: waiting its turn. processing: claimed by a publisher run. published/partial/failed: attempted, with the result on the row. retired: cannot publish (media missing) and is kept for the record; never selected again.';
