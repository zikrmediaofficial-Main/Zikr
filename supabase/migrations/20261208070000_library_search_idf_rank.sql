-- ts_rank has no notion of rarity: it weighs term frequency against document length, so a
-- long article that happens to contain two of the question's common words outranks the
-- short row that carries the one rare word. This adds the corpus statistic Postgres does
-- not carry for us: how many documents contain each lexeme, across every table the
-- companion reads. Ranking then weights each matched lexeme by its rarity.

create materialized view if not exists public.search_lexeme_stats as
select word as lexeme, sum(ndoc)::bigint as ndoc, sum(nentry)::bigint as nentry
from (
  select * from ts_stat('select searchable_normalized from public.articles where published is true')
  union all select * from ts_stat('select searchable_normalized from public.battles where published is true')
  union all select * from ts_stat('select searchable_normalized from public.battle_events')
  union all select * from ts_stat('select searchable_normalized from public.conquests where published is true')
  union all select * from ts_stat('select searchable_normalized from public.conquest_events')
  union all select * from ts_stat('select searchable_normalized from public.companions where published is true')
  union all select * from ts_stat('select searchable_normalized from public.companion_stories')
  union all select * from ts_stat('select searchable_normalized from public.prophets where published is true')
  union all select * from ts_stat('select searchable_normalized from public.prophet_sections')
  union all select * from ts_stat('select searchable_normalized from public.kids_content where published is true')
  union all select * from ts_stat('select searchable_normalized from public.duas where published is true')
  union all select * from ts_stat('select searchable_normalized from public.quran_tafsir')
) stats
group by word;

create unique index if not exists search_lexeme_stats_lexeme_idx
  on public.search_lexeme_stats (lexeme);

create materialized view if not exists public.search_corpus_size as
select (
  (select count(*) from public.articles where published is true)
  + (select count(*) from public.battles where published is true)
  + (select count(*) from public.battle_events)
  + (select count(*) from public.conquests where published is true)
  + (select count(*) from public.conquest_events)
  + (select count(*) from public.companions where published is true)
  + (select count(*) from public.companion_stories)
  + (select count(*) from public.prophets where published is true)
  + (select count(*) from public.prophet_sections)
  + (select count(*) from public.kids_content where published is true)
  + (select count(*) from public.duas where published is true)
  + (select count(*) from public.quran_tafsir)
)::bigint as total_documents;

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
  with lex as (
    select distinct lexeme
    from unnest(tsvector_to_array(to_tsvector('simple', private.normalize_arabic_search_text(question)))) as lexeme
  ),
  weighted as (
    select l.lexeme,
           ln(1 + ((select total_documents from public.search_corpus_size)::numeric / (1 + coalesce(s.ndoc, 0))))::real as idf
    from lex l
    left join public.search_lexeme_stats s on s.lexeme = l.lexeme
  ),
  q as (
    select array_agg(lexeme) as lexemes,
           to_tsquery('simple', array_to_string(array_agg(lexeme), ' | ')) as tsq
    from weighted
  )
  select hits.kind, hits.table_name, hits.row_data, hits.rank
  from q,
  lateral (
    select * from (
      select 'article'::text as kind, 'articles'::text as table_name, to_jsonb(t) as row_data,
             (select sum(w.idf) from weighted w where t.searchable_normalized @@ to_tsquery('simple', w.lexeme))::real as rank
      from public.articles t, q
      where q.tsq is not null and t.published and t.searchable_normalized @@ q.tsq
      order by 4 desc nulls last limit max_rows
    ) a
    union all
    select * from (
      select 'battle' as kind, 'battles' as table_name, to_jsonb(t) as row_data,
             (select sum(w.idf) from weighted w where t.searchable_normalized @@ to_tsquery('simple', w.lexeme))::real as rank
      from public.battles t, q
      where q.tsq is not null and t.published and t.searchable_normalized @@ q.tsq
      order by 4 desc nulls last limit max_rows
    ) b
    union all
    select * from (
      select 'battle' as kind, 'battle_events' as table_name, to_jsonb(t) as row_data,
             (select sum(w.idf) from weighted w where t.searchable_normalized @@ to_tsquery('simple', w.lexeme))::real as rank
      from public.battle_events t, q
      where q.tsq is not null and t.searchable_normalized @@ q.tsq
      order by 4 desc nulls last limit max_rows
    ) c
    union all
    select * from (
      select 'dua' as kind, 'duas' as table_name, to_jsonb(t) as row_data,
             (select sum(w.idf) from weighted w where t.searchable_normalized @@ to_tsquery('simple', w.lexeme))::real as rank
      from public.duas t, q
      where q.tsq is not null and t.published and t.searchable_normalized @@ q.tsq
      order by 4 desc nulls last limit max_rows
    ) d
    union all
    select * from (
      select 'companion' as kind, 'companions' as table_name, to_jsonb(t) as row_data,
             (select sum(w.idf) from weighted w where t.searchable_normalized @@ to_tsquery('simple', w.lexeme))::real as rank
      from public.companions t, q
      where q.tsq is not null and t.published and t.searchable_normalized @@ q.tsq
      order by 4 desc nulls last limit max_rows
    ) e
    union all
    select * from (
      select 'companion' as kind, 'companion_stories' as table_name, to_jsonb(t) as row_data,
             (select sum(w.idf) from weighted w where t.searchable_normalized @@ to_tsquery('simple', w.lexeme))::real as rank
      from public.companion_stories t, q
      where q.tsq is not null and t.searchable_normalized @@ q.tsq
      order by 4 desc nulls last limit max_rows
    ) f
    union all
    select * from (
      select 'prophet' as kind, 'prophets' as table_name, to_jsonb(t) as row_data,
             (select sum(w.idf) from weighted w where t.searchable_normalized @@ to_tsquery('simple', w.lexeme))::real as rank
      from public.prophets t, q
      where q.tsq is not null and t.published and t.searchable_normalized @@ q.tsq
      order by 4 desc nulls last limit max_rows
    ) g
    union all
    select * from (
      select 'article' as kind, 'quran_tafsir' as table_name, to_jsonb(t) as row_data,
             (select sum(w.idf) from weighted w where t.searchable_normalized @@ to_tsquery('simple', w.lexeme))::real as rank
      from public.quran_tafsir t, q
      where q.tsq is not null and t.searchable_normalized @@ q.tsq
      order by 4 desc nulls last limit max_rows
    ) h
  ) hits
  order by hits.rank desc nulls last
  limit 60;
$function$;

revoke all on function public.search_library(text, integer) from public;
grant execute on function public.search_library(text, integer) to anon, authenticated;
