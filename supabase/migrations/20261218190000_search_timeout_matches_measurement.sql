-- The search function's 20-second statement timeout comes down to 5 seconds.
--
-- WHY IT WAS 20: 20261216150000_search_rpc_own_timeout.sql raised it because «its cold execution
-- exceeds the authenticator role default of 8s, and a cancellation there answers the reader from the
-- bundled snapshot instead of the live table». That was a correct reading of the symptom and it made
-- the slowness permanent by giving it permission.
--
-- WHY IT IS 5 NOW, measured on 2026-12-18 against the live function through PostgREST:
--   before 20261218160000_hadiths_published_export_order_index.sql:
--     الصلاة 10.37 s · الوتر 1.04 s · الله 1.91 s
--   after it, settled, six consecutive runs of the worst term:
--     0.69 · 0.38 · 0.35 · 0.66 · 0.72 · 1.00 s
--
-- The index that fixed it was written for the offline export's ORDER BY and happens to serve this
-- function's per-book filter (book_id, published). Two slow queries, one index, and neither lane knew
-- it was fixing the other.
--
-- 5 seconds is roughly five times the worst measured run, which is headroom for a cold start without
-- being a hiding place. If this is ever raised again, raise it against a measurement - the numbers
-- above are what a legitimate reason has to argue with.
--
-- The ceiling still has to catch something: after this applies, a deliberately slow query must still
-- be cancelled rather than allowed to run to the edge's patience.

alter function public.search_public_content(text, integer) set statement_timeout = '5s';

comment on function public.search_public_content(text, integer) is
  'Public search across the corpus. statement_timeout 5s, set 2026-12-18 against a measured worst case of 1.0 s after the export order index landed; it was 20s while the query took 8-13 s, and a ceiling nobody lowers is how the next slow query hides.';
