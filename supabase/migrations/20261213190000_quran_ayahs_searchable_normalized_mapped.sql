-- quran_ayahs.searchable_normalized_mapped: the column production has and no migration creates.
--
-- Found by building the database from the migration set on an empty database and comparing the
-- result with production, column by column (1,356 columns locally, 1,369 in production; nothing
-- local that production lacks, 13 columns the other way). Twelve of those thirteen belong to
-- public.content_agent_sources_backup_20261202, a manual backup table that no migration should
-- own. The thirteenth is this column.
--
-- What it is, read from production rather than guessed:
--   generated ALWAYS as to_tsvector('simple', private.normalize_arabic_search_text(
--     replace(replace(text_uthmani || ' ' || text_simple || ' ' || text_ar || ' ' || text_en,
--     'و' || chr(1648), 'ا'), chr(1648), 'ا')))
--   populated on all 6,236 rows
--   indexed by quran_ayahs_searchable_normalized_mapped_idx (gin), which has been scanned
--     28 times with 2,822 tuples read since the statistics were last reset
--
-- Nothing in the repository names it: not the application, not a script, not a test, and no
-- function or view in the database has the string in its body. So the readers are outside the
-- repo, most likely a PostgREST filter on the column from a client we do not have the source of,
-- or a manual query. That is exactly the case where leaving it out is the wrong answer: a fresh
-- environment built from the repo would be missing a column that something reads, and the failure
-- would be silent for us and loud for whoever is reading it.
--
-- private.normalize_arabic_search_text already exists in 20261030043335_arabic_full_text_search_v2.sql,
-- which sorts before this file, so the function this depends on is in the sequence ahead of it.
--
-- Additive and idempotent: on production both statements are no-ops, because the column and the
-- index are already there.

alter table public.quran_ayahs
  add column if not exists searchable_normalized_mapped tsvector
  generated always as (
    to_tsvector('simple'::regconfig, private.normalize_arabic_search_text(
      replace(
        replace(
          coalesce(text_uthmani, '') || ' ' || coalesce(text_simple, '') || ' ' ||
          coalesce(text_ar, '') || ' ' || coalesce(text_en, ''),
          'و' || chr(1648), 'ا'),
        chr(1648), 'ا')
    ))
  ) stored;

create index if not exists quran_ayahs_searchable_normalized_mapped_idx
  on public.quran_ayahs using gin (searchable_normalized_mapped);
