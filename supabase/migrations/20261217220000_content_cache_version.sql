-- The Worker's page cache needs an invalidation that does not require a shared secret.
--
-- worker.ts caches public content pages in caches.default and keys each entry on CACHE_VERSION, a
-- wrangler var, so nothing can retire an entry except waiting out the 24-hour TTL. The purge route
-- that was meant to do it needs CACHE_PURGE_SECRET, which the Worker has and the repository does not,
-- so it has never been called and an edited page stayed invisible to readers for a day.
--
-- This row replaces the secret. The Worker folds its value into the cache key, the publisher bumps it
-- after a publish, and every existing entry becomes unreachable and expires on its own. One row, not
-- one per family: a family list would be a second mapping to keep in step with the cache allowlist,
-- and that is the kind of mapping that drifts.
--
-- The value is a number and nothing else, so it is readable by anyone. Nothing here identifies a
-- reader, a page or a publish.

CREATE TABLE IF NOT EXISTS public.content_cache_version (
  id text PRIMARY KEY,
  version bigint NOT NULL DEFAULT 1,
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.content_cache_version (id, version)
VALUES ('public-pages', 1)
ON CONFLICT (id) DO NOTHING;

COMMENT ON TABLE public.content_cache_version IS
  'Cache-key token for the Worker page cache. A publish bumps version; the Worker reads it into the key, so a bump retires every cached page at once and each re-renders on its next request.';

ALTER TABLE public.content_cache_version ENABLE ROW LEVEL SECURITY;

-- Readable by anyone: it is a number. Writing happens with the service role from the publisher, so
-- no write policy exists and anon cannot bump it.
DROP POLICY IF EXISTS content_cache_version_public_read ON public.content_cache_version;
CREATE POLICY content_cache_version_public_read
  ON public.content_cache_version
  FOR SELECT
  USING (true);

GRANT SELECT ON public.content_cache_version TO anon, authenticated;
