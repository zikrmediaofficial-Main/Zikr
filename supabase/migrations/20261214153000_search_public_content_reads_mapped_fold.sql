-- search_public_content reads the dagger-alef fold as well as the strip fold, and the
-- statement_timeout that production already carries is written down at last.
--
-- Two facts in one file, deliberately.
--
-- 1. THE FIX. private.normalize_arabic_search_text deletes the dagger alef (U+0670), so a
--    word the Uthmani text writes with one is stored without it. A reader typing the ordinary
--    spelling asks for a form the strip column cannot answer. Measured through the live API on
--    2026-12-14: q=الصلاة returned 0 ayahs, while the mapped column on the same table, which
--    reads the dagger as an alef instead of deleting it, answers that query with 55 rows.
--    Neither fold is right alone: strip answers «هذا» (182 ayahs) where mapped answers 0, and
--    mapped answers «الصلاة» (55) where strip answers 0. So the Quran branch matches either
--    column and ranks by the greater of the two scores, rather than choosing a fold.
--
--    Only public.quran_ayahs has a mapped column today. Every other table is strip-only by
--    omission rather than by decision; that is recorded in supabase/REMOTE_MIGRATION_LEDGER.md
--    and is not fixed here.
--
-- 2. THE DRIFT. Production's search_public_content carries `SET statement_timeout TO '20s'`,
--    which no migration in this repository defines. It went live on 2026-12-14 with #587 (the
--    per-function 20 second timeout that replaced an 8 second statement_timeout sitting under
--    a 12 second app guard) and was verified from outside, but it was never written down.
--    Rebuilding production from the repository would therefore have silently removed the
--    timeout that stops a slow search from hanging a request. This file takes the live
--    definition as its base, so the header is preserved rather than re-invented, and the guard
--    below fails if it is missing.
--
-- The body is otherwise byte-identical to the live function read from production on
-- 2026-12-14 (pg_get_functiondef, length 10431, md5 21445908c984b228da0f941b11ce51f5), with the
-- two edits above.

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
      ('quran-' || a.surah_id::text || '-' || a.ayah_number::text) AS id,
      'surah'::text AS type,
      'آية'::text AS label_ar,
      left(coalesce(a.text_uthmani, a.text_ar), 120) AS title,
      ('القرآن الكريم — ' || coalesce(s.name_ar, 'سورة') || ' — آية ' || a.ayah_number::text) AS subtitle,
      ('/quran/' || a.surah_id::text || '/' || a.ayah_number::text) AS href,
      greatest(
        ts_rank_cd(a.searchable_normalized, q.rank_query),
        ts_rank_cd(a.searchable_normalized_mapped, q.rank_query)
      ) AS score
    FROM public.quran_ayahs a
    JOIN public.quran_surahs s ON s.id = a.surah_id
    CROSS JOIN query_terms q
    WHERE char_length(q.normalized) >= 2
      AND numnode(q.query) > 0
      AND (
        a.searchable_normalized @@ q.query
        OR a.searchable_normalized_mapped @@ q.query
      )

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

-- Fail closed. A function that lost the timeout, or that still reads one column, is worse than
-- no change: the first silently reintroduces the hang, the second silently reintroduces the
-- missing word.
DO $guard$
DECLARE
  fn oid := 'public.search_public_content(text,integer)'::regprocedure;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_proc WHERE oid = fn AND proconfig IS NOT NULL
      AND 'statement_timeout=20s' = ANY (proconfig)
  ) THEN
    RAISE EXCEPTION 'search_public_content lost its 20s statement_timeout';
  END IF;

  IF NOT (SELECT prosecdef FROM pg_proc WHERE oid = fn) THEN
    RAISE EXCEPTION 'search_public_content is not SECURITY DEFINER';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_proc WHERE oid = fn AND proconfig IS NOT NULL
      AND 'search_path=pg_catalog' = ANY (proconfig)
  ) THEN
    RAISE EXCEPTION 'search_public_content has no pinned search_path';
  END IF;

  IF NOT (SELECT bool_and(pg_get_function_result(fn) LIKE '%capped boolean%')) THEN
    RAISE EXCEPTION 'search_public_content lost the capped column';
  END IF;

  IF position('searchable_normalized_mapped' in pg_get_functiondef(fn)) = 0 THEN
    RAISE EXCEPTION 'search_public_content still reads the strip fold only';
  END IF;
END
$guard$;
