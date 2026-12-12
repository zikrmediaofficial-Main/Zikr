-- The companion's library search stopped finding anything on 2026-12-12, and the cause is
-- the query plan, not the corpus.
--
-- Measured on production, signed out, from a real keyboard:
--   * search_library('ما هي الغيبة؟')      -> SQLSTATE 57014, statement timeout (8.3 s, twice)
--   * search_library('ما حكم التدخين؟')     -> SQLSTATE 57014, statement timeout
--   * search_library('ما حكم صلاة الوتر؟')  -> SQLSTATE 57014, statement timeout
-- The RPC is the only way the retriever reaches the library (retrieveLibrary -> searchLibrary),
-- so every one of those questions reached the model with zero library sources. The companion
-- then refused, honestly, with «لم أجد في مكتبة ZIKR نصًّا كافيًا لهذا السؤال» and no sources —
-- the right answer to the wrong question, because the library was never read.
--
-- The same tables answer in under a second when the tsquery reaches them as a value:
--   GET /rest/v1/hadiths?searchable_normalized=fts.(الغيبة | هي)&published=is.true
--   -> 200, 0.41 s, 614 rows; duas 1 row; articles 153; quran_tafsir 104.
-- So the index is healthy and the match sets are small. What is slow is the function's own
-- shape: the question's tsquery is built inside a CTE and consumed as a join column
-- (`from public.hadiths t, q where t.searchable_normalized @@ q.tsq`), which the planner
-- cannot turn into a GIN index condition. It reads every row of every table instead, and the
-- hadith corpus alone is 36,370 published rows of wide text. That was survivable when the
-- function was written; the corpus has grown since, and the scan now crosses the 8 s ceiling,
-- so the function returns an error instead of rows.
--
-- The fix keeps the ranking, the idf word filter, the visibility contracts and the matched
-- lexemes exactly as they were, and changes only how the tsquery reaches the tables: it is
-- computed once into a plpgsql variable, so each branch compares `searchable_normalized @@
-- v_tsq` against a parameter and the GIN indexes are used. No table, filter or rule is
-- dropped, and no word list is added.

create or replace function public.search_library(question text, max_rows integer default 8)
returns table (kind text, table_name text, row_data jsonb, rank real, matched text[])
language plpgsql
stable
security definer
set search_path = public, private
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
