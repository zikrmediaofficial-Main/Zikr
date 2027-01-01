-- Normalize the internal editorial source URL to the canonical production host.
-- Safe to re-run: only source URLs still using the retired Vercel hostname are changed.
UPDATE public.content_sources
SET
  url = regexp_replace(
    url,
    '^https?://zikrmediaofficial[.]vercel[.]app',
    'https://zikrmediaofficial.dpdns.org',
    'i'
  ),
  updated_at = now()
WHERE url ~* '^https?://zikrmediaofficial[.]vercel[.]app([/?#]|$)';
