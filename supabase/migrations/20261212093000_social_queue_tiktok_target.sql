-- TikTok becomes a queue target, so the queue's own check has to allow it.
--
-- The constraint added in 20261114010000 allowed exactly three providers and a
-- target list of at most three. The publisher now has a TikTok branch, so the
-- list may hold four values and tiktok is one of them.
--
-- Nothing is enqueued with tiktok unless SOCIAL_PUBLISH_TIKTOK_ENABLED is true:
-- the admin target picker and the publisher both read that flag. The constraint
-- only stops the database from rejecting a row the code legitimately builds.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.social_publish_queue'::regclass
      AND conname = 'social_publish_queue_target_platforms_check'
  ) THEN
    ALTER TABLE public.social_publish_queue
      DROP CONSTRAINT social_publish_queue_target_platforms_check;
  END IF;

  ALTER TABLE public.social_publish_queue
    ADD CONSTRAINT social_publish_queue_target_platforms_check
    CHECK (
      CASE
        WHEN array_ndims(target_platforms) = 1
          AND array_lower(target_platforms, 1) = 1
          AND cardinality(target_platforms) BETWEEN 1 AND 4
        THEN
          array_position(target_platforms, NULL::text) IS NULL
          AND target_platforms <@ ARRAY['facebook', 'facebook_reels', 'youtube', 'tiktok']::text[]
          AND (cardinality(target_platforms) < 2 OR target_platforms[1] <> target_platforms[2])
          AND (
            cardinality(target_platforms) < 3
            OR (
              target_platforms[1] <> target_platforms[3]
              AND target_platforms[2] <> target_platforms[3]
            )
          )
          AND (
            cardinality(target_platforms) < 4
            OR target_platforms[4] NOT IN (target_platforms[1], target_platforms[2], target_platforms[3])
          )
        ELSE false
      END
    ) NOT VALID;
END
$$;

ALTER TABLE public.social_publish_queue
  VALIDATE CONSTRAINT social_publish_queue_target_platforms_check;
