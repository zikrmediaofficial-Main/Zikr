-- A true OR of the question's lexemes, weighted by where the words sit: the title as A,
-- the body as B, and ordered by ts_rank with normalization 1, which divides by document
-- length. That is the instrument for a short correct row competing against a long article
-- that repeats more of the question's words. The rarest-word requirement is gone: it broke
-- «دروسها» and returned nothing for عرفة.

alter table public.articles drop column if exists searchable_normalized;
alter table public.articles add column searchable_normalized tsvector generated always as (
  setweight(to_tsvector('simple', private.normalize_arabic_search_text(coalesce(title,'') || ' ' || coalesce(title_ar,'') || ' ' || coalesce(title_en,''))), 'A') ||
  setweight(to_tsvector('simple', private.normalize_arabic_search_text(coalesce(summary,'') || ' ' || coalesce(summary_ar,'') || ' ' || coalesce(summary_en,'') || ' ' || coalesce(content,'') || ' ' || coalesce(content_ar,'') || ' ' || coalesce(content_en,''))), 'B')
) stored;
create index if not exists articles_searchable_normalized_idx on public.articles using gin (searchable_normalized) where published is true;

alter table public.battles drop column if exists searchable_normalized;
alter table public.battles add column searchable_normalized tsvector generated always as (
  setweight(to_tsvector('simple', private.normalize_arabic_search_text(coalesce(name_ar,''))), 'A') ||
  setweight(to_tsvector('simple', private.normalize_arabic_search_text(coalesce(description_ar,''))), 'B')
) stored;
create index if not exists battles_searchable_normalized_idx on public.battles using gin (searchable_normalized) where published is true;

alter table public.battle_events drop column if exists searchable_normalized;
alter table public.battle_events add column searchable_normalized tsvector generated always as (
  setweight(to_tsvector('simple', private.normalize_arabic_search_text(coalesce(title_ar,''))), 'A') ||
  setweight(to_tsvector('simple', private.normalize_arabic_search_text(coalesce(content_ar,''))), 'B')
) stored;
create index if not exists battle_events_searchable_normalized_idx on public.battle_events using gin (searchable_normalized);

alter table public.companions drop column if exists searchable_normalized;
alter table public.companions add column searchable_normalized tsvector generated always as (
  setweight(to_tsvector('simple', private.normalize_arabic_search_text(coalesce(name_ar,''))), 'A') ||
  setweight(to_tsvector('simple', private.normalize_arabic_search_text(coalesce(bio_ar,''))), 'B')
) stored;
create index if not exists companions_searchable_normalized_idx on public.companions using gin (searchable_normalized) where published is true;

alter table public.companion_stories drop column if exists searchable_normalized;
alter table public.companion_stories add column searchable_normalized tsvector generated always as (
  setweight(to_tsvector('simple', private.normalize_arabic_search_text(coalesce(title_ar,''))), 'A') ||
  setweight(to_tsvector('simple', private.normalize_arabic_search_text(coalesce(content_ar,''))), 'B')
) stored;
create index if not exists companion_stories_searchable_normalized_idx on public.companion_stories using gin (searchable_normalized);

alter table public.duas drop column if exists searchable_normalized;
alter table public.duas add column searchable_normalized tsvector generated always as (
  setweight(to_tsvector('simple', private.normalize_arabic_search_text(coalesce(title_ar,''))), 'A') ||
  setweight(to_tsvector('simple', private.normalize_arabic_search_text(coalesce(text_ar,'') || ' ' || coalesce(source_ar,'') || ' ' || coalesce(benefits_ar,''))), 'B')
) stored;
create index if not exists duas_searchable_normalized_idx on public.duas using gin (searchable_normalized) where published is true;

alter table public.prophets drop column if exists searchable_normalized;
alter table public.prophets add column searchable_normalized tsvector generated always as (
  setweight(to_tsvector('simple', private.normalize_arabic_search_text(coalesce(name_ar,''))), 'A') ||
  setweight(to_tsvector('simple', private.normalize_arabic_search_text(coalesce(bio_ar,''))), 'B')
) stored;
create index if not exists prophets_searchable_normalized_idx on public.prophets using gin (searchable_normalized) where published is true;

