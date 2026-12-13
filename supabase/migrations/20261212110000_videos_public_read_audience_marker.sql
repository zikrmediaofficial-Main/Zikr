-- The public video read policy treated `contentFormat = 'series_episode'` as a
-- child-directed marker. That string means two different things: "this film is an
-- episode of a series" for general-audience films, and "this is a kids series
-- episode" for the policy. On 2026-12-12 it hid two published general-audience films
-- from every public read — the catalog rows for يونس (RNgJG02Sugo) and its Short
-- (vGajlOno8g4) — so both detail pages answered "not found" while the rows were live.
--
-- Audience is what says who the content is for, and the policy already keys on it:
-- the general branch ends with `audience = 'general'` (or a legacy null-audience row
-- from a non-factory generator), and the Kids branch requires `audience = 'kids'` plus
-- the full automated QA chain. Dropping the ambiguous contentFormat marker therefore
-- changes nothing for Kids content: a Kids row is excluded by its audience marker
-- whether or not it also carries contentFormat = 'series_episode'.
--
-- Proof, run against production with the anon key after this migration:
--   * videos?metadata->>audience=eq.kids rows that also carry contentFormat
--     'series_episode' still return [] to anon.
--   * the two general-audience rows above now return to anon.
-- Every other marker in the list is unchanged.

DROP POLICY IF EXISTS videos_public_read ON public.videos;

