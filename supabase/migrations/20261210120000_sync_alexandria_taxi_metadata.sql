-- The canonical metadata migration was applied long before the Alexandria taxi
-- game existed, so the new entry gets its own migration instead of rewriting
-- history. Same merge semantics: keep each activity's category and safety note,
-- replace only the runtime keys.
WITH canonical_games(slug, version, difficulty) AS (
  VALUES
    ('alexandria-taxi', 1, 'easy')
)
UPDATE public.kids_content AS item
SET metadata = COALESCE(item.metadata, '{}'::jsonb) || jsonb_build_object(
  'gameId', canonical_games.slug,
  'version', canonical_games.version,
  'difficulty', canonical_games.difficulty
),
updated_at = now()
FROM canonical_games
WHERE item.slug = canonical_games.slug
  AND item.type = 'game'
  AND (
    item.metadata ->> 'gameId' IS DISTINCT FROM canonical_games.slug
    OR item.metadata ->> 'version' IS DISTINCT FROM canonical_games.version::text
    OR item.metadata ->> 'difficulty' IS DISTINCT FROM canonical_games.difficulty
  );
