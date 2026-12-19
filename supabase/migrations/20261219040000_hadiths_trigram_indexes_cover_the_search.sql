-- migration: concurrent
--
-- The opclass is written extensions.gin_trgm_ops, as the 20261218070000 trigram migration writes it:
-- pg_trgm is installed in the extensions schema, so an unqualified gin_trgm_ops resolves only
-- where the search_path happens to reach that schema - and it does not in the migration replay
-- harness, which reported 'operator class gin_trgm_ops does not exist'. The indexes were built on
-- production 2026-12-19 with the same opclass; the qualification is the difference between a
-- definition that reproduces and one that only works where it was typed.
--
-- The admin search over hadiths was the slowest thing on the database that a person waits for,
-- and the trigram index that should have served it had never been read once.
--
-- Measured on 2026-12-19 against the live table, same term, same statement shape the admin search
-- builds in src/features/admin/services/platform.ts:
--
--   without the index's predicates  -> Seq Scan, 17,236 ms, 9,728 buffers
--   with `published is true and grade_ar is not null`
--                                   -> Bitmap Index Scan on hadiths_text_ar_trgm_idx, 539 ms,
--                                      256 buffers
--
-- So the index was neither useless nor redundant: it was partial, on
-- `published IS TRUE AND grade_ar IS NOT NULL`, and the search carries neither predicate, so the
-- planner could not consider it. Adding the predicates would make it fast and would hide
-- unpublished hadiths from the one tool that exists to find them, which is not a trade worth
-- making: a cheap fix that removes a capability is not cheap.
--
-- So the index becomes full instead. The old partial index is replaced rather than supplemented,
-- so the net disk is about one index rather than two, and grade_ar gets its own trigram so the
-- search's OR across the two columns can become a BitmapOr of two indexes instead of one
-- sequential scan of a 217 MB table.
--
-- Everything here runs CONCURRENTLY: the table stays writable, and no statement in this file is
-- allowed to sit inside a transaction block. The file is marked `-- migration: concurrent` for
-- that reason - apply-supabase-migration.yml runs a marked file statement by statement with no
-- wrapper, because CREATE INDEX CONCURRENTLY refuses to run inside a transaction.
--
-- Order matters: the full text index is built before the partial one is dropped, so the search is
-- never left without an index it can use.

create index concurrently if not exists hadiths_text_ar_trgm_full_idx
  on public.hadiths using gin (text_ar extensions.gin_trgm_ops);

create index concurrently if not exists hadiths_grade_ar_trgm_idx
  on public.hadiths using gin (grade_ar extensions.gin_trgm_ops);

-- The public search, which is a different index and a different defect of the same shape.
--
-- search_public_content does not use text_ar ILIKE. It matches `searchable_normalized @@ tsquery`,
-- and its hadith branch runs per book: `where book_id = hb.id and published is true and
-- searchable_normalized @@ query limit 57`, over nine books. hadiths_searchable_normalized_idx is a
-- GIN on that column PARTIAL on `published IS TRUE AND grade_ar IS NOT NULL`, and the branch carries
-- only `published` - so the index that exists for exactly this query is unusable and every book is
-- scanned. Measured on 2026-12-19, one book, same tsquery:
--
--   as the function writes it:                          Index Scan on hadiths_book_id_idx, 322 ms
--   with `grade_ar is not null` added, so the partial   Index Scan on hadiths_book_id_idx,  10 ms
--   GIN's predicate is satisfied:
--
-- Nine books at 322 ms is three seconds before the quran branch and the ranking, which is why
-- 'الله' and 'الصبر' crossed the function's own 5 s ceiling and returned 57014 while 'quran' did
-- not. The predicate is not added to the function because it would silently drop every hadith whose
-- grade is null from search results; the index becomes full instead, so the branch can be
-- index-driven without changing what it returns.

create index concurrently if not exists hadiths_searchable_normalized_full_idx
  on public.hadiths using gin (searchable_normalized);

drop index concurrently if exists public.hadiths_searchable_normalized_idx;

drop index concurrently if exists public.hadiths_text_ar_trgm_idx;
