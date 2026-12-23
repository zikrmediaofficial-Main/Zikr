-- Where an episode came from: the studio, or a catalogue backfill.
--
-- Ten episodes were backfilled from the existing video catalogue so the library screen had something
-- to show before the studio had made anything. Nothing on the row says so, which means the studio's
-- own counts, and any reader asking "how many episodes has the studio made", have been answering
-- with ten films it did not make.
--
-- origin is that fact, and it defaults to 'studio' so every row the studio writes from now on is
-- right without the writer having to remember it. The ten backfilled episodes are marked below.
--
-- Their STATUS is deliberately untouched: all ten point at published videos, nine of them carry
-- YouTube ids, and re-labelling where a film came from must not change what it is. A migration that
-- also moved status would republish or unpublish ten real videos as a side effect of adding a column.
--
-- The ten are named by the first eight characters of their id, which is what the audit recorded. They
-- are matched by prefix rather than by a full uuid written out here, because a uuid reconstructed from
-- a prefix is a guess and a guessed id matches nothing while looking authoritative. The block at the
-- end fails the migration if the count is not ten, so a prefix that stops matching is loud instead of
-- silently marking nine rows and calling it done.
--
-- migration: requires-row
--
-- This file asserts on data: the DO block below refuses the whole migration unless all ten
-- catalogue-backfilled episodes are present to mark. Those rows were seeded into the live
-- database, not by a migration, so a replay against an empty database cannot pass it - and
-- should not: the refusal is the point. scripts/validate-migrations.mjs reads this marker,
-- skips the replay, and still checks the version, the filename and the rollback.
--
-- Rollback: supabase/rollbacks/20261222093000_studio_episode_origin.rollback.sql

ALTER TABLE public.studio_episodes
  ADD COLUMN IF NOT EXISTS origin text NOT NULL DEFAULT 'studio';

ALTER TABLE public.studio_episodes
  DROP CONSTRAINT IF EXISTS studio_episodes_origin_check;

ALTER TABLE public.studio_episodes
  ADD CONSTRAINT studio_episodes_origin_check CHECK (origin IN ('studio', 'catalogue_backfill'));

UPDATE public.studio_episodes
SET origin = 'catalogue_backfill',
    updated_at = now()
WHERE id::text LIKE ANY (ARRAY[
  'c2e53c5c%',
  '42dff3b7%',
  '2ce3f703%',
  '417eb52e%',
  'de4c605c%',
  'e8353c6d%',
  '7986e696%',
  'f3ccf555%',
  'dc28f0d4%',
  'e1d2ebdb%'
]);

DO $$
DECLARE
  marked integer;
BEGIN
  SELECT count(*) INTO marked FROM public.studio_episodes WHERE origin = 'catalogue_backfill';
  IF marked <> 10 THEN
    RAISE EXCEPTION 'expected the ten catalogue-backfilled episodes to be marked, marked % - a prefix no longer matches, so this migration would leave the studio counting films it did not make', marked;
  END IF;
END $$;

-- A reader asking the studio's own numbers gets them from here.
CREATE INDEX IF NOT EXISTS studio_episodes_origin
  ON public.studio_episodes (origin);

COMMENT ON COLUMN public.studio_episodes.origin IS
  'studio = made by the studio; catalogue_backfill = an existing catalogue video given a studio row so the library had something to show. Status is independent: a backfilled episode can be published.';
