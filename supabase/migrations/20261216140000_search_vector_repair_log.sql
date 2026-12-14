-- The ledger for the hamza-fold vector repair, recorded like everything else.
--
-- When private.normalize_arabic_search_text changed, every stored searchable_normalized that
-- was written by the old function kept the lexemes it was written with, so a search that
-- depends on a folded lexeme still missed even though the query side folded correctly. The
-- repair is a row touch per stale row - the generation expression re-evaluates on write - run
-- in batches rather than as one rewrite, because the single-transaction rewrite is already on
-- record as timing out on quran_tafsir.
--
-- A batch that is dispatched over the db-query workflow can lose its response to the gateway
-- while its transaction has already committed, so the batch records itself here before it
-- commits. The table is the record; the response is not.
--
-- One row per batch: which table, which batch number, how many rows it touched, how long it
-- took. updated_at on the repaired rows moves to the time of the repair, which is accurate:
-- the row changed, because the vector in it changed.
--
-- Also recorded here, because it belongs with the vectors: `hadiths.searchable` and
-- `quran_ayahs.searchable` are pre-fold leftovers built by raw to_tsvector with no
-- normalisation. No search path reads them - searching the live function bodies for a
-- reference to raw `searchable` (as opposed to `searchable_normalized`) returns only
-- `refresh_content_library_searchable`, the maintenance function behind content_library's
-- plain column. They are not a defect to fix, they are columns to know about.

create table if not exists public.search_vector_repair_log (
  id serial primary key,
  tbl text not null,
  batch int not null,
  rows int not null,
  ms int not null,
  ran_at timestamptz not null default now(),
  note text
);

comment on table public.search_vector_repair_log is
  'One row per batched recompute of a stored search vector after the hamza fold landed in private.normalize_arabic_search_text. Written by the batch itself, before commit, so the record survives a gateway timeout.';

alter table public.search_vector_repair_log enable row level security;

-- Operator-only: the anon and authenticated roles have no business reading or writing it.
revoke all on public.search_vector_repair_log from anon, authenticated;
