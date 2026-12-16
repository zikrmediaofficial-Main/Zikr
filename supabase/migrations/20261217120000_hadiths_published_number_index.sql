-- The hadiths browse read sorts 36,370 rows on every call, and that is the single most expensive
-- statement the site issues.
--
-- Measured on production 2026-12-16 with EXPLAIN (ANALYZE, BUFFERS), same table, same filter,
-- same twenty rows returned:
--
--   where published is true order by hadith_number limit 20   ->  13,508 ms
--     Seq Scan on hadiths (36,370 rows, 184 MB) then top-N heapsort
--   where published is true order by id limit 20              ->      12 ms
--     Index Scan using hadiths_pkey
--
-- The only difference between those two plans is whether the order comes from an index. Every
-- existing index on the table is anchored on book_id, so a read that orders the whole published
-- set by hadith_number has nothing to walk and sorts instead, on a 60-connection instance where a
-- few of those at once is what exhausts the pool.
-- The version above is later than it looks, and that is on purpose: two migrations recorded as
-- applied carry versions dated 2026-12-17 (20261217090000, 20261217100000), so a file dated today
-- sorts below the last applied version and a push refuses it as "before the last migration on the
-- remote database". Re-dating that pair is the real fix; this one sorts above it so the index can
-- land today.
create index if not exists hadiths_published_number_idx
  on public.hadiths (hadith_number)
  where published is true;

comment on index public.hadiths_published_number_idx is
  'Supplies the order for the published set by hadith_number, so the browse read walks an index instead of sorting 36,370 rows per call (13.5 s measured before this index).';
