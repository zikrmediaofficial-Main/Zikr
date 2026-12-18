-- The Friday hadith search is a substring match over text_ar, and nothing on the table could
-- serve it. Every index on hadiths is anchored on book_id, hadith_number or created_at, so the
-- filter was a sequential scan of all 36,370 rows that detoasted every one of them.
--
-- Measured on production 2026-12-18, on the statement the seeder itself issues
-- (published is true and grade_ar is not null and (text_ar ilike '%الجمعة%' or text_ar ilike '%جمعة%'),
-- ordered by created_at, limit 200, four rows returned):
--
--   before  Seq Scan on hadiths, 36,366 rows removed by filter  ->   8,648 ms warm, 35,603 ms cold
--   after   Bitmap Index Scan on hadiths_text_ar_trgm_idx       ->      17 ms
--
-- 8,648 ms is over the 8 s statement_timeout the REST role carries, so the statement was
-- cancelled with 57014 at 03:22:05Z and again at 03:54:00Z on 2026-12-18, seeding threw on it,
-- and both of the day's runs produced zero films. It only runs on a Cairo Friday, so it had not
-- executed since 11 December, and the table grew past the timeout in between with no Friday run
-- to notice.
--
-- gin_trgm_ops serves ILIKE '%...%' directly, so the query keeps its exact substring semantics
-- and the picker keeps its own regex and length checks in code. The predicate is the seeder's
-- own filter, so the index covers only the rows the picker can use.
create index if not exists hadiths_text_ar_trgm_idx
  on public.hadiths using gin (text_ar extensions.gin_trgm_ops)
  where published is true and grade_ar is not null;

comment on index public.hadiths_text_ar_trgm_idx is
  'Serves the Friday hadith substring search the video seeder issues (text_ar ilike %الجمعة%), which was a 36,370-row sequential scan at 8,648 ms warm against an 8 s statement timeout (35,603 ms cold). 17 ms with this index.';
