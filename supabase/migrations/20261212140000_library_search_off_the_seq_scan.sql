-- The companion's library search still times out after the tsquery was parameterised, and
-- the plan now says why.
--
-- Measured on production on 2026-12-12 (read-only, workflow db-explain-companion-search):
--   * the hadiths branch with its ORDER BY ts_rank took 23,876 ms: Seq Scan on hadiths
--     (36,370 rows, 173 MB), 607 rows matched, 35,763 removed by the filter.
--   * the same filter without the ORDER BY took 187 ms, because a LIMIT with no sort can
--     stop after the eighth match.
--   * the same branch on a table the planner does index (quran_tafsir) took 109 ms with a
--     Bitmap Index Scan and 104 rows matched.
--   * the whole function call: 16,986 ms.
-- hadiths has hadiths_searchable_normalized_idx, a GIN index on searchable_normalized where
-- published. The planner simply prefers the seq scan for a tsquery it reads as unselective,
-- and the ORDER BY then makes that scan read the whole table on every question. Under the
-- 8 s statement timeout the caller gets SQLSTATE 57014 and the companion answers «لم أجد في
-- مكتبة ZIKR نصًّا كافيًا» with no sources.
--
-- The fix is to stop the seq scan inside this one function: `set enable_seqscan = off` on
-- the function itself, so it applies to these statements and nothing else. Every branch filters on
-- searchable_normalized @@ v_tsq and every table that carries that column has a GIN index on
-- it, so the planner has an index path for each. Nothing about ranking, the idf word filter,
-- the matched lexemes or the visibility rules changes.

create or replace function public.search_library(question text, max_rows integer default 8)
returns table (kind text, table_name text, row_data jsonb, rank real, matched text[])
language plpgsql
stable
security definer
set search_path = public, private
set enable_seqscan = off
as $function$
declare
  v_tsq tsquery;
  v_lexemes text[];
begin
  -- A query word that appears in a large share of this library cannot select anything; it
  -- only lets long documents outrank the row that answers the question. Rarity is measured
  -- against the corpus (search_lexeme_stats / search_corpus_size), not against a hand list.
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
  )
  select to_tsquery('simple', string_agg(lexeme, ' | ' order by lexeme)),
         array_agg(lexeme order by lexeme)
    into v_tsq, v_lexemes
  from chosen;

  if v_tsq is null then
    return;
  end if;

  return query
  select hits.kind, hits.table_name, hits.row_data, hits.rank, hits.matched
  from (
    (select 'article'::text as kind, 'articles'::text as table_name, to_jsonb(t) as row_data,
            ts_rank(t.searchable_normalized, v_tsq, 1) as rank,
            array(select unnest(tsvector_to_array(t.searchable_normalized))
                  intersect select unnest(v_lexemes)) as matched
     from public.articles t
     where t.published and t.searchable_normalized @@ v_tsq
     order by 4 desc limit max_rows)
    union all
    (select 'battle'::text, 'battles'::text, to_jsonb(t),
            ts_rank(t.searchable_normalized, v_tsq, 1),
            array(select unnest(tsvector_to_array(t.searchable_normalized))
                  intersect select unnest(v_lexemes))
     from public.battles t
     where t.published and t.searchable_normalized @@ v_tsq
     order by 4 desc limit max_rows)
    union all
    (select 'battle'::text, 'battle_events'::text, to_jsonb(t),
            ts_rank(t.searchable_normalized, v_tsq, 1),
            array(select unnest(tsvector_to_array(t.searchable_normalized))
                  intersect select unnest(v_lexemes))
     from public.battle_events t
     where t.searchable_normalized @@ v_tsq
     order by 4 desc limit max_rows)
    union all
    (select 'dua'::text, 'duas'::text, to_jsonb(t),
            ts_rank(t.searchable_normalized, v_tsq, 1),
            array(select unnest(tsvector_to_array(t.searchable_normalized))
                  intersect select unnest(v_lexemes))
     from public.duas t
     where t.published and t.searchable_normalized @@ v_tsq
     order by 4 desc limit max_rows)
    union all
    (select 'companion'::text, 'companions'::text, to_jsonb(t),
            ts_rank(t.searchable_normalized, v_tsq, 1),
            array(select unnest(tsvector_to_array(t.searchable_normalized))
                  intersect select unnest(v_lexemes))
     from public.companions t
     where t.published and t.searchable_normalized @@ v_tsq
     order by 4 desc limit max_rows)
    union all
    (select 'companion'::text, 'companion_stories'::text, to_jsonb(t),
            ts_rank(t.searchable_normalized, v_tsq, 1),
            array(select unnest(tsvector_to_array(t.searchable_normalized))
                  intersect select unnest(v_lexemes))
     from public.companion_stories t
     where t.searchable_normalized @@ v_tsq
     order by 4 desc limit max_rows)
    union all
    (select 'prophet'::text, 'prophets'::text, to_jsonb(t),
            ts_rank(t.searchable_normalized, v_tsq, 1),
            array(select unnest(tsvector_to_array(t.searchable_normalized))
                  intersect select unnest(v_lexemes))
     from public.prophets t
     where t.published and t.searchable_normalized @@ v_tsq
     order by 4 desc limit max_rows)
    union all
    (select 'article'::text, 'quran_tafsir'::text, to_jsonb(t),
            ts_rank(t.searchable_normalized, v_tsq, 1),
            array(select unnest(tsvector_to_array(t.searchable_normalized))
                  intersect select unnest(v_lexemes))
     from public.quran_tafsir t
     where t.searchable_normalized @@ v_tsq
     order by 4 desc limit max_rows)
    union all
    -- The hadith corpus ranks on its own words, under the same gate as every other table,
    -- and only rows that carry their degree are admitted.
    (select 'hadith'::text, 'hadiths'::text, to_jsonb(t),
            ts_rank(t.searchable_normalized, v_tsq, 1),
            array(select unnest(tsvector_to_array(t.searchable_normalized))
                  intersect select unnest(v_lexemes))
     from public.hadiths t
     where t.published and t.searchable_normalized @@ v_tsq
       and coalesce(t.grade_ar, '') <> '' and t.grade_ar not like 'غير مذكور%'
     order by 4 desc limit max_rows)
    union all
    -- Kids content joins under the same visibility contract the Kids pages enforce.
    (select 'kids'::text, 'kids_content'::text, to_jsonb(t),
            ts_rank(t.searchable_normalized, v_tsq, 1),
            array(select unnest(tsvector_to_array(t.searchable_normalized))
                  intersect select unnest(v_lexemes))
     from public.kids_content t
     where t.published and t.is_active
       and t.searchable_normalized @@ v_tsq
       and (t.type <> 'story' or t.metadata->>'age_appropriate' = 'true')
     order by 4 desc limit max_rows)
  ) hits
  order by hits.rank desc
  limit 80;
end;
$function$;

revoke all on function public.search_library(text, integer) from public;
grant execute on function public.search_library(text, integer) to anon, authenticated;
