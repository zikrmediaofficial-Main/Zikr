-- Search answers with rows again: the ceiling goes back to 20s until the index lands.
--
-- 20261218190000 lowered this from 20s to 5s, arguing from a measured worst case of 1.0 s. That
-- measurement was taken on the path the export order index serves. The public search does not take
-- that path: search_public_content matches `searchable_normalized @@ tsquery`, and the GIN index on
-- that column is partial (`published IS TRUE AND grade_ar IS NOT NULL`) while the function's hadith
-- branch carries only `published IS TRUE` - so the index is unusable and the branch scans.
--
-- Measured on 2026-12-19 through PostgREST with the service key, seconds apart:
--   'quran'  -> 200,  2.04 s, 20 rows
--   'الله'   -> 500,  6.36 s, 57014 statement timeout
--   'الصبر'  -> 500, 10.87 s, 57014 statement timeout
-- and the reader sees nothing at all, because src/features/search/services/search.ts turns a failed
-- call into an empty result list.
--
-- A slow answer beats no answer on a Quran and hadith site, so the ceiling goes back up while the
-- index is fixed. Lowering it again is a separate change, argued from a measurement of the branch
-- that actually runs, not from the one that was convenient to measure.

alter function public.search_public_content(text, integer) set statement_timeout = '20s';

comment on function public.search_public_content(text, integer) is
  'Public search across the corpus. statement_timeout 20s: it was lowered to 5s on 2026-12-18 against a measurement of the export order index path, which this function does not take - its hadith branch matches searchable_normalized with a predicate the partial GIN index does not cover, so it scans and needs longer. Lower it again only against a measurement of that branch.';