CREATE POLICY videos_public_read
  ON public.videos
  FOR SELECT
  TO anon, authenticated
  USING (
    published IS TRUE
    AND (
      metadata IS NULL
      OR (
        jsonb_typeof(metadata) = 'object'
        AND (
          (
            metadata->>'audience' = 'kids'
            AND metadata->>'generator' = 'zikr_internal_video_factory'
            AND metadata->>'videoGenerationRequestId' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
            AND (
              (metadata->>'mediaState' IN ('cloudinary_master','cloudinary_ready')
                AND metadata->>'generatedVideoUrl' LIKE 'https://res.cloudinary.com/%'
                AND metadata->>'sourceMediaMissing' IS DISTINCT FROM 'true')
              OR (metadata->>'mediaState' IN ('cloudinary_missing','unavailable','youtube_only','purged')
                AND metadata->>'approvalSnapshotMode' = 'retained_after_media_purge'
                AND metadata->>'mediaFallbackAvailable' = 'true'
                AND metadata->>'youtubePublishedVideoId' ~ '^[A-Za-z0-9_-]{6,20}$'
                AND metadata->>'youtubePublishedUrl' = ('https://www.youtube.com/watch?v=' || (metadata->>'youtubePublishedVideoId')))
            )
            AND coalesce(metadata->>'sourceHash', '') <> ''
            AND coalesce(metadata->>'contentHash', '') <> ''
            AND coalesce(metadata->>'templateVersion', '') <> ''
            AND metadata->>'contentFormat' = 'series_episode'
            AND metadata->>'aiMode' = 'original_kids_story'
            AND metadata->>'sourceType' = 'original_kids_fiction'
            AND coalesce(metadata->>'seriesId', '') <> ''
            AND coalesce(metadata->>'seriesTitle', '') <> ''
            AND coalesce(metadata->>'learningObjective', '') <> ''
            AND CASE
              WHEN coalesce(metadata->>'seasonNumber', '') ~ '^[0-9]{1,4}$'
                THEN (metadata->>'seasonNumber')::integer >= 1
              ELSE false
            END
            AND CASE
              WHEN coalesce(metadata->>'episodeNumber', '') ~ '^[0-9]{1,4}$'
                THEN (metadata->>'episodeNumber')::integer >= 1
              ELSE false
            END
            AND metadata->>'kidsVideoQaStatus' = 'passed'
            AND metadata->'automatedVideoQa'->>'status' = 'passed'
            AND metadata->'automatedVideoQa'->>'engine' = 'zikr_video_factory'
            AND metadata->'automatedVideoQa'->>'engineVersion' = '2026-11-07-auto-qa-v1'
            AND metadata->'automatedVideoQa'->>'reviewedAt' = metadata->>'approvalReviewedAt'
            AND metadata->'automatedVideoQa'->'checks'->>'sourceVerified' = 'true'
            AND metadata->'automatedVideoQa'->'checks'->>'audioReviewed' = 'true'
            AND metadata->'automatedVideoQa'->'checks'->>'visualsReviewed' = 'true'
            AND metadata->'automatedVideoQa'->'checks'->>'captionsReviewed' = 'true'
            AND metadata->'automatedVideoQa'->'checks'->>'rightsReviewed' = 'true'
            AND metadata->'automatedVideoQa'->>'snapshotHash' ~ '^[0-9a-f]{64}$'
            AND metadata->>'approvalStatus' = 'approved'
            AND metadata->>'approvalReviewerId' = 'system:zikr-video-factory'
            AND coalesce(metadata->>'approvalReviewedAt', '') <> ''
            AND metadata->>'approvalSnapshotHash' ~ '^[0-9a-f]{64}$'
            AND metadata->'automatedVideoQa'->>'snapshotHash' = metadata->>'approvalSnapshotHash'
            AND metadata->'qualityReview'->>'mode' = 'automated'
            AND metadata->'qualityReview'->>'engine' = 'zikr_video_factory'
            AND metadata->'qualityReview'->>'engineVersion' = '2026-11-07-auto-qa-v1'
            AND metadata->'qualityReview'->>'snapshotHash' = metadata->>'approvalSnapshotHash'
            AND metadata->'qualityReview'->>'reviewerId' = 'system:zikr-video-factory'
            AND metadata->'qualityReview'->>'reviewerId' = metadata->>'approvalReviewerId'
            AND metadata->'qualityReview'->>'reviewedAt' = metadata->>'approvalReviewedAt'
            AND metadata->'qualityReview'->>'sourceVerified' = 'true'
            AND metadata->'qualityReview'->>'audioReviewed' = 'true'
            AND metadata->'qualityReview'->>'visualsReviewed' = 'true'
            AND metadata->'qualityReview'->>'captionsReviewed' = 'true'
            AND metadata->'qualityReview'->>'rightsReviewed' = 'true'
            AND private.video_catalog_has_current_automated_kids_qa(metadata)
          )
          OR (
            NOT (
              lower(btrim(coalesce(metadata->>'audience', ''))) IN ('kids', 'kid', 'children', 'child')
              OR lower(btrim(coalesce(metadata->>'category', ''))) IN ('kids', 'kid', 'children', 'child', 'kids_story', 'kids_video')
              OR lower(btrim(coalesce(metadata->>'sourceType', ''))) IN ('original_kids_fiction', 'kids_story', 'kids_story_episode')
              OR lower(btrim(coalesce(metadata->>'aiMode', ''))) = 'original_kids_story'
              OR lower(btrim(coalesce(metadata->>'type', ''))) IN ('kids_story', 'kids_story_episode', 'kids_video', 'kids_story_video')
              OR lower(btrim(coalesce(metadata->>'contentType', ''))) IN ('kids_video', 'kids_story_video')
              OR coalesce(btrim(metadata->>'ageGroup'), '') <> ''
              OR lower(btrim(coalesce(metadata->>'generationMode', ''))) = 'free_deterministic_story_factory'
              OR lower(btrim(coalesce(metadata->>'sourceId', ''))) LIKE 'kids-series:%'
              OR lower(btrim(coalesce(metadata->>'curatedSourceId', ''))) LIKE 'kids-series:%'
              OR (
                nullif(btrim(metadata->>'publicPath'), '') IS NOT NULL
                AND (
                  lower(split_part(split_part(btrim(metadata->>'publicPath'), '?', 1), '#', 1)) ~ '(^|/)kids(/|$)'
                  OR position('%' in coalesce(metadata->>'publicPath', '')) > 0
                  OR position(chr(92) in coalesce(metadata->>'publicPath', '')) > 0
                )
              )
              OR (
                nullif(btrim(metadata->>'public_path'), '') IS NOT NULL
                AND (
                  lower(split_part(split_part(btrim(metadata->>'public_path'), '?', 1), '#', 1)) ~ '(^|/)kids(/|$)'
                  OR position('%' in coalesce(metadata->>'public_path', '')) > 0
                  OR position(chr(92) in coalesce(metadata->>'public_path', '')) > 0
                )
              )
              OR (
                metadata->>'audience' IS NULL
                AND lower(btrim(coalesce(metadata->>'sourceType', ''))) = 'story'
                AND lower(btrim(coalesce(metadata->>'type', ''))) = 'story'
              )
            )
            AND (
              (
                metadata->>'audience' IS NULL
                AND metadata->>'generator' IS DISTINCT FROM 'zikr_internal_video_factory'
              )
              OR metadata->>'audience' = 'general'
            )
          )
        )
      )
    )
  );;

COMMENT ON POLICY videos_public_read ON public.videos IS
  'Public video reads allow legacy/general content only when no child-directed provenance marker conflicts, and Kids content only after complete automated QA plus matching automated QA approval. Audience is the audience marker; contentFormat is not.';