alter table public.quran_tafsir drop column if exists searchable_normalized;
alter table public.quran_tafsir add column searchable_normalized tsvector generated always as (
  setweight(to_tsvector('simple', private.normalize_arabic_search_text(coalesce(author,''))), 'A') ||
  setweight(to_tsvector('simple', private.normalize_arabic_search_text(coalesce(tafsir_ar,''))), 'B')
) stored;
create index if not exists quran_tafsir_searchable_normalized_idx on public.quran_tafsir using gin (searchable_normalized);

-- Re-runnable replay: a later migration drops this function and recreates it with an
-- extra OUT column, and create or replace cannot change a return type. Dropping it
-- first makes the chain replayable on a database that already carries the newer shape.
drop function if exists public.search_library(text, integer);

create or replace function public.search_library(question text, max_rows integer default 8)
returns table (kind text, table_name text, row_data jsonb, rank real)
language sql
stable
security definer
set search_path = public, private
as $function$
  with q as (
    select to_tsquery('simple', string_agg(lexeme, ' | ')) as tsq
    from (
      select distinct lexeme
      from unnest(tsvector_to_array(to_tsvector('simple', private.normalize_arabic_search_text(question)))) as lexeme
    ) l
  )
  select hits.kind, hits.table_name, hits.row_data, hits.rank
  from q,
  lateral (
    select * from (
      select 'article'::text as kind, 'articles'::text as table_name, to_jsonb(t) as row_data,
             ts_rank(t.searchable_normalized, q.tsq, 1) as rank
      from public.articles t, q
      where q.tsq is not null and t.published and t.searchable_normalized @@ q.tsq
      order by 4 desc limit max_rows
    ) a
    union all
    select * from (
      select 'battle' as kind, 'battles' as table_name, to_jsonb(t) as row_data,
             ts_rank(t.searchable_normalized, q.tsq, 1) as rank
      from public.battles t, q
      where q.tsq is not null and t.published and t.searchable_normalized @@ q.tsq
      order by 4 desc limit max_rows
    ) b
    union all
    select * from (
      select 'battle' as kind, 'battle_events' as table_name, to_jsonb(t) as row_data,
             ts_rank(t.searchable_normalized, q.tsq, 1) as rank
      from public.battle_events t, q
      where q.tsq is not null and t.searchable_normalized @@ q.tsq
      order by 4 desc limit max_rows
    ) c
    union all
    select * from (
      select 'dua' as kind, 'duas' as table_name, to_jsonb(t) as row_data,
             ts_rank(t.searchable_normalized, q.tsq, 1) as rank
      from public.duas t, q
      where q.tsq is not null and t.published and t.searchable_normalized @@ q.tsq
      order by 4 desc limit max_rows
    ) d
    union all
    select * from (
      select 'companion' as kind, 'companions' as table_name, to_jsonb(t) as row_data,
             ts_rank(t.searchable_normalized, q.tsq, 1) as rank
      from public.companions t, q
      where q.tsq is not null and t.published and t.searchable_normalized @@ q.tsq
      order by 4 desc limit max_rows
    ) e
    union all
    select * from (
      select 'companion' as kind, 'companion_stories' as table_name, to_jsonb(t) as row_data,
             ts_rank(t.searchable_normalized, q.tsq, 1) as rank
      from public.companion_stories t, q
      where q.tsq is not null and t.searchable_normalized @@ q.tsq
      order by 4 desc limit max_rows
    ) f
    union all
    select * from (
      select 'prophet' as kind, 'prophets' as table_name, to_jsonb(t) as row_data,
             ts_rank(t.searchable_normalized, q.tsq, 1) as rank
      from public.prophets t, q
      where q.tsq is not null and t.published and t.searchable_normalized @@ q.tsq
      order by 4 desc limit max_rows
    ) g
    union all
    select * from (
      select 'article' as kind, 'quran_tafsir' as table_name, to_jsonb(t) as row_data,
             ts_rank(t.searchable_normalized, q.tsq, 1) as rank
      from public.quran_tafsir t, q
      where q.tsq is not null and t.searchable_normalized @@ q.tsq
      order by 4 desc limit max_rows
    ) h
  ) hits
  order by hits.rank desc
  limit 80;
$function$;

revoke all on function public.search_library(text, integer) from public;
grant execute on function public.search_library(text, integer) to anon, authenticated;
