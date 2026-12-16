-- DO NOT DISPATCH THIS MIGRATION ON THIS INSTANCE.
--
-- Read from supabase_migrations.schema_migrations on 2026-12-15: there is no row for 20261216120000, so
-- this file is pending, and its effect is live in production anyway. The rewrite below is one
-- transaction over every stored vector in public - the work that timed out on this instance - so
-- dispatching it now would re-run it against a database that has already been repaired.
--
-- What replaced it: a batched repair run outside the migration path on 2026-12-14, from 08:36:25Z to
-- 09:44:35Z, 27 batches across 10 tables, recorded in public.search_vector_repair_log. The function and
-- the tag trigger are applied by 20261216120001_article_tags_dual_fold_trigger.sql, which IS recorded,
-- and so is the log table itself (20261216140000).
--
-- Measured in production on 2026-12-15, through the index rather than the helper, on public.quran_ayahs:
--   @@ normalize_arabic_search_text('ءَادَمَ')  -> 15 rows
--   @@ normalize_arabic_search_text('آدم')      -> 15 rows
-- Both spellings reach the same corpus, so the rebuilt vectors are in the index and this file has
-- nothing left to do here.
--
-- On a fresh instance, dispatch it: a single-transaction rewrite of a small corpus is what it was
-- written for. On this instance it must stay unapplied, and this header is the record of that decision
-- rather than a lane's memory.
--
-- Who can dispatch it: docs/db/MIGRATION_DISPATCHERS.md lists every workflow in this repository that can
-- send a migration to production, what each one can apply, and what a blank input does. This file is in
-- none of their lists, and scripts/tests/migration-dispatch-guard.test.mjs fails if it reappears in one.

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
--   «مسءلة» 0 rows                             «مسألة» 20 rows
-- Two spellings of one word, two disjoint corpora, and no way for a reader to know.
--
-- Three steps, in this order. The function loses the standalone hamza; the assertions
-- refuse to touch anything unless the fold took; then every vector built from that
-- function is recomputed, because a stored vector keeps the lexemes it was written with
-- and replacing the function does not rewrite existing rows.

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

-- The dagger alef (U+0670) has no single right answer and this is the part that had to be
-- decided before the rebuild rather than after it. Strip it and «هَٰذَا» matches «هذا» while
-- «كِتَٰب» fails to reach «الكتاب»; map it to an alef and the reverse. Both are real words
-- and both must match, so the index carries both folds of every word and neither is chosen
-- over the other. Each fold is exact; nothing is fuzzy and nothing is scored.
--
-- The second fold comes from a second function rather than from surgery on thirteen
-- definitions: each column's own expression is replayed twice, once as it is and once with
-- the function name swapped, so the two vectors carry the same text and the same weights.
create or replace function private.normalize_arabic_search_text_mapped(input_text text)
returns text
language sql
immutable
parallel safe
set search_path = pg_catalog
as $function$
  select btrim(
    regexp_replace(
      translate(
        replace(
          regexp_replace(
            normalize(lower(coalesce(input_text, '')), NFKC),
            U&'[\0610-\061A\064B-\065F\06D6-\06ED\0640]',
            '',
            'g'
          ),
          U&'\0670',
          U&'\0627'
        ),
        U&'\0622\0623\0625\0671\0649\0626\0624\0621',
        U&'\0627\0627\0627\0627\064A\064A\0648'
      ),
      '[[:space:]]+',
      ' ',
      'g'
    )
  );
$function$;

-- The rebuild below is expensive and pointless if the function did not take. Refuse to
-- touch a single vector unless the two spellings now agree, and check that the hamza is
-- gone rather than turned into an alef: «ءادم» must not come out with two alefs.
do $$
declare
  v_uthmani text := private.normalize_arabic_search_text('ءَادَمَ');
  v_plain   text := private.normalize_arabic_search_text('آدم');
  v_quran   text := private.normalize_arabic_search_text('قرءان');
  v_quran2  text := private.normalize_arabic_search_text('قرآن');
  v_waw     text := private.normalize_arabic_search_text('مؤمن');
