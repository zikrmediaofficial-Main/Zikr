-- Rollback for supabase/migrations/20261222093000_studio_episode_origin.sql
--
-- Returns every episode to the 'studio' default and drops the origin column with its check
-- constraint and index, restoring the table as it was before the migration. Status is untouched
-- in both directions: the migration never changed it, so neither does its rollback.
--
-- If the migration never ran, every statement is a no-op (IF EXISTS / IF NOT EXISTS throughout).

begin;

alter table public.studio_episodes
  drop constraint if exists studio_episodes_origin_check;

drop index if exists public.studio_episodes_origin;

alter table public.studio_episodes
  drop column if exists origin;

commit;
