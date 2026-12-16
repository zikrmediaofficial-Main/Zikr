-- Drop three indexes that no query can read.
--
-- Proven dead on 2026-12-12 against production (project zqtssvlvmkzeeyqghqfk): each had
-- idx_scan = 0 across the whole statistics window (stats_reset 2026-12-08 21:51), and no reader
-- for its column exists in src/, supabase/functions/ or scripts/, nor in any function, view or
-- policy in the public schema.
--
--   admin_page_views_route_idx               80 kB  btree (route, viewed_at DESC)
--     The only query on this table is the analytics read: select=route,viewed_at, filtered and
--     counted on viewed_at alone (src/features/admin/services/analytics.ts:127,156). Nothing
--     filters or orders by route, so the leading column is never constrained and the index
--     cannot be used.
--
--   idx_video_generation_requests_source_id  40 kB  btree ((content ->> 'sourceId'))
--     No source file and no SQL function names sourceId. The delete-unreferenced RPC reads
--     video_generation_requests by id and joins videos and social_publish_queue.
--
--   content_library_tags_idx                 24 kB  gin (tags)
--     content_library is read by id, slug and published; no code filters on tags.
--
-- What this buys: about 144 kB of storage and a small write saving on three tables that take
-- little write traffic. That is housekeeping, not the fix for the Disk IO budget. The 33 MB of
-- search GIN indexes is the real remaining question and is deliberately untouched here.

drop index if exists public.admin_page_views_route_idx;
drop index if exists public.idx_video_generation_requests_source_id;
drop index if exists public.content_library_tags_idx;
