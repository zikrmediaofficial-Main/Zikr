-- The Storage retention inventory scans quran_ayahs.audio_url with leading
-- wildcard patterns. Without an index the scan hits the statement timeout and
-- aborts the whole retention run (2026-12-02 04:34 UTC:
-- "Reference inventory failed for quran_ayahs.audio_url: canceling statement
-- due to statement timeout").
--
-- Additive and non-destructive: an index only. No column, constraint or data
-- change, and the retention job keeps its refuse-on-incomplete-inventory rule.
create index if not exists quran_ayahs_audio_url_idx
  on public.quran_ayahs (audio_url);
