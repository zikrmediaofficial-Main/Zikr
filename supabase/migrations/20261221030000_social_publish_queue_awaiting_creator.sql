-- A row can be finished and still not be published.
--
-- TikTok's draft flow uploads the film to the account owner's inbox and they finish
-- the post in the app. Nothing is published at that moment, so a row in that state is
-- neither "queued" (nothing more will be attempted) nor "published" (nobody can see the
-- film). Recording it as published would be the exact lie this status exists to prevent.
--
-- 'awaiting_creator' is terminal for the publisher: the candidate query asks for
-- queued/partial/failed, so a row in this state is never selected again, and no retry
-- can send the same film to the inbox twice.
ALTER TABLE public.social_publish_queue
  DROP CONSTRAINT IF EXISTS social_publish_queue_status_check;

ALTER TABLE public.social_publish_queue
  ADD CONSTRAINT social_publish_queue_status_check
  CHECK (status IN ('queued','processing','published','awaiting_creator','partial','failed','retired'));

COMMENT ON COLUMN public.social_publish_queue.status IS
  'queued: waiting its turn. processing: claimed by a publisher run. published: live on at least one platform. awaiting_creator: the film was delivered to the account owner as a draft (TikTok inbox) and is not published; terminal, never retried. partial/failed: attempted, with the result on the row. retired: cannot publish (media missing) and is kept for the record; never selected again.';
