-- The corpus statistics the gate reads must count the corpus the ranking searches.
--
-- 20261208190000 added the hadith table to public.search_library, but the two matviews that
-- supply the idf numbers and the "does this library hold the word at all" answer still covered
-- only the twelve tables they were built from. «عرفة» therefore existed in a row the ranking
-- could return and in no statistic the gate could see: the app asked the statistics whether the
-- library holds the question's words, got nothing for «عرفة», and refused before the ranked
-- row was ever read. Measured live: the refusal «لم أجد في مكتبة ZIKR نصًّا كافيًا لهذا السؤال»
-- on «ما فضل صيام يوم عرفة؟» with the two hadiths already in the table and already ranked.
--
-- One corpus, one count: both matviews now take the same rows the ranker admits, including the
-- hadith rows that carry their degree and excluding the ones whose own record says the source
-- does not mention the grading.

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
  union all select * from ts_stat('select searchable_normalized from public.kids_content where published is true')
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
  + (select count(*) from public.kids_content where published is true)
  + (select count(*) from public.duas where published is true)
  + (select count(*) from public.quran_tafsir)
  + (select count(*) from public.hadiths
     where published is true and coalesce(grade_ar, '') <> '' and grade_ar not like 'غير مذكور%')
)::bigint as total_documents;

grant select on public.search_corpus_size to anon, authenticated;

refresh materialized view public.search_lexeme_stats;
refresh materialized view public.search_corpus_size;
