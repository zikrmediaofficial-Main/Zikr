-- The book-page sort index from #143 is partial on `published`, and that predicate is what
-- stops the planner from ever using it.
--
-- PostgREST prepares its statements, so the book page arrives as
--   WHERE book_id = $1 AND published = $2 ORDER BY hadith_sort, hadith_number LIMIT $3 OFFSET $4
-- Under a generic plan the planner cannot prove that $2 is true at plan time, so it cannot
-- conclude that the partial index applies, and it falls back to hadiths_book_id_idx plus a
-- sort. Measured on production 2026-12-12, inside a transaction that was rolled back so
-- nothing persisted:
--
--   before  Index Scan using hadiths_book_id_idx, Sort top-N heapsort
--           2,379 ms, 2,308 buffers
--   after   Index Scan using a non-partial (book_id, hadith_sort, hadith_number)
--           6.95 ms, 907 buffers
--
-- Every one of the 36,370 rows in hadiths is published, so `WHERE published IS TRUE` excludes
-- nothing. Dropping the predicate costs no index size and gives the planner the proof it needs.
-- The column list and the index name are unchanged, so nothing else has to move.
--
-- The index is rebuilt rather than altered, which takes a SHARE lock on hadiths for the length
-- of the build: about two seconds at this table size, blocking writes but not reads. Hadith
-- grade writes are the only traffic on that table and they queue rather than fail.

drop index if exists public.hadiths_book_sort_number_idx;

create index hadiths_book_sort_number_idx
  on public.hadiths (book_id, hadith_sort, hadith_number);
