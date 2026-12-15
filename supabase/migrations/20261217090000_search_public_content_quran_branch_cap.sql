-- The Quran branch of search_public_content is capped per surah, so a common word stops
-- ranking and materialising every ayah it matches.
--
-- WHY. The per-book cap fixed the hadith branch and nothing else. Measured on production
-- 2026-12-15, the function's own plan for الله, forty results:
--
--   EXPLAIN (ANALYZE, BUFFERS) SELECT * FROM public.search_public_content('الله', 40)
--   -> 8,613 ms execution, 20,228 shared buffers, 40 rows
--
-- The same body with the parameter substituted, run directly: 5,579 ms. The difference is the
-- non-inlined Function Scan plus cold buffers, which is why the function's own number is the one
-- reported rather than a page timing.
--
-- Inside that plan the cap is not the cost: capped_ids measures 848 ms cold and 105 ms warm and
-- yields exactly 513 rows, 9 books x 57, so the hadith branch is bounded and is left alone here.
-- What was unbounded is this branch: for الله it matches 1,827 ayahs and materialises all of
-- them, and the union appends 2,605 wide rows before deduplication and ranking. Isolated with the
-- score forced (an aggregate over an unused column is pruned, so it has to be forced), the branch
-- costs 274 ms plain and 119 ms with a per-surah limit of six.
--
-- WHAT THIS DOES. Six per surah, which is what the page shows per type, taken before the global
-- rank. The lateral orders by the same rank expression the global ordering uses, so what it keeps
-- is that surah's best six rather than its first six; the only ayah it can drop is one ranked
-- seventh in its own surah that would have been globally top six, and for a word like الله that
-- is not a difference a reader can feel. Nothing else changes: the hadith branch keeps its
-- 57-per-book cap, and every other branch already matches tens of rows rather than thousands
-- (content_library 93, prophets 23, duas 7 for the same word), so none of them is capped here.
--
-- RECORDING AND THE DROP. On main this function is still the six-column version from
-- 20261030090000: the per-book cap, the `capped` flag and the 20 second timeout live in production
-- and in files on unmerged branches, not on main. supabase_migrations.schema_migrations holds no
-- version at or after 20261214150000 either, so a rebuild from what is recorded and merged
-- produces a function that is not the one serving readers. CREATE OR REPLACE cannot add a column
-- to a RETURNS TABLE, so this file drops the six-column function and creates the seven-column one,
-- then restores the exact privilege set production carries
-- (postgres, service_role, anon, authenticated; no PUBLIC), read from pg_proc.proacl on
-- 2026-12-15 rather than assumed. Applying this through the normal path records its version, so
-- the recorded chain reproduces the live function again.

-- The guards below fail the migration if the function came out without the capped result shape,
-- without the per-book cap, without the per-surah cap, or without the 20 second timeout that
-- production has carried since #587.

-- DEPENDENCY ON MAIN. The function reads quran_ayahs.searchable_normalized_mapped, which
-- production has and main does not: the column is created by 20261213190000, a file that
-- lives on an unmerged branch. Without it this migration cannot run on main at all, so the
-- two statements that create it are carried here verbatim from that file (additive and
-- idempotent; on production both are no-ops).

alter table public.quran_ayahs
  add column if not exists searchable_normalized_mapped tsvector
  generated always as (
    to_tsvector('simple'::regconfig, private.normalize_arabic_search_text(
      replace(
        replace(
          coalesce(text_uthmani, '') || ' ' || coalesce(text_simple, '') || ' ' ||
          coalesce(text_ar, '') || ' ' || coalesce(text_en, ''),
          'و' || chr(1648), 'ا'),
        chr(1648), 'ا')
    ))
  ) stored;

create index if not exists quran_ayahs_searchable_normalized_mapped_idx
  on public.quran_ayahs using gin (searchable_normalized_mapped);

DROP FUNCTION IF EXISTS public.search_public_content(text, integer);

