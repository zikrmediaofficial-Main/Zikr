-- The search RPC gets its own statement timeout, above its cold execution and below the app's guard.
--
-- Measured on 2026-12-14. PostgREST connects as `authenticator`, whose role setting is
-- statement_timeout=8s (anon 3s, authenticated 8s, database default 120s). The search function
-- runs in 335 ms warm, but its first execution after an idle period exceeds eight seconds and is
-- cancelled. The app then answers from the bundled snapshot, which holds 2,964 of 36,370
-- hadiths, and tells the reader nothing.
--
-- The shape of that defect is the worst one available: a quiet site is when most readers arrive,
-- so the first reader after idle gets a fraction of the corpus and everyone after gets all of it.
-- It is a correctness problem that depends on how busy the site is.
--
-- So the timeout is raised for this one function, not for the role. The role's eight seconds is a
-- sane default that keeps an unbounded admin query from holding a connection for twenty; this
-- function has a cold execution that legitimately exceeds it.
--
-- The ordering is then the one the app has always assumed: the function has 20s, the app's guard
-- has 12s, and the app decides what to do about a slow answer instead of racing a cancellation
-- it never sees. An app timeout above the database's limit is decoration; this is what makes it
-- a decision.
--
-- Verified after apply by reading pg_proc.proconfig for this function, and by measuring the
-- endpoint on a cold request rather than a warm one.

alter function public.search_public_content(text, integer) set statement_timeout = '20s';

comment on function public.search_public_content(text, integer) is
  'Public search across the corpus. Carries its own statement_timeout of 20s because its cold execution exceeds the authenticator role default of 8s, and a cancellation there answers the reader from the bundled snapshot instead of the live table.';
