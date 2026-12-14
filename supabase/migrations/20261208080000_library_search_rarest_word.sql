-- The rarest word in the question is the one that names its subject, and a row that lacks
-- it is not about the question however many common words it repeats. This requires the
-- question's rarest lexeme to be present, then ranks the survivors by summed rarity.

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
  rarest as (
    select to_tsquery('simple', lexeme) as tsq from weighted order by idf desc limit 1
  ),
  q as (
    select array_agg(lexeme) as lexemes,
           to_tsquery('simple', array_to_string(array_agg(lexeme), ' | ')) as tsq
    from weighted
  )
  select hits.kind, hits.table_name, hits.row_data, hits.rank
  from q, rarest,
  lateral (
    select * from (
      select 'article'::text as kind, 'articles'::text as table_name, to_jsonb(t) as row_data,
             (select sum(w.idf) from weighted w where t.searchable_normalized @@ to_tsquery('simple', w.lexeme))::real as rank
      from public.articles t
      where q.tsq is not null and t.published and t.searchable_normalized @@ q.tsq and t.searchable_normalized @@ rarest.tsq
      order by 4 desc nulls last limit max_rows
    ) a
    union all
    select * from (
      select 'battle' as kind, 'battles' as table_name, to_jsonb(t) as row_data,
             (select sum(w.idf) from weighted w where t.searchable_normalized @@ to_tsquery('simple', w.lexeme))::real as rank
      from public.battles t
      where q.tsq is not null and t.published and t.searchable_normalized @@ q.tsq and t.searchable_normalized @@ rarest.tsq
      order by 4 desc nulls last limit max_rows
    ) b
    union all
    select * from (
      select 'battle' as kind, 'battle_events' as table_name, to_jsonb(t) as row_data,
             (select sum(w.idf) from weighted w where t.searchable_normalized @@ to_tsquery('simple', w.lexeme))::real as rank
      from public.battle_events t
      where q.tsq is not null and t.searchable_normalized @@ q.tsq and t.searchable_normalized @@ rarest.tsq
      order by 4 desc nulls last limit max_rows
    ) c
    union all
    select * from (
      select 'dua' as kind, 'duas' as table_name, to_jsonb(t) as row_data,
             (select sum(w.idf) from weighted w where t.searchable_normalized @@ to_tsquery('simple', w.lexeme))::real as rank
      from public.duas t
      where q.tsq is not null and t.published and t.searchable_normalized @@ q.tsq and t.searchable_normalized @@ rarest.tsq
      order by 4 desc nulls last limit max_rows
    ) d
    union all
    select * from (
      select 'companion' as kind, 'companions' as table_name, to_jsonb(t) as row_data,
             (select sum(w.idf) from weighted w where t.searchable_normalized @@ to_tsquery('simple', w.lexeme))::real as rank
      from public.companions t
      where q.tsq is not null and t.published and t.searchable_normalized @@ q.tsq and t.searchable_normalized @@ rarest.tsq
      order by 4 desc nulls last limit max_rows
    ) e
    union all
    select * from (
      select 'companion' as kind, 'companion_stories' as table_name, to_jsonb(t) as row_data,
             (select sum(w.idf) from weighted w where t.searchable_normalized @@ to_tsquery('simple', w.lexeme))::real as rank
      from public.companion_stories t
      where q.tsq is not null and t.searchable_normalized @@ q.tsq and t.searchable_normalized @@ rarest.tsq
      order by 4 desc nulls last limit max_rows
    ) f
    union all
    select * from (
      select 'prophet' as kind, 'prophets' as table_name, to_jsonb(t) as row_data,
             (select sum(w.idf) from weighted w where t.searchable_normalized @@ to_tsquery('simple', w.lexeme))::real as rank
      from public.prophets t
      where q.tsq is not null and t.published and t.searchable_normalized @@ q.tsq and t.searchable_normalized @@ rarest.tsq
      order by 4 desc nulls last limit max_rows
    ) g
    union all
    select * from (
      select 'article' as kind, 'quran_tafsir' as table_name, to_jsonb(t) as row_data,
             (select sum(w.idf) from weighted w where t.searchable_normalized @@ to_tsquery('simple', w.lexeme))::real as rank
      from public.quran_tafsir t
      where q.tsq is not null and t.searchable_normalized @@ q.tsq and t.searchable_normalized @@ rarest.tsq
      order by 4 desc nulls last limit max_rows
    ) h
  ) hits
  order by hits.rank desc nulls last
  limit 60;
$function$;

revoke all on function public.search_library(text, integer) from public;
grant execute on function public.search_library(text, integer) to anon, authenticated;