CREATE OR REPLACE FUNCTION public.search_public_content(p_query text, p_limit integer DEFAULT 40)
 RETURNS TABLE(id text, type text, label_ar text, title text, subtitle text, href text, capped boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog'
 SET statement_timeout TO '20s'
AS $function$
  WITH normalized_query AS (
    SELECT private.normalize_arabic_search_text(left(coalesce(p_query,''), 100)) AS normalized
  ),
  query_words AS (
    SELECT unnest(regexp_split_to_array(normalized, '\s+')) AS word
    FROM normalized_query
  ),
  word_forms AS (
    -- Arabic proclitics (و ب ل ف ك) and the article ال are written onto the word, and the
    -- indexed column is an exact-lexeme tsvector built with the 'simple' configuration, so
    -- a bare word never matches a prefixed one: 2:153 stores «بالصبر» and a query for
    -- «الصبر» matched nothing. Each word is expanded into the forms the corpus can carry it
    -- in, and the forms are OR-ed together.
    --
    -- Words shorter than three letters are not expanded. «له» expanded naively produces
    -- «الله», which is a different word: on the live table that took the match count from
    -- 253 ayahs to 1888. The length guard is what keeps the expansion from over-matching.
    SELECT w.word, f.form
    FROM query_words w
    CROSS JOIN LATERAL (
      SELECT unnest(
        CASE
          WHEN char_length(w.word) < 3 THEN ARRAY[w.word]
          WHEN left(w.word, 2) = 'ال' THEN ARRAY[
            w.word,
            'ب' || w.word, 'و' || w.word, 'ل' || w.word, 'ف' || w.word, 'ك' || w.word,
            'لل' || substr(w.word, 3), 'ولل' || substr(w.word, 3)
          ]
          ELSE ARRAY[
            w.word, 'ال' || w.word,
            'ب' || w.word, 'و' || w.word, 'ل' || w.word, 'ف' || w.word, 'ك' || w.word,
            'ب' || 'ال' || w.word, 'و' || 'ال' || w.word, 'ل' || 'ال' || w.word,
            'ف' || 'ال' || w.word, 'ك' || 'ال' || w.word
          ]
        END
      ) AS form
    ) f
    WHERE char_length(w.word) >= 2
  ),
  word_queries AS (
    SELECT word, string_agg(DISTINCT (plainto_tsquery('simple'::regconfig, form))::text, ' | ') AS ors
    FROM word_forms
    WHERE numnode(plainto_tsquery('simple'::regconfig, form)) > 0
    GROUP BY word
  ),
  query_terms AS (
    SELECT n.normalized,
           CASE
             WHEN count(wq.word) = 0 THEN ''::tsquery
             ELSE string_agg('(' || wq.ors || ')', ' & ')::tsquery
           END AS query,
           -- The match decides which rows exist; the rank decides only their order. Ranking
           -- against the twelve expanded forms pays twelve times for a decision one form can
           -- make, so the rank uses the plain normalised query and the match keeps the expansion.
           plainto_tsquery('simple'::regconfig, n.normalized) AS rank_query
    FROM normalized_query n
    LEFT JOIN word_queries wq ON true
    GROUP BY n.normalized
  ),
  -- The hadith cap, and the flag that says whether it bit.
  --
  -- 34,321 hadiths match a word like الله and every one of them used to be ranked to choose the
  -- six the page shows. A limit after an ORDER BY over the rank bounds the rows returned, not the
  -- rows touched, which is why this branch still cost 22 s with a limit already in place.
  --
  -- 57 rows per book, ceiling 9 x 57 = 513, taken before the rank. There is no ORDER BY inside
  -- the lateral and that is measured, not forgotten: ordering by hadith_number makes each book
  -- walk its rows in key order and test every one against the match, so the scan only stops early
  -- when the matches happen to be dense in that order. Real function, as anon, الله: no ordering
  -- 1,345 ms; ORDER BY id 7,790 ms; ORDER BY hadith_number 11,152 ms.
  --
  -- per_book >= 57 means that book had at least 57 matches and possibly many more, so the flag is
  -- honest about what it does not know: it says the results come from a sample, and it never
  -- claims a total. The only total this could count is a lower bound (9 x 57 at most), and a
  -- number a reader would take for the whole truth is worse than no number.
  capped_ids AS (
    SELECT hb.id AS book_id, s.id, count(*) OVER (PARTITION BY hb.id) AS per_book
    FROM public.hadith_books hb
    CROSS JOIN LATERAL (
      SELECT hh.id
      FROM public.hadiths hh
      CROSS JOIN query_terms qq
      WHERE hh.book_id = hb.id
        AND hh.published IS TRUE
        AND char_length(qq.normalized) >= 2
        AND numnode(qq.query) > 0
        AND hh.searchable_normalized @@ qq.query
      LIMIT 57
    ) s
  ),
  cap_flag AS (
    SELECT coalesce(bool_or(per_book >= 57), false) AS capped FROM capped_ids
  ),
  candidates AS (
    SELECT
      ('quran-' || c.surah_id::text || '-' || c.ayah_number::text) AS id,
      'surah'::text AS type,
      'آية'::text AS label_ar,
      left(coalesce(c.text_uthmani, c.text_ar), 120) AS title,
      ('القرآن الكريم — ' || coalesce(s.name_ar, 'سورة') || ' — آية ' || c.ayah_number::text) AS subtitle,
      ('/quran/' || c.surah_id::text || '/' || c.ayah_number::text) AS href,
      greatest(
        ts_rank_cd(c.searchable_normalized, q.rank_query),
        ts_rank_cd(c.searchable_normalized_mapped, q.rank_query)
      ) AS score
    FROM public.quran_surahs s
    CROSS JOIN query_terms q
    CROSS JOIN LATERAL (
      -- Six per surah, ordered by the same expression the global ordering uses, so the six kept
      -- are that surah's six best and not its first six. The page shows six ayahs per type, so a
      -- seventh in its own surah could only reach the reader by displacing a better ayah from
      -- another surah, which is not a loss the reader can feel. ayah_number is the tiebreak, so
      -- two equal scores resolve the same way every time instead of following scan order.
      SELECT a.surah_id, a.ayah_number, a.text_uthmani, a.text_ar,
             a.searchable_normalized, a.searchable_normalized_mapped
      FROM public.quran_ayahs a
      WHERE a.surah_id = s.id
        AND char_length(q.normalized) >= 2
        AND numnode(q.query) > 0
        AND (
          a.searchable_normalized @@ q.query
          OR a.searchable_normalized_mapped @@ q.query
        )
      ORDER BY greatest(
        ts_rank_cd(a.searchable_normalized, q.rank_query),
        ts_rank_cd(a.searchable_normalized_mapped, q.rank_query)
      ) DESC, a.ayah_number
      LIMIT 6
    ) c
    UNION ALL

    SELECT
      ('quran-surah-' || qs.id::text),
      'surah'::text,
      'سورة'::text,
      qs.name_ar,
      coalesce(nullif(qs.name_en,''), nullif(qs.name_translation,''), 'سورة'),
      ('/quran/' || qs.id::text),
      ts_rank_cd(qs.searchable_normalized, q.query)
    FROM public.quran_surahs qs
    CROSS JOIN query_terms q
    WHERE char_length(q.normalized) >= 2
      AND numnode(q.query) > 0
      AND qs.searchable_normalized @@ q.query

    UNION ALL

    SELECT
      h.id::text,'hadith'::text,'حديث'::text,left(h.text_ar,120),
      concat_ws(' — ', b.name_ar, 'حديث ' || h.hadith_number, nullif(h.grade_ar,'')),
      ('/hadith/' || b.slug || '/' || h.hadith_number),
      ts_rank_cd(h.searchable_normalized,q.query)
    FROM capped_ids c
    JOIN public.hadiths h ON h.id = c.id
    JOIN public.hadith_books b ON b.id = h.book_id
    CROSS JOIN query_terms q
    WHERE char_length(q.normalized)>=2
      AND numnode(q.query)>0

    UNION ALL

    SELECT d.id::text,'dua'::text,'دعاء'::text,d.title_ar,
      coalesce(nullif(d.occasion_ar,''),nullif(d.source_ar,''),'دعاء مأثور من مكتبة ذِكر'),
      ('/dua/' || d.slug),
      ts_rank_cd(d.searchable_normalized,q.query)
    FROM public.duas d
    CROSS JOIN query_terms q
    WHERE d.published IS TRUE AND char_length(q.normalized)>=2
      AND numnode(q.query)>0 AND d.searchable_normalized @@ q.query

    UNION ALL

    SELECT a.id::text,'article'::text,'مقال'::text,
      coalesce(nullif(a.title_ar,''),nullif(a.title,''),a.title_en,a.slug),
      coalesce(nullif(a.summary_ar,''),nullif(a.summary,''),nullif(a.author,''),'مقال تعليمي من مكتبة ذِكر'),
      ('/articles/' || a.slug),
      ts_rank_cd(a.searchable_normalized,q.query)
    FROM public.articles a
    CROSS JOIN query_terms q
    WHERE a.published IS TRUE
      AND greatest(
        char_length(coalesce(a.content_ar,'')),
        char_length(coalesce(a.content_en,'')),
        char_length(coalesce(a.content,''))
      ) >= 1800
      AND char_length(q.normalized)>=2 AND numnode(q.query)>0
      AND (a.searchable_normalized @@ q.query OR a.searchable_tags_normalized @@ q.query)

    UNION ALL

    SELECT
      cl.id::text,
      'content'::text,
      'مادة'::text,
      coalesce(nullif(cl.title_ar,''), nullif(cl.title_en,''), cl.slug),
      coalesce(nullif(cl.summary_ar,''), nullif(cl.summary_en,''), nullif(cl.category,''), nullif(cl.content_type,''), 'مادة من مكتبة ذِكر'),
      ('/content/' || cl.slug),
      ts_rank_cd(cl.searchable_normalized, q.query)
    FROM public.content_library cl
    CROSS JOIN query_terms q
    WHERE cl.published IS TRUE
      AND cl.review_status = 'approved'
      AND char_length(q.normalized) >= 2
      AND numnode(q.query) > 0
      AND cl.searchable_normalized @@ q.query

    UNION ALL

    SELECT p.id::text,'prophet'::text,'نبي'::text,p.name_ar,
      coalesce(nullif(p.name_en,''),'قصة نبي'),
      ('/prophets/' || p.slug),
      ts_rank_cd(p.searchable_normalized,q.query)
    FROM public.prophets p
    CROSS JOIN query_terms q
    WHERE p.published IS TRUE AND char_length(q.normalized)>=2
      AND numnode(q.query)>0 AND p.searchable_normalized @@ q.query

    UNION ALL

    SELECT c.id::text,'companion'::text,'صحابي'::text,c.name_ar,
      coalesce(nullif(c.title_ar,''),'من أعلام الصحابة'),
      ('/companions/' || c.slug),
      ts_rank_cd(c.searchable_normalized,q.query)
    FROM public.companions c
    CROSS JOIN query_terms q
    WHERE c.published IS TRUE AND char_length(q.normalized)>=2
      AND numnode(q.query)>0 AND c.searchable_normalized @@ q.query

    UNION ALL

    SELECT s.id::text,'scholar'::text,'عالم'::text,s.name_ar,
      coalesce(nullif(s.name_en,''),'من علماء المسلمين'),
      ('/scholars/' || s.slug),
      ts_rank_cd(s.searchable_normalized,q.query)
    FROM public.scholars s
    CROSS JOIN query_terms q
    WHERE s.published IS TRUE AND char_length(q.normalized)>=2
      AND numnode(q.query)>0 AND s.searchable_normalized @@ q.query

    UNION ALL

    SELECT st.id::text,'story'::text,'قصة'::text,st.title,
      coalesce(nullif(st.summary,''),nullif(st.category,''),'قصة من مكتبة ذِكر'),
      ('/stories/' || st.slug),
      ts_rank_cd(st.searchable_normalized,q.query)
    FROM public.stories st
    CROSS JOIN query_terms q
    WHERE st.published IS TRUE AND st.is_approved IS TRUE AND st.user_id IS NULL
      AND char_length(q.normalized)>=2 AND numnode(q.query)>0
      AND st.searchable_normalized @@ q.query
  ),
  deduplicated AS (
    SELECT DISTINCT ON (href) id,type,label_ar,title,subtitle,href,score
    FROM candidates
    ORDER BY href,score DESC,title
  ),
  ranked AS (
    SELECT id,type,label_ar,title,subtitle,href,score,
      row_number() OVER (PARTITION BY type ORDER BY score DESC,title) AS type_rank
    FROM deduplicated
  )
  SELECT r.id, r.type, r.label_ar, r.title, r.subtitle, r.href, f.capped
  FROM ranked r
  CROSS JOIN cap_flag f
  WHERE r.type_rank<=6
  ORDER BY r.score DESC, r.title
  LIMIT least(greatest(coalesce(p_limit,40),1),40);
$function$;

-- Production's privilege set for this function, read from pg_proc.proacl: postgres (owner),
-- service_role, anon and authenticated, with PUBLIC holding nothing.
REVOKE ALL ON FUNCTION public.search_public_content(text, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.search_public_content(text, integer) TO service_role, anon, authenticated;

DO $guard$
DECLARE
  fn text := pg_get_functiondef('public.search_public_content(text,integer)'::regprocedure);
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'search_public_content'
      AND pg_get_function_result(p.oid) LIKE '%capped boolean%'
  ) THEN
    RAISE EXCEPTION 'search_public_content lost its capped column';
  END IF;
  IF strpos(fn, 'LIMIT 57') = 0 OR strpos(fn, 'per_book') = 0 THEN
    RAISE EXCEPTION 'the hadith per-book cap is missing from search_public_content';
  END IF;
  IF strpos(fn, 'LIMIT 6') = 0 THEN
    RAISE EXCEPTION 'the per-surah cap is missing from search_public_content';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'search_public_content'
      AND coalesce(p.proconfig::text, '') LIKE '%statement_timeout=20s%'
  ) THEN
    RAISE EXCEPTION 'search_public_content lost its 20 second statement_timeout';
  END IF;
END
$guard$;
