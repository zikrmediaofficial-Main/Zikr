-- The book page is the single most expensive statement in the database, and it is a page view.
--
-- It reads one book's published rows in display order, a page at a time:
--   ... WHERE book_id = $1 AND published = $2
--   ORDER BY hadith_sort ASC, hadith_number ASC LIMIT n OFFSET m
-- Measured over three days: 4,236 calls at 922 ms mean, which is 43% of all database time.
-- Measured once, at OFFSET 1000: 15.7 seconds, 7,554 rows read, an external merge sort and
-- 5,384 kB spilled to disk, because no index can satisfy a two-key order and OFFSET forces the
-- whole book to be sorted again for every page of the pagination.
--
-- The index that nearly covered it, hadiths_book_sort_idx, is (book_id, hadith_sort): it cannot
-- order by the second key, so the planner never chose it, which is why it recorded zero scans
-- while the query it was written for sorted the same book thousands of times. This replaces it
-- with the three-key index the query actually asks for.
create index if not exists hadiths_book_sort_number_idx
  on public.hadiths (book_id, hadith_sort, hadith_number)
  where published is true;
