-- Arabic glues its prepositions and pronouns onto the word: «لتيسير» is «تيسير» with a
-- ل in front, «دروسها» is «دروس» with a ها behind. The corpus holds the bare word, so the
-- lookup strips those affixes before asking whether the library holds it. «عرفة» carries
-- no affix and the library has no such word, so it stays missing and the question refuses.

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
  forms as (
    select a.lexeme as asked,
           a.lexeme as form
    from asked a
    union
    select a.lexeme,
           regexp_replace(a.lexeme, '^(وال|بال|فال|كال|لل|ال|و|ف|ب|ل|ك|س)', '')
    from asked a
    where length(regexp_replace(a.lexeme, '^(وال|بال|فال|كال|لل|ال|و|ف|ب|ل|ك|س)', '')) >= 3
    union
    select a.lexeme,
           regexp_replace(a.lexeme, '(ها|هم|هن|كم|نا|ه|ك|ين|ون|ات)$', '')
    from asked a
    where length(regexp_replace(a.lexeme, '(ها|هم|هن|كم|نا|ه|ك|ين|ون|ات)$', '')) >= 3
  ),
  held as (
    select f.asked,
           coalesce(max(s.ndoc), 0)::bigint as documents
    from forms f
    left join public.search_lexeme_stats s
      on s.ndoc > 0
     and (
       s.lexeme = f.form
       or (length(s.lexeme) >= 4 and f.form like s.lexeme || '%')
       or (length(f.form) >= 4 and s.lexeme like f.form || '%')
     )
    group by f.asked
  )
  select h.asked as lexeme,
         h.documents,
         ln(1 + ((select total_documents from public.search_corpus_size)::numeric / (1 + h.documents)))::real as idf
  from held h;
$function$;

revoke all on function public.question_lexemes(text) from public;
grant execute on function public.question_lexemes(text) to anon, authenticated;
