-- Search could not match a Uthmani spelling against the ordinary one on any word that
-- carries a standalone hamza, and because this function is the tsvector source the gap
-- was in the index, not only in a helper:
--
--   private.normalize_arabic_search_text('ءَادَمَ') = 'ءادم'
--   private.normalize_arabic_search_text('آدم')      = 'ادم'
--
-- Measured through the public endpoint before this change, same limit:
--   «ءادم» 9 rows (article, surah, content)   «آدم» 11 rows (adds prophet, hadith, story)
--   «قرءان» 18 rows                            «قرآن» 39 rows
-- Two spellings of one name, two different corpora, and no way for a reader to know.
--
-- Two steps, in this order. The function loses the standalone hamza; then every stored
-- vector is rebuilt from its own definition, because a stored generated column keeps the
-- value it was written with and replacing the function does not rewrite existing rows.
-- The definitions and the indexes are read from the catalog rather than retyped here, so
-- the rebuild cannot drift from whatever each table carries today.

create or replace function private.normalize_arabic_search_text(input_text text)
returns text
language sql
immutable
parallel safe
set search_path = pg_catalog
as $function$
  select btrim(
    regexp_replace(
      translate(
        regexp_replace(
          normalize(lower(coalesce(input_text, '')), NFKC),
          U&'[\0610-\061A\064B-\065F\0670\06D6-\06ED\0640]',
          '',
          'g'
        ),
        -- 0621 is listed last, with no target character: translate deletes a source that
        -- has none, and only a trailing source can have none. Put it first instead and every
        -- mapping shifts one place, so «آدم» becomes «ادم» but «ؤ» is the character that gets
        -- deleted and «ء» becomes an alef: «ءادم» normalises to «اادم» and the two spellings
        -- still do not meet. That is the failure this line used to produce.
        U&'\0622\0623\0625\0671\0649\0626\0624\0621',
        U&'\0627\0627\0627\0627\064A\064A\0648'
      ),
      '[[:space:]]+',
      ' ',
      'g'
    )
  );
$function$;

comment on function private.normalize_arabic_search_text(text) is
  'Canonical search-only Arabic normalization: NFKC, diacritic/tatweel removal, alef and ya/hamza normalization, and the standalone hamza dropped so Uthmani and ordinary spellings meet.';

-- The rebuild below is expensive and pointless if the function did not take. Refuse to
-- touch a single vector unless the two spellings now agree.
do $$
declare
  v_uthmani text := private.normalize_arabic_search_text('ءَادَمَ');
  v_plain   text := private.normalize_arabic_search_text('آدم');
  v_quran   text := private.normalize_arabic_search_text('قرءان');
  v_quran2  text := private.normalize_arabic_search_text('قرآن');
begin
  if v_uthmani <> v_plain then
    raise exception 'hamza folding did not take: % <> %', v_uthmani, v_plain;
  end if;
  if v_quran <> v_quran2 then
    raise exception 'hamza folding did not take: % <> %', v_quran, v_quran2;
  end if;
  raise notice 'hamza folding verified: % = %, % = %', v_uthmani, v_plain, v_quran, v_quran2;
end $$;

do $$
declare
  v record;
  i record;
begin
  create temp table _search_vectors on commit drop as
    select c.relname as tbl, pg_get_expr(d.adbin, d.adrelid) as expr
    from pg_attribute a
    join pg_class c on c.oid = a.attrelid
    join pg_namespace n on n.oid = c.relnamespace
    join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
    where n.nspname = 'public'
      and a.attname = 'searchable_normalized'
      and a.attgenerated = 's';

  create temp table _search_indexes on commit drop as
    select indexname, indexdef
    from pg_indexes
    where schemaname = 'public'
      and indexdef ilike '%searchable_normalized%';

  for v in select * from _search_vectors loop
    execute format('alter table public.%I drop column searchable_normalized', v.tbl);
  end loop;

  for v in select * from _search_vectors loop
    execute format(
      'alter table public.%I add column searchable_normalized tsvector generated always as (%s) stored',
      v.tbl, v.expr);
  end loop;

  for i in select * from _search_indexes loop
    execute i.indexdef;
  end loop;
end $$;

-- Fresh statistics so the planner sees the rebuilt vectors.
analyze public.articles;
analyze public.battles;
analyze public.battle_events;
analyze public.companions;
analyze public.companion_stories;
analyze public.duas;
analyze public.hadiths;
analyze public.kids_content;
analyze public.prophets;
analyze public.quran_ayahs;
analyze public.quran_tafsir;
analyze public.scholars;
analyze public.stories;

-- After the rebuild the folded form has to be in the index, or the whole exercise is a
-- slower index with the same gap. «ءادم» occurs in the Quran; its folded lexeme must too.
do $$
declare
  v_hits bigint;
begin
  select count(*) into v_hits
  from public.quran_ayahs
  where searchable_normalized @@ plainto_tsquery('simple', private.normalize_arabic_search_text('ءَادَمَ'));

  if v_hits = 0 then
    raise exception 'rebuilt quran_ayahs has no row for the folded form of ءادم';
  end if;
  raise notice 'rebuilt quran_ayahs answers the folded form with % rows', v_hits;
end $$;
