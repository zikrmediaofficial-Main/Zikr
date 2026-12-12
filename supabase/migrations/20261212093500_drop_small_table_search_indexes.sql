-- Drop the four search GIN indexes on tables small enough that a scan is cheap, and keep the
-- one on hadiths.
--
-- This is a judgement made under the owner's standing instruction to delete anything that
-- cannot earn its cost. It is not a question he answered: the question was going to him and
-- the call was made instead, because the split is the same call with the risk bounded.
--
-- The five search GIN indexes total 33 MB and had idx_scan = 0 across the whole statistics
-- window (stats_reset 2026-12-08 21:51). search_public_content and search_library match
-- `searchable_normalized @@ plainto_tsquery('simple', q)`. Dropping an index does not change
-- what those functions return; it changes the plan to a sequential scan.
--
--   kept    hadiths_searchable_normalized_idx      21 MB  over 36,370 rows
--           A scan of 36,370 rows on a shared-CPU Nano instance is the one cost that matters,
--           and the index is only written when the text columns change (searchable_normalized
--           is GENERATED ALWAYS), not by the grade writes.
--
--   dropped quran_ayahs_searchable_normalized_idx  4,448 kB  over 6,236 rows
--   dropped articles_searchable_normalized_idx     2,656 kB  over 175 rows
--   dropped duas_searchable_normalized_idx            64 kB  over 50 rows
--   dropped articles_tags_searchable_normalized_idx   24 kB  over 175 rows
--           About 7 MB, and a scan of 6,236 rows for a search that ran zero times in four days
--           is cheaper than carrying the index.
--
-- If search becomes a hot path again, the way back is one migration per index; the definitions
-- are in the migrations that created them.

drop index if exists public.quran_ayahs_searchable_normalized_idx;
drop index if exists public.articles_searchable_normalized_idx;
drop index if exists public.duas_searchable_normalized_idx;
drop index if exists public.articles_tags_searchable_normalized_idx;
