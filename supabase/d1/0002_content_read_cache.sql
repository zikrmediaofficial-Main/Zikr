-- The read-through cache for public content reads, on the CACHE_DB binding.
--
-- WHY IT EXISTS. Every server read asks Next for `cache: 'force-cache'` with a 900 second
-- revalidate, and on this deployment that directive has never held: open-next.config.ts installs
-- the static-assets incremental cache whose `set` is a no-op, and every read carries an
-- Authorization header that Next's patched fetch will not cache on a dynamic route. So every
-- page render is a live PostgREST read. The project spent 18.94 GB of a 5 GB egress allowance
-- on that in the cycle to 6 January 2027.
--
-- WHY IT IS URGENT. From 21 December the Supabase API answers 402 to every request while the
-- organisation is over its free-plan quota. A cache that only saves requests saves nothing when
-- the origin refuses them. This one keeps the last good body and serves it while the origin
-- fails, up to a bounded age, so a section shows yesterday's content instead of going dark.
--
-- WHAT IT IS NOT. Not a mirror of the corpus, not a source of truth, and not unbounded: a row
-- whose stale_until has passed is deleted and the read fails as it would have without this
-- table. Nothing here is written by a human; the reader writes on a miss and prunes on write.
create table if not exists content_read_cache (
  key text primary key,
  body text not null,
  -- Fresh until this instant: served without asking the origin.
  fresh_until integer not null,
  -- The ceiling: after this instant the row may not be served even when the origin fails.
  stale_until integer not null,
  created_at integer not null
);

create index if not exists content_read_cache_stale_until_idx
  on content_read_cache (stale_until);
