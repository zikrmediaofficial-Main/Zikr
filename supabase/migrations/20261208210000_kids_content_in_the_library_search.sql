-- Kids content is a live surface, so it belongs in the library search rather than beside it.
--
-- The Kids section and its games serve 65 rows from public.kids_content (35 games, 3 quizzes,
-- 26 stories, 1 wudu guide, all published and active), through the kids content service and its
-- age-approval gate. The companion never read that table: when 472fb3950 moved every source onto
-- public.search_library, kids_content was left out, and the Quality Gate caught it on main with
-- «AI retrieval must only use active, published non-story Kids content».
--
-- The guard is real, so the fix is to satisfy it rather than to weaken it. kids_content joins
-- public.search_library under the same contract the Kids pages enforce: published, active, and
-- a story only when its own metadata says age_appropriate. Both statistics matviews count the
-- same rows, so the gate that asks «does this library hold the word at all» cannot disagree with
-- the ranking that returns it.

drop materialized view if exists public.search_lexeme_stats;

create materialized view public.search_lexeme_stats as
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
  union all select * from ts_stat($q$select searchable_normalized from public.kids_content
     where published is true and is_active is true
       and (type <> 'story' or metadata->>'age_appropriate' = 'true')$q$)
  union all select * from ts_stat('select searchable_normalized from public.duas where published is true')
  union all select * from ts_stat('select searchable_normalized from public.quran_tafsir')
  union all select * from ts_stat($q$select searchable_normalized from public.hadiths
     where published is true and coalesce(grade_ar, '') <> '' and grade_ar not like 'غير مذكور%'$q$)
) stats
group by word;

create unique index search_lexeme_stats_lexeme_idx on public.search_lexeme_stats (lexeme);
grant select on public.search_lexeme_stats to anon, authenticated;

drop materialized view if exists public.search_corpus_size;

create materialized view public.search_corpus_size as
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
  + (select count(*) from public.kids_content
     where published is true and is_active is true
       and (type <> 'story' or metadata->>'age_appropriate' = 'true'))
  + (select count(*) from public.duas where published is true)
  + (select count(*) from public.quran_tafsir)
  + (select count(*) from public.hadiths
     where published is true and coalesce(grade_ar, '') <> '' and grade_ar not like 'غير مذكور%')
)::bigint as total_documents;

grant select on public.search_corpus_size to anon, authenticated;

drop function if exists public.search_library(text, integer);

create function public.search_library(question text, max_rows integer default 8)
returns table (kind text, table_name text, row_data jsonb, rank real, matched text[])
language sql
stable
security definer
set search_path = public, private
as $function$
  -- A query word that appears in a large share of this library cannot select anything;
  -- it only lets long documents outrank the row that answers the question. «ما هي الغيبة؟»
  -- put five tafsir rows that match «ما» and «هي» above every row that matches «الغيبة».
  -- Rarity is measured against the corpus (search_lexeme_stats / search_corpus_size), not
  -- against a hand-written list: a lexeme stays when its idf is within half of the most
  -- selective word in the question. The most selective word always survives, and if the
  -- rule would drop everything the whole question is used unchanged.
  with lex as (
    select distinct lexeme
    from unnest(tsvector_to_array(to_tsvector('simple', private.normalize_arabic_search_text(question)))) as lexeme
  ),
  scored as (
    select l.lexeme,
           coalesce(st.ndoc, 1) as ndoc,
           ln((select total_documents from public.search_corpus_size)::numeric
              / greatest(coalesce(st.ndoc, 1), 1)) as idf
    from lex l
    left join public.search_lexeme_stats st on st.lexeme = l.lexeme
  ),
  kept as (
    select lexeme from scored
    where idf >= 0.5 * (select max(idf) from scored)
  ),
  chosen as (
    select lexeme from kept
    union
    select lexeme from scored where not exists (select 1 from kept)
  ),
  q as (
    select
      to_tsquery('simple', string_agg(lexeme, ' | ' order by lexeme)) as tsq,
      array_agg(lexeme order by lexeme) as lexemes
    from chosen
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
    union all
    select * from (
      -- The hadith corpus joins the same ranking as every other table. A hadith is not
      -- searched by its chain: the chain names the men who carried it, so «عثمان» in an
      -- isnad made a purification hadith a source for a biography. It is ranked on its own
      -- words by the same gate, and only rows that carry their degree are admitted.
      select 'hadith'::text as kind, 'hadiths'::text as table_name, to_jsonb(t) as row_data,
             ts_rank(t.searchable_normalized, q.tsq, 1) as rank,
             array(select unnest(tsvector_to_array(t.searchable_normalized))
                   intersect select unnest(q.lexemes)) as matched
      from public.hadiths t, q
      where q.tsq is not null and t.published and t.searchable_normalized @@ q.tsq
        and coalesce(t.grade_ar, '') <> '' and t.grade_ar not like 'غير مذكور%'
      order by 4 desc limit max_rows
    ) x8
    union all
    select * from (
      -- Kids content is a live surface: the /kids section and the games serve it. It joins the
      -- same ranking under the same visibility contract the Kids pages use, so a child's story
      -- can answer a question about it and an unapproved one never can.
      select 'kids'::text as kind, 'kids_content'::text as table_name, to_jsonb(t) as row_data,
             ts_rank(t.searchable_normalized, q.tsq, 1) as rank,
             array(select unnest(tsvector_to_array(t.searchable_normalized))
                   intersect select unnest(q.lexemes)) as matched
      from public.kids_content t, q
      where q.tsq is not null and t.published and t.is_active
        and t.searchable_normalized @@ q.tsq
        and (t.type <> 'story' or t.metadata->>'age_appropriate' = 'true')
      order by 4 desc limit max_rows
    ) x9
  ) hits
  order by hits.rank desc
  limit 80;
$function$;

revoke all on function public.search_library(text, integer) from public;
grant execute on function public.search_library(text, integer) to anon, authenticated;

-- The corpus statistics are what the query word filter reads, so they are rebuilt in the
-- same transaction that changes the corpus.
refresh materialized view public.search_lexeme_stats;
refresh materialized view public.search_corpus_size;

refresh materialized view public.search_lexeme_stats;
refresh materialized view public.search_corpus_size;
