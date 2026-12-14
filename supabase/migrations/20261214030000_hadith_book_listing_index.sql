-- The hadith book listing had no index it could use, so every page view sorted the whole book.
--
-- Measured on 2026-12-14 against production:
--   before: Limit (cost=3542.14..3542.19) (actual time=1330.957..1330.963 rows=20)
--           -> Sort (Sort Key: hadiths.hadith_sort, hadiths.hadith_number) over 4,041 rows
--   after:  Limit (actual time=4.624..27.148 rows=20)
--           -> Index Scan using hadiths_book_published_sort_idx
--
-- 1,331ms is long enough that the page fell back to the bundled snapshot, and the snapshot
-- introduced itself as the whole book (180 of Abu Dawud's 5,272 hadith). A slow query was
-- becoming a content problem. This is the index that makes the read a read again.
create index if not exists hadiths_book_published_sort_idx
  on hadiths (book_id, hadith_sort, hadith_number)
  where published = true;
