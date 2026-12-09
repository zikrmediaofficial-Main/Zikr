-- يوم عرفة: the library held nothing, and the hadith corpus was searched without a ranker.
--
-- Two defects, one measurement. «ما فضل صيام يوم عرفة؟» returned articles about فضل الذكر and
-- tafsir rows that match «فضل» alone, because no row in the library contains «عرفة»: 6933
-- documents, and the word occurs in none of them. The companion refused, which was correct.
--
-- Filling the hole alone would not have fixed it. The companion's hadith path queried a single
-- word (the first question word not on a hand-written topic list) and ordered the result by
-- hadith_number ascending. For «من هو عثمان بن عفان؟» that word is «عثمان», so a purification
-- hadith whose only link to the question is a narrator in its chain arrived with the block;
-- for an عرفة question the same path searched «صيام», never «عرفة». Book order is not
-- relevance, and a chain of transmission is not a subject.
--
-- So this migration does two things.
--
-- 1. Inserts the two authentic hadiths on the day. The wording was copied from dorar.net's own
--    record (الموسوعة الحديثية) and read again on sunnah.com; the two agree on the number and
--    the book:
--      صحيح مسلم 1162 — fasting the day, كتاب الصيام، أبو قتادة، [صحيح]
--      صحيح مسلم 1348 — more people freed from the Fire than on any other day, كتاب الحج،
--                       عائشة، [صحيح]
--    1162's record is the long أبو قتادة conversation with عمر, so the row carries the part
--    about عرفة with a leading ellipsis rather than a condensed retelling. 1348 is its full
--    matn. Neither wording was written from memory and neither is paraphrased.
--
-- 2. Adds the hadith corpus to public.search_library, so a hadith is ranked by the same
--    function as every other table: the question's own words, the corpus idf gate that drops
--    words too common to select anything, and ts_rank over the row's own tsvector. No new
--    per-kind rule; the rows pass the same gate as articles and biographies, and the app
--    drops its separate hadith query.
--
--    Only rows that carry their degree are admitted: a hadith whose own record says the source
--    does not mention its grading cannot be shown to a reader as evidence, so
--    «غير مذكور في سجل المصدر» stays out of the ranked pool.
--
-- Measured after applying, on the live library: «ما فضل صيام يوم عرفة؟» leads with صحيح مسلم
-- 1162; «من هو عثمان بن عفان؟» leads with the biography «ذو النورين», and جامع الترمذي 104 is
-- no longer in the pool at all.

insert into public.hadiths (book_id, hadith_number, text_ar, narrator_ar, grade_ar, ref, chapter, published)
select '153eb269-47c8-4d4a-992c-368cb10c4d8d'::uuid,
       '1162',
       $matn$…صيامُ يومِ عَرَفةَ أحتَسِبُ على اللهِ أن يُكَفِّرَ السَّنةَ التي قَبلَه، والسَّنةَ التي بَعدَه، وصيامُ يومِ عاشوراءَ أحتَسِبُ على اللهِ أن يُكَفِّرَ السَّنةَ التي قَبلَه.$matn$,
       'أبو قتادة الحارث بن ربعي',
       'صحيح — صحيح مسلم 1162',
       'صحيح مسلم 1162 — كتاب الصيام، باب استحباب صيام ثلاثة أيام من كل شهر وصوم يوم عرفة وعاشوراء والاثنين والخميس — dorar.net (الموسوعة الحديثية) و sunnah.com/muslim:1162',
       'باب استحباب صيام ثلاثة أيام من كل شهر وصوم يوم عرفة وعاشوراء',
       true
where not exists (
  select 1 from public.hadiths
  where book_id = '153eb269-47c8-4d4a-992c-368cb10c4d8d'::uuid and hadith_number = '1162'
);

insert into public.hadiths (book_id, hadith_number, text_ar, narrator_ar, grade_ar, ref, chapter, published)
select '153eb269-47c8-4d4a-992c-368cb10c4d8d'::uuid,
       '1348',
       $matn$ما مِن يَومٍ أكثَرَ مِن أن يُعتِقَ اللهُ فيه عَبدًا مِنَ النَّارِ مِن يَومِ عَرَفةَ، وإنَّه لَيَدنو ثُمَّ يُباهي بهِمُ المَلائِكةَ، فيَقولُ: ما أرادَ هؤلاء؟$matn$,
       'عائشة أم المؤمنين',
       'صحيح — صحيح مسلم 1348',
       'صحيح مسلم 1348 — كتاب الحج، باب في فضل الحج والعمرة ويوم عرفة — dorar.net (الموسوعة الحديثية) و sunnah.com/muslim:1348',
       'باب في فضل الحج والعمرة ويوم عرفة',
       true
where not exists (
  select 1 from public.hadiths
  where book_id = '153eb269-47c8-4d4a-992c-368cb10c4d8d'::uuid and hadith_number = '1348'
);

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
