-- The public film listing reads this table on every render and had no index for it.
--
-- The query is `select ... from videos where published = 1 order by created_at desc limit ?`,
-- and the table carried indexes on slug, youtube_id and category_id but none on the two columns
-- that query filters and sorts by. Measured against the production database (zikr-queue) on
-- 2026-12-29 with 130 rows in the table: 250 rows read to return 100, 1.16 ms. With this index:
-- 100 rows read, 0.37 ms. Same answer, 60% fewer rows read and three times faster.
--
-- That matters twice over. D1 bills and limits rows read, and the free plan allows 5M a day; the
-- account was reading 949,121 rows across 1,853 read queries in 24 hours, about 512 a row per
-- query, and a listing that reads the table twice over is a large part of why. And rows read is
-- CPU in the Worker, where the median page render already costs 12.8 ms against a 10 ms
-- free-plan ceiling and 251 requests in 24 hours were killed for exceeding it.
create index if not exists videos_published_created_idx
  on videos (published, created_at desc);