begin
  if v_uthmani <> v_plain then
    raise exception 'hamza folding did not take: % <> %', v_uthmani, v_plain;
  end if;
  if v_quran <> v_quran2 then
    raise exception 'hamza folding did not take: % <> %', v_quran, v_quran2;
  end if;
  if v_uthmani <> 'ادم' then
    raise exception 'hamza was not deleted, it was mapped: ءادم -> %', v_uthmani;
  end if;
  if v_waw <> 'مومن' then
    raise exception 'waw-hamza folding broke: مؤمن -> %', v_waw;
  end if;
  raise notice 'hamza folding verified: % = %, % = %, مؤمن -> %', v_uthmani, v_plain, v_quran, v_quran2, v_waw;

  -- The dagger alef, both directions, printed so neither can hide inside a total:
  -- stripping it is right for «هذا» and wrong for «كتاب»; mapping it is the reverse. The
  -- index carries both folds and these two lines are what says so.
  raise notice 'dagger alef strip fold: هذا -> % (want هذا), كتاب -> % (want الكتب)',
    private.normalize_arabic_search_text('هَٰذَا'), private.normalize_arabic_search_text('كِتَٰب');
  raise notice 'dagger alef map fold:   هذا -> % (want هاذا), كتاب -> % (want كتاب)',
    private.normalize_arabic_search_text_mapped('هَٰذَا'), private.normalize_arabic_search_text_mapped('كِتَٰب');

  if private.normalize_arabic_search_text('هَٰذَا') <> 'هذا' then
    raise exception 'strip fold broke هذا';
  end if;
  if private.normalize_arabic_search_text_mapped('كِتَٰب') <> 'كتاب' then
    raise exception 'map fold broke كتاب: %', private.normalize_arabic_search_text_mapped('كِتَٰب');
  end if;
end $$;

do $$
declare
  v record;
  idx record;
begin
  -- The columns to rebuild: every stored generated vector in public.
  create temp table _search_vectors on commit drop as
    select c.relname as tbl, pg_get_expr(d.adbin, d.adrelid) as expr
    from pg_attribute a
    join pg_class c on c.oid = a.attrelid
    join pg_namespace n on n.oid = c.relnamespace
    join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
    where n.nspname = 'public'
      and a.attname = 'searchable_normalized'
      and a.attgenerated = 's';

  -- The indexes to put back: exactly those that depend on the column being dropped, which
  -- is exactly the set PostgreSQL drops with it. Matching on the index definition instead
  -- also caught articles_tags_searchable_normalized_idx, whose name contains the string but
  -- which indexes a different column, and re-creating it failed with "relation already
  -- exists" because that column was never dropped.
  create temp table _search_indexes on commit drop as
    select distinct ci.relname as indexname, pg_get_indexdef(i.indexrelid) as indexdef
    from pg_attribute a
    join pg_class ct on ct.oid = a.attrelid
    join pg_namespace n on n.oid = ct.relnamespace
    join pg_depend d on d.refclassid = 'pg_class'::regclass
                    and d.refobjid = ct.oid
                    and d.refobjsubid = a.attnum
                    and d.classid = 'pg_class'::regclass
    join pg_index i on i.indexrelid = d.objid
    join pg_class ci on ci.oid = d.objid
    where n.nspname = 'public'
      and a.attname = 'searchable_normalized'
      and a.attgenerated = 's';

  for v in select * from _search_vectors loop
    execute format('alter table public.%I drop column searchable_normalized', v.tbl);
  end loop;

  for v in select * from _search_vectors loop
    -- Both folds of the same text, same weights: the column expression as it stands, and
    -- the same expression with the dagger alef mapped instead of stripped.
    execute format(
      'alter table public.%I add column searchable_normalized tsvector generated always as ((%s) || (%s)) stored',
      v.tbl, v.expr,
      regexp_replace(v.expr, 'normalize_arabic_search_text', 'normalize_arabic_search_text_mapped', 'g'));
  end loop;

  for idx in select * from _search_indexes loop
    execute idx.indexdef;
  end loop;
end $$;

-- articles carries a second vector, searchable_tags_normalized, which is maintained by a
-- trigger rather than generated, and search_public_content unions it with the article
-- vector (a.searchable_normalized @@ q OR a.searchable_tags_normalized @@ q). Left alone it
-- keeps the old lexemes and the defect survives for every tag match, so it is recomputed
-- here with both folds. Its index is not touched: the column is not dropped.
--
-- Correction, 13 December: this comment used to say "the same expression its trigger uses".
-- That was false. The trigger still wrote the strip fold only, so every insert and every tag
-- edit undid this backfill one row at a time. The trigger is fixed in
-- 20261216120001_article_tags_dual_fold_trigger.sql, which also recomputes the column again.
-- The sentence described an invariant nobody had checked, and it is why nobody looked.
update public.articles
set searchable_tags_normalized = to_tsvector(
  'simple',
  private.normalize_arabic_search_text(array_to_string(coalesce(tags, '{}'::text[]), ' '))
) || to_tsvector(
  'simple',
  private.normalize_arabic_search_text_mapped(array_to_string(coalesce(tags, '{}'::text[]), ' '))
);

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

  -- The dagger alef: «الكتاب» is written with a dagger in the Uthmani text and with a full
  -- alef in ordinary text. Only the mapped fold can carry it, so this fails if the second
  -- fold did not reach the index.
  select count(*) into v_hits
  from public.quran_ayahs
  where searchable_normalized @@ plainto_tsquery('simple', 'الكتاب');

  if v_hits = 0 then
    raise exception 'rebuilt quran_ayahs cannot find الكتاب: the mapped fold is missing';
  end if;
  raise notice 'rebuilt quran_ayahs answers الكتاب with % rows', v_hits;
end $$;
