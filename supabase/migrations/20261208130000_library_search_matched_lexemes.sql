-- The gate must read the words the ranking actually matched, not a 1400-character slice
-- of the row. «ما هي الغيبة؟» was dropped although the library matched الغيبة against the
-- whole document: the word fell outside the excerpt cut, and the gate re-scanned the
-- truncation and called it the same test. The excerpt stays what the model reads; the
-- decision now reads the matched lexemes the ranking already computed.

drop function if exists public.search_library(text, integer);

create function public.search_library(question text, max_rows integer default 8)
returns table (kind text, table_name text, row_data jsonb, rank real, matched text[])
language sql
stable
security definer
set search_path = public, private
as $function$
  with q as (
    select
      to_tsquery('simple', string_agg(lexeme, ' | ')) as tsq,
      array_agg(lexeme) as lexemes
    from (
      select distinct lexeme
      from unnest(tsvector_to_array(to_tsvector('simple', private.normalize_arabic_search_text(question)))) as lexeme
    ) l
  )
  select hits.kind, hits.table_name, hits.row_data, hits.rank, hits.matched
  from q,
  lateral (
    select * from (
      select 'article'::text as kind, 'articles'::text as table_name, to_jsonb(t) as row_data,
             ts_rank(t.searchable_normalized, q.tsq, 1) as rank,
             array(select unnest(tsvector_to_array(t.searchable_normalized))
                   intersect select unnest(q.lexemes)) as matched
      from public.articles t, q
      where q.tsq is not null and t.published and t.searchable_normalized @@ q.tsq
      order by 4 desc limit max_rows
    ) x0
    union all
    select * from (
      select 'battle'::text as kind, 'battles'::text as table_name, to_jsonb(t) as row_data,
             ts_rank(t.searchable_normalized, q.tsq, 1) as rank,
             array(select unnest(tsvector_to_array(t.searchable_normalized))
                   intersect select unnest(q.lexemes)) as matched
      from public.battles t, q
      where q.tsq is not null and t.published and t.searchable_normalized @@ q.tsq
      order by 4 desc limit max_rows
    ) x1
    union all
    select * from (
      select 'battle'::text as kind, 'battle_events'::text as table_name, to_jsonb(t) as row_data,
             ts_rank(t.searchable_normalized, q.tsq, 1) as rank,
             array(select unnest(tsvector_to_array(t.searchable_normalized))
                   intersect select unnest(q.lexemes)) as matched
      from public.battle_events t, q
      where q.tsq is not null and  t.searchable_normalized @@ q.tsq
      order by 4 desc limit max_rows
    ) x2
    union all
    select * from (
      select 'dua'::text as kind, 'duas'::text as table_name, to_jsonb(t) as row_data,
             ts_rank(t.searchable_normalized, q.tsq, 1) as rank,
             array(select unnest(tsvector_to_array(t.searchable_normalized))
                   intersect select unnest(q.lexemes)) as matched
      from public.duas t, q
      where q.tsq is not null and t.published and t.searchable_normalized @@ q.tsq
      order by 4 desc limit max_rows
    ) x3
    union all
    select * from (
      select 'companion'::text as kind, 'companions'::text as table_name, to_jsonb(t) as row_data,
             ts_rank(t.searchable_normalized, q.tsq, 1) as rank,
             array(select unnest(tsvector_to_array(t.searchable_normalized))
                   intersect select unnest(q.lexemes)) as matched
      from public.companions t, q
      where q.tsq is not null and t.published and t.searchable_normalized @@ q.tsq
      order by 4 desc limit max_rows
    ) x4
    union all
    select * from (
      select 'companion'::text as kind, 'companion_stories'::text as table_name, to_jsonb(t) as row_data,
             ts_rank(t.searchable_normalized, q.tsq, 1) as rank,
             array(select unnest(tsvector_to_array(t.searchable_normalized))
                   intersect select unnest(q.lexemes)) as matched
      from public.companion_stories t, q
      where q.tsq is not null and  t.searchable_normalized @@ q.tsq
      order by 4 desc limit max_rows
    ) x5
    union all
    select * from (
      select 'prophet'::text as kind, 'prophets'::text as table_name, to_jsonb(t) as row_data,
             ts_rank(t.searchable_normalized, q.tsq, 1) as rank,
             array(select unnest(tsvector_to_array(t.searchable_normalized))
                   intersect select unnest(q.lexemes)) as matched
      from public.prophets t, q
      where q.tsq is not null and t.published and t.searchable_normalized @@ q.tsq
      order by 4 desc limit max_rows
    ) x6
    union all
    select * from (
      select 'article'::text as kind, 'quran_tafsir'::text as table_name, to_jsonb(t) as row_data,
             ts_rank(t.searchable_normalized, q.tsq, 1) as rank,
             array(select unnest(tsvector_to_array(t.searchable_normalized))
                   intersect select unnest(q.lexemes)) as matched
      from public.quran_tafsir t, q
      where q.tsq is not null and  t.searchable_normalized @@ q.tsq
      order by 4 desc limit max_rows
    ) x7
  ) hits
  order by hits.rank desc
  limit 80;
$function$;

revoke all on function public.search_library(text, integer) from public;
grant execute on function public.search_library(text, integer) to anon, authenticated;
