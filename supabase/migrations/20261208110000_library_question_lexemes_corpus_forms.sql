-- A question word counts as held by the library when the library holds it under the
-- affixes Arabic puts on it: «دروسها» is «دروس» (17 rows), «لتيسير» is «تيسير» (6 rows).
-- The bridge has to be the corpus's own vocabulary, so the corpus decides it here rather
-- than in the app. «عرفة» still finds nothing: no shorter word in the library that «عرفة»
-- is built on, and «المعرفة» is a different word, not a form of it.

create or replace function public.question_lexemes(question text)
returns table (lexeme text, documents bigint, idf real)
language sql
stable
security definer
set search_path = public, private
as $function$
  with asked as (
    select distinct lexeme
    from unnest(tsvector_to_array(to_tsvector('simple', private.normalize_arabic_search_text(question)))) as lexeme
  ),
  held as (
    select a.lexeme as asked,
           coalesce(max(s.ndoc), 0)::bigint as documents
    from asked a
    left join public.search_lexeme_stats s
      on s.ndoc > 0
     and (
       s.lexeme = a.lexeme
       or (length(s.lexeme) >= 4 and a.lexeme like s.lexeme || '%')
       or (length(a.lexeme) >= 4 and s.lexeme like a.lexeme || '%')
     )
    group by a.lexeme
  )
  select h.asked as lexeme,
         h.documents,
         ln(1 + ((select total_documents from public.search_corpus_size)::numeric / (1 + h.documents)))::real as idf
  from held h;
$function$;

revoke all on function public.question_lexemes(text) from public;
grant execute on function public.question_lexemes(text) to anon, authenticated;
