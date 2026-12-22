-- 'published' must mean a provider said so. An empty result set is not a result.
--
-- On 2026-12-22 three rows - 5fa38565, a82e7f84, 6c7d2fa6 - were found status='published' with
-- metadata.platformResults = {} and published_at 2026-12-20T07:49:12.491Z shared to the millisecond.
-- No attempt fields, no error, no remote id. The channel showed each of their films once, from the
-- PARENT row that actually uploaded it; there was no second upload at 07:49 or near it. So the queue
-- recorded an outcome that never happened, and it has read as complete ever since.
--
-- No code path in the repository writes that state: the publish path requires a confirmed remoteId per
-- target, the recovery branch requires the same from previous results, and the finalize sweep requires
-- a delivered id and writes finalizedAfterDelivery (absent on these rows). A write no code path
-- produces, sharing one timestamp, is something writing to the table directly - an out-of-repo script
-- or a hand-run UPDATE. Which is exactly why the guard belongs on the table: a check in a branch
-- cannot constrain a writer that never goes through the branch.
--
-- The three rows are corrected first, because the constraint cannot be added while they violate it.
-- They are retired, not published: retired is the terminal state that says "kept for the record, never
-- attempted again", and published_at is cleared because nothing published. The wrong timestamp is kept
-- in metadata rather than discarded, so the correction is auditable.

BEGIN;

UPDATE public.social_publish_queue
SET status = 'retired',
    published_at = NULL,
    scheduled_at = NULL,
    metadata = metadata || jsonb_build_object(
      'retired', jsonb_build_object(
        'reason', 'superseded_by_parent_youtube_upload',
        'at', '2026-12-22T12:00:00Z',
        'note', 'The parent row published this film to YouTube itself; this leg is spent and never uploaded. '
             || 'It carried status=published with an empty platformResults and no attempt record from 2026-12-20T07:49:12.491Z, '
             || 'which was a statement with no provider result behind it, not a publish.',
        'parentYoutubeId', CASE id
          WHEN '5fa38565-74ae-4adb-806f-beff1f4ce939' THEN 'uI66YLVZAXA'
          WHEN 'a82e7f84-9653-4fce-bfc4-18863291589f' THEN 'dveP9z_NNuI'
          WHEN '6c7d2fa6-0cc4-494b-9065-ea12f5324fd9' THEN 'vn8fFA5Is-0'
        END
      ),
      'supersededPublishedAtRecord', published_at
    )
WHERE id IN (
  '5fa38565-74ae-4adb-806f-beff1f4ce939',
  'a82e7f84-9653-4fce-bfc4-18863291589f',
  '6c7d2fa6-0cc4-494b-9065-ea12f5324fd9'
)
AND status = 'published';

-- A row cannot be published without a provider result. `IS TRUE` matters: jsonb_typeof returns NULL
-- when the key is absent, and a CHECK treats NULL as satisfied, so the obvious form would let a row
-- with no platformResults at all through - which is the same defect in a different shape.
ALTER TABLE public.social_publish_queue
  DROP CONSTRAINT IF EXISTS social_publish_queue_published_needs_result;

ALTER TABLE public.social_publish_queue
  ADD CONSTRAINT social_publish_queue_published_needs_result
  CHECK (
    status <> 'published'
    OR (
      jsonb_typeof(metadata -> 'platformResults') = 'object'
      AND metadata -> 'platformResults' <> '{}'::jsonb
    ) IS TRUE
  );

COMMENT ON CONSTRAINT social_publish_queue_published_needs_result ON public.social_publish_queue IS
  'published means a provider answered: at least one platformResults entry must exist. Added 2026-12-22 after three rows were published with an empty result set by a statement no code path produces.';

COMMIT;
