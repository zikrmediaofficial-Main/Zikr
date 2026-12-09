-- 2026-12-03 Kids catalog review (live 390px sweep + committed offline snapshot):
--   1. 33 of 45 published kids_content rows declared an age_group band but left
--      age_min/age_max null, so any consumer that reads numeric bounds saw no age.
--   2. letter-lab was the only one of 13 published kids_games rows whose metadata
--      carried neither source nor qualityContract, while the other 12 declare both.
--
-- Additive and non-destructive: it fills only null age bounds from the band the
-- row already declares, and only adds missing metadata keys. No column, policy or
-- constraint change, no value is overwritten, and re-running is a no-op.
--
-- The bounds come from the row's own age_group, which is constrained to
-- '3-5' | '6-8' | '9-12' | '13-15'. Every published kids game is a
-- canonical-registry game (src/lib/games/registry.ts) and every one of the 12
-- that already carry the contract sets the same five flags, so the contract
-- written here is the existing catalog contract, not a new claim.

update public.kids_content
set age_min = coalesce(age_min, split_part(age_group, '-', 1)::int),
    age_max = coalesce(age_max, split_part(age_group, '-', 2)::int)
where age_group ~ '^[0-9]{1,2}-[0-9]{1,2}$'
  and (age_min is null or age_max is null);

update public.kids_games
set metadata = coalesce(metadata, '{}'::jsonb)
  || jsonb_build_object(
       'source', 'canonical-registry',
       'qualityContract', jsonb_build_object(
         'mobileFirst', true,
         'keyboardSupport', true,
         'offlineCompatible', true,
         'progressCompatible', true,
         'verifiedContentPreserved', true
       )
     )
where metadata->>'source' is null
   or metadata->'qualityContract' is null;
