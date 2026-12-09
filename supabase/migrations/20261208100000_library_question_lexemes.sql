-- The gate needs the one signal the ranking function keeps to itself: how common each of
-- the question's words is in this library. A row that only repeats common words is not
-- about the question, however high it ranks. Read-only, one row per distinct lexeme.

create or replace function public.question_lexemes(question text)
returns table (lexeme text, documents bigint, idf real)
language sql
stable
security definer
set search_path = public, private
as $function$
  select l.lexeme,
         coalesce(s.ndoc, 0)::bigint as documents,
         ln(1 + ((select total_documents from public.search_corpus_size)::numeric / (1 + coalesce(s.ndoc, 0))))::real as idf
  from (
    select distinct lexeme
    from unnest(tsvector_to_array(to_tsvector('simple', private.normalize_arabic_search_text(question)))) as lexeme
  ) l
  left join public.search_lexeme_stats s on s.lexeme = l.lexeme;
$function$;

revoke all on function public.question_lexemes(text) from public;
grant execute on function public.question_lexemes(text) to anon, authenticated;
