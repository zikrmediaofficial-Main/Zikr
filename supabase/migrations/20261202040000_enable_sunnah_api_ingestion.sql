-- Enable the reviewed Sunnah.com hadith ingestion parser.
-- Existing source snapshots remain pending for editorial review; nothing is auto-published.

ALTER TABLE public.content_agent_sources
  ADD COLUMN IF NOT EXISTS pagination_page integer NOT NULL DEFAULT 1;

UPDATE public.content_agent_sources
SET
  fetch_url = 'https://api.sunnah.com/v1/hadiths?limit=100&page=1',
  api_key_secret_name = 'SUNNAH_API_KEY',
  source_type = 'hadith',
  parser_key = 'sunnah_api',
  requires_api_key = true,
  pagination_page = 1
WHERE base_url = 'https://sunnah.com/developers';

COMMENT ON COLUMN public.content_agent_sources.pagination_page IS
  'Server-managed pagination cursor for provider ingestion; Sunnah.com advances one API page per scheduled run.';
