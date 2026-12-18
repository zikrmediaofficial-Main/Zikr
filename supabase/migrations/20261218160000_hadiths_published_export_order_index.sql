-- The offline content export reads every published hadith in one ordered walk, and it cannot finish.
--
-- scripts/export-offline-content.mjs pages through `select=*&published=eq.true&order=book_id,
-- hadith_number,id` a thousand rows at a time with OFFSET. At 36,370 published rows the walk is
-- 13.3 seconds by the time it reaches offset 20000, measured on production:
--
--   Limit (actual time=12843.777..13295.211 rows=1000)
--     ->  Incremental Sort  (actual time=70.368..13294.161 rows=21000)
--           Sort Key: book_id, hadith_number, id
--           Presorted Key: book_id, hadith_number
--           ->  Index Scan using hadiths_book_id_hadith_number_unique (actual time=11.957..13248.269 rows=21001)
--                 Filter: published
--
-- Two costs, both from the index not matching the query: `id` is not in it, so the planner sorts
-- incrementally, and `published` is not in it, so every row is fetched and filtered. The statement
-- timeout kills the export before it finishes, which is why the snapshot workflow failed on every
-- run since 9 December (issue #1048).
--
-- This index carries the whole order and the filter, so the walk becomes a single ordered scan of
-- the rows the export actually wants.

create index if not exists hadiths_published_export_order_idx
  on public.hadiths (book_id, hadith_number, id)
  where published;
