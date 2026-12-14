-- Two changes on the hadith corpus, both measured on production before either was written.
--
-- 1. The book page had no index for the way it reads the table.
--    It reads one book's published rows in id order, a page at a time:
--      ... WHERE book_id = $1 AND published = $2 ORDER BY id ASC LIMIT n OFFSET m
--    Nothing in the index set satisfies that order, so the planner sorted the whole book on
--    every page of the pagination. Measured over three days: 694 calls, 659 ms mean, 13,490
--    shared blocks touched per call, and 49,180 temp blocks written (384 MB of spill). With
--    (book_id, id) the scan stops as soon as the page is full and nothing spills.
create index if not exists hadiths_book_published_id_idx
  on public.hadiths (book_id, id)
  where published is true;

-- 2. Indexes nothing reads, on the table that carries most of the write volume.
--    This table is roughly 60% of the project's write IO, and every row write maintains all
--    eight of its indexes whether or not any query reads them. Each of these has recorded
--    zero scans since the instance started three days ago, while the table took a full
--    corpus rewrite of 35,154 rows:
--      hadiths_search_idx             gin (searchable)         20 MB. No code path queries
--                                     `searchable`; the app searches `searchable_normalized`
--                                     everywhere, and that column keeps its own GIN index.
--      hadiths_book_sort_idx          btree (book_id, hadith_sort) WHERE published. The book
--                                     page orders by id, so the planner never chose it.
--      quran_ayahs_search_idx         gin (searchable)        3.5 MB, same dead column.
--      articles_search_idx            gin (searchable)        2.3 MB, same dead column.
--      content_library_search_idx     gin (searchable)        1.6 MB, same dead column.
--      duas_search_idx                gin (searchable)         56 kB, same dead column.
--    Dropping an index that is read would be a performance regression, not an outage, and it
--    is one statement to put back. Dropping these six removes ~28 MB of index maintenance
--    from every hadith insert, update and grade pass.
drop index if exists public.hadiths_search_idx;
drop index if exists public.hadiths_book_sort_idx;
drop index if exists public.quran_ayahs_search_idx;
drop index if exists public.articles_search_idx;
drop index if exists public.content_library_search_idx;
drop index if exists public.duas_search_idx;
