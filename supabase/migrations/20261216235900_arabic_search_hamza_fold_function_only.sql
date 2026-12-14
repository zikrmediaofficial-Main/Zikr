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


-- ---------------------------------------------------------------------------------------
-- THIS FILE IS THE FIRST HALF OF 20261216120000, SPLIT OUT ON PURPOSE.
--
-- The full file also drops and re-adds the stored generated vectors and recomputes them.
-- On 2026-12-14 at 00:57Z that rewrite was cancelled by the statement timeout on
-- public.quran_tafsir, on a database already at 96% CPU, and the whole transaction rolled
-- back. Replacing the function is cheap and makes every write from here on correct; the
-- recompute is a table rewrite and does not belong in the same transaction as a 3am fix.
--
-- So: this file replaces both fold functions and asserts they behave. The stored vectors
-- that already exist keep the lexemes they were written with, so the split spellings stay
-- split until the recompute runs. That recompute is a batched, resumable, paced script
-- rather than a migration, and it is the second half.
-- ---------------------------------------------------------------------------------------
