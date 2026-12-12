-- What a request actually was, counted where the request is seen.
--
-- Free-plan analytics cannot separate a page view from the RSC prefetch Next sends for every link
-- near the viewport, because it does not expose the query string. This table takes a sample of the
-- middleware's own classification so the four classes can be compared with the account's
-- invocation total instead of guessed at.
--
-- Sampled, not a census: the middleware sends one in a hundred, so the numbers are an estimate
-- with a known rate rather than a count of every request.

BEGIN;

CREATE TABLE IF NOT EXISTS public.request_class_samples (
  id bigserial PRIMARY KEY,
  request_class text NOT NULL CHECK (request_class IN ('page', 'rsc-prefetch', 'api', 'asset')),
  path text NOT NULL CHECK (length(path) <= 200),
  sampled_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS request_class_samples_sampled_at_idx
  ON public.request_class_samples (sampled_at DESC);

ALTER TABLE public.request_class_samples ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS request_class_samples_insert_anon ON public.request_class_samples;
-- The middleware writes with the anon key, because the service key must never leave the server.
-- A sample row says only "a request of this class happened at this path", which is what the site's
-- own analytics already records.
CREATE POLICY request_class_samples_insert_anon ON public.request_class_samples
  FOR INSERT TO anon WITH CHECK (length(path) <= 200);

GRANT INSERT ON TABLE public.request_class_samples TO anon;
REVOKE SELECT, UPDATE, DELETE ON TABLE public.request_class_samples FROM anon;

-- A cap, so an open insert path cannot be used to fill the database. Beyond five thousand rows a
-- day the trigger drops the row instead of failing the request that carried it.
CREATE OR REPLACE FUNCTION public.cap_request_class_samples()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF (SELECT count(*) FROM public.request_class_samples WHERE sampled_at >= date_trunc('day', now())) > 5000 THEN
    RETURN NULL;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS request_class_samples_cap ON public.request_class_samples;
CREATE TRIGGER request_class_samples_cap
  BEFORE INSERT ON public.request_class_samples
  FOR EACH ROW EXECUTE FUNCTION public.cap_request_class_samples();

COMMENT ON TABLE public.request_class_samples IS
  'Sampled request classes from the middleware: page, rsc-prefetch, api, asset. One in a hundred requests, capped at 5,000 rows a day.';

COMMIT;
