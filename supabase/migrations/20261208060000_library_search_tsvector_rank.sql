-- One search pattern for the whole library: a generated tsvector column, a GIN index,
-- and ranking by ts_rank so a rare word in the question outweighs a word every row of
-- the kind carries. Same shape as 20261030043335_arabic_full_text_search_v2.sql, which
-- already does this for articles, duas, companions, prophets, stories, scholars, hadiths
-- and quran_ayahs; this migration adds the tables the companion also reads from.

alter table public.battles
  add column if not exists searchable_normalized tsvector generated always as (
    to_tsvector('simple', private.normalize_arabic_search_text(
      coalesce(name_ar,'') || ' ' || coalesce(description_ar,'') || ' ' || coalesce(slug,'')
    ))
  ) stored;
create index if not exists battles_searchable_normalized_idx
  on public.battles using gin (searchable_normalized) where published is true;

alter table public.battle_events
  add column if not exists searchable_normalized tsvector generated always as (
    to_tsvector('simple', private.normalize_arabic_search_text(
      coalesce(title_ar,'') || ' ' || coalesce(content_ar,'')
    ))
  ) stored;
create index if not exists battle_events_searchable_normalized_idx
  on public.battle_events using gin (searchable_normalized);

alter table public.conquests
  add column if not exists searchable_normalized tsvector generated always as (
    to_tsvector('simple', private.normalize_arabic_search_text(
      coalesce(name_ar,'') || ' ' || coalesce(description_ar,'') || ' ' || coalesce(slug,'')
    ))
  ) stored;
create index if not exists conquests_searchable_normalized_idx
  on public.conquests using gin (searchable_normalized) where published is true;

alter table public.conquest_events
  add column if not exists searchable_normalized tsvector generated always as (
    to_tsvector('simple', private.normalize_arabic_search_text(
      coalesce(title_ar,'') || ' ' || coalesce(content_ar,'')
    ))
  ) stored;
create index if not exists conquest_events_searchable_normalized_idx
  on public.conquest_events using gin (searchable_normalized);

alter table public.companion_stories
  add column if not exists searchable_normalized tsvector generated always as (
    to_tsvector('simple', private.normalize_arabic_search_text(
      coalesce(title_ar,'') || ' ' || coalesce(content_ar,'')
    ))
  ) stored;
create index if not exists companion_stories_searchable_normalized_idx
  on public.companion_stories using gin (searchable_normalized);

alter table public.prophet_sections
  add column if not exists searchable_normalized tsvector generated always as (
    to_tsvector('simple', private.normalize_arabic_search_text(
      coalesce(title_ar,'') || ' ' || coalesce(content_ar,'')
    ))
  ) stored;
create index if not exists prophet_sections_searchable_normalized_idx
  on public.prophet_sections using gin (searchable_normalized);

alter table public.kids_content
  add column if not exists searchable_normalized tsvector generated always as (
    to_tsvector('simple', private.normalize_arabic_search_text(
      coalesce(title_ar,'') || ' ' || coalesce(content_ar,'') || ' ' || coalesce(summary_ar,'')
    ))
  ) stored;
create index if not exists kids_content_searchable_normalized_idx
  on public.kids_content using gin (searchable_normalized) where published is true;

alter table public.quran_tafsir
  add column if not exists searchable_normalized tsvector generated always as (
    to_tsvector('simple', private.normalize_arabic_search_text(
      coalesce(tafsir_ar,'') || ' ' || coalesce(author,'')
    ))
  ) stored;
create index if not exists quran_tafsir_searchable_normalized_idx
  on public.quran_tafsir using gin (searchable_normalized);

-- Rank inside the database: the question's words as written, OR-ed lexemes, ordered by
-- ts_rank. A word carried by every row of a kind contributes almost nothing; a rare word
-- dominates. Nothing here knows which words matter, which is the point.
-- Re-runnable replay: a later migration drops this function and recreates it with an
-- extra OUT column, and create or replace cannot change a return type. Dropping it
-- first makes the chain replayable on a database that already carries the newer shape.
drop function if exists public.search_library(text, integer);

create or replace function public.search_library(question text, max_rows integer default 12)
returns table (kind text, table_name text, row_data jsonb, rank real)
language sql
stable
security definer
set search_path = public, private
as $function$
  with lex as (
    select array_agg(distinct lexeme) as lexemes
    from unnest(tsvector_to_array(to_tsvector('simple', private.normalize_arabic_search_text(question)))) as lexeme
  ),
  q as (
    select case when lexemes is null then null else to_tsquery('simple', array_to_string(lexemes, ' | ')) end as tsq
    from lex
  )
  select hits.kind, hits.table_name, hits.row_data, hits.rank
  from q,
  lateral (
    select * from (
      select 'article'::text as kind, 'articles'::text as table_name, to_jsonb(t) as row_data,
             ts_rank(t.searchable_normalized, q.tsq) as rank
      from public.articles t
      where q.tsq is not null and t.published and t.searchable_normalized @@ q.tsq
      order by 4 desc limit max_rows
    ) a
    union all
    select * from (
      select 'battle', 'battles', to_jsonb(t), ts_rank(t.searchable_normalized, q.tsq)
      from public.battles t
      where q.tsq is not null and t.published and t.searchable_normalized @@ q.tsq
      order by 4 desc limit max_rows
    ) b
    union all
    select * from (
      select 'battle', 'battle_events', to_jsonb(t), ts_rank(t.searchable_normalized, q.tsq)
      from public.battle_events t
      where q.tsq is not null and t.searchable_normalized @@ q.tsq
      order by 4 desc limit max_rows
    ) c
    union all
    select * from (
      select 'dua', 'duas', to_jsonb(t), ts_rank(t.searchable_normalized, q.tsq)
      from public.duas t
      where q.tsq is not null and t.published and t.searchable_normalized @@ q.tsq
      order by 4 desc limit max_rows
    ) d
    union all
    select * from (
      select 'companion', 'companions', to_jsonb(t), ts_rank(t.searchable_normalized, q.tsq)
      from public.companions t
      where q.tsq is not null and t.published and t.searchable_normalized @@ q.tsq
      order by 4 desc limit max_rows
    ) e
    union all
    select * from (
      select 'companion', 'companion_stories', to_jsonb(t), ts_rank(t.searchable_normalized, q.tsq)
      from public.companion_stories t
      where q.tsq is not null and t.searchable_normalized @@ q.tsq
      order by 4 desc limit max_rows
    ) f
    union all
    select * from (
      select 'prophet', 'prophets', to_jsonb(t), ts_rank(t.searchable_normalized, q.tsq)
      from public.prophets t
      where q.tsq is not null and t.published and t.searchable_normalized @@ q.tsq
      order by 4 desc limit max_rows
    ) g
  ) hits
  order by hits.rank desc
  limit 40;
$function$;

revoke all on function public.search_library(text, integer) from public;
grant execute on function public.search_library(text, integer) to anon, authenticated;
