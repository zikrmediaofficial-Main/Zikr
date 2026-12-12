-- Drop the four generated tsvector columns that nothing matches against.
--
-- hadiths, articles, duas and quran_ayahs each carry two generated tsvectors over the same
-- text: `searchable`, built by to_tsvector('simple', ...), and `searchable_normalized`, built
-- by to_tsvector('simple', private.normalize_arabic_search_text(...)). Only the normalized one
-- is ever matched against. Both are GENERATED ALWAYS, so every insert and every text edit
-- computes and stores two tsvectors where the application reads one.
--
-- Proven on 2026-12-12 against production (project zqtssvlvmkzeeyqghqfk):
--   1. No index names the bare column. The only GIN indexes on a search column are the
--      `searchable_normalized` ones (and hadiths keeps its own).
--   2. No view, materialized view, policy, column default or trigger argument names it.
--   3. No function body names it. Checked by taking every pg_proc.prosrc, every pg_views and
--      pg_matviews definition, every policy, every column default and every index definition,
--      stripping the two normalized forms, and looking for what is left. The only hit in the
--      whole database is the function public.refresh_content_library_searchable, and that is a
--      hit on the function's name, not on a column: its body maintains
--      content_library.searchable, which is not generated and is not dropped here.
--      That check covers dynamically built SQL too, because a body that assembled the word at
--      runtime would still have to contain the literal to name the column.
--   4. No source file reads it. `searchable` appears in src/ only in the generated
--      src/lib/types/supabase.ts, and never in a query, a filter or a select list.
--
-- What this buys: one fewer tsvector computed and stored per write on four tables, and the
-- per-row bytes of the column itself. It does not hand the space back immediately: a dropped
-- column is marked dead and the row keeps its bytes until the row is rewritten, so expect the
-- table size to fall gradually rather than at deploy time. VACUUM FULL would reclaim it now and
-- is not worth an exclusive lock on production.
--
-- The generated types in src/lib/types/supabase.ts will list these columns until they are
-- regenerated from the database after this lands.

alter table public.hadiths drop column if exists searchable;
alter table public.articles drop column if exists searchable;
alter table public.duas drop column if exists searchable;
alter table public.quran_ayahs drop column if exists searchable;
