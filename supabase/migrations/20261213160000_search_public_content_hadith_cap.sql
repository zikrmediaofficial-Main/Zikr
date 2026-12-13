-- Search answers as the function's owner, not as the caller, and the hadith branch caps what it
-- ranks.
--
-- The reader's request reaches this function with the anon key, so it ran as anon, and anon
-- evaluates the row-level policies on every source table. With the policies in play the planner
-- stops inlining the function and every union branch degrades: measured on the live database,
-- search_public_content('الوسوسة', 40) returns 5 rows in 1.1 s as the owner and fails with
-- "57014: canceling statement due to statement timeout" at anon's 3.3 s budget. That failure is
-- what a reader has been getting for every word: /api/search answered 3.3 s and then an empty
-- array, because the route's failed-index branch answers empty rather than loading the corpus.
--
-- SECURITY DEFINER is the fix. It is safe here only because visibility is decided inside the
-- function and not by the policies: every source table that carries a visibility column filters
-- on it in the body (hadiths, duas, articles, content_library, prophets, companions, scholars,
-- stories), and quran_ayahs and quran_surahs have no published column. The search_path is pinned
-- to pg_catalog, which is stricter than the usual "public, pg_temp": no schema on the path can be
-- shadowed by a caller, and every reference in the body is already schema-qualified.
--
-- EXECUTE is revoked from PUBLIC and named per role, so the surface is what is written here and
-- not whatever a default grant happens to leave behind.
CREATE OR REPLACE FUNCTION public.search_public_content(p_query text, p_limit integer DEFAULT 40)
 RETURNS TABLE(id text, type text, label_ar text, title text, subtitle text, href text)
 LANGUAGE sql
 STABLE
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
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
  candidates AS (
    SELECT
      ('quran-' || a.surah_id::text || '-' || a.ayah_number::text) AS id,
      'surah'::text AS type,
      'آية'::text AS label_ar,
      left(coalesce(a.text_uthmani, a.text_ar), 120) AS title,
      ('القرآن الكريم — ' || coalesce(s.name_ar, 'سورة') || ' — آية ' || a.ayah_number::text) AS subtitle,
      ('/quran/' || a.surah_id::text || '/' || a.ayah_number::text) AS href,
      ts_rank_cd(a.searchable_normalized, q.rank_query) AS score
    FROM public.quran_ayahs a
    JOIN public.quran_surahs s ON s.id = a.surah_id
    CROSS JOIN query_terms q
    WHERE char_length(q.normalized) >= 2
      AND numnode(q.query) > 0
      AND a.searchable_normalized @@ q.query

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
    -- The cap goes before the ranking, not after it. A limit applied after an ORDER BY over the
    -- rank bounds the rows returned and not the rows touched, which is why this branch still cost
    -- 22 seconds with a limit already in place: 34,321 hadiths matched, and all of them were
    -- ranked to choose the six the page shows. The cost is the number of matched rows touched,
    -- not the query, and a query can be correct, indexed and slow at the same time.
    --
    -- 56 per book rather than one flat cap, so the candidates are spread across the collections
    -- instead of being the first N in whatever order one table emits. The ceiling is 9 books x
    -- 56 = 504.
    --
    -- No ORDER BY inside the lateral, and that is a measured decision rather than an omission.
    -- The three forms, real function as anon on the live database, الله (34,363 hadith matches):
    -- no ORDER BY 1,345 ms; ORDER BY id 7,790 ms; ORDER BY hadith_number 11,152 ms. Both ordered
    -- forms make each book walk its rows in key order and test each one against the match, so the
    -- scan stops after 56 hits only when the matches happen to be dense in that order. 500 is not
    -- chosen on flatness: a flat 500 rows capped before the rank costs 165 ms for الله and 1,576
    -- ms for الصلاة, and the same shape at 2,000 costs 13,631 ms for الصلاة. The census patch
    -- argued for 500 on flatness and the value is right; the argument is the second-worst word.
    --
    -- What the reader pays for the fast form: which 56 rows per book survive is whatever the plan
    -- emits, so for a word matching more than 56 hadiths in a book the six shown are the best six
    -- of a sample, not the best six of everything, and a very common word can miss its best
    -- matches. A rare word loses nothing, because it never reaches the cap. The page has to say so
    -- when the cap bites, with the count taken from the 501st row.
    --
    -- The other branches are not capped and do not need to be: hadiths is the only branch here
    -- that can match thousands. quran_ayahs is capped by its own six-per-type result rank.
    FROM (
      SELECT s.id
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
        LIMIT 56
      ) s
    ) capped
    JOIN public.hadiths h ON h.id = capped.id
    JOIN public.hadith_books b ON b.id = h.book_id
    CROSS JOIN query_terms q
    WHERE char_length(q.normalized) >= 2
      AND numnode(q.query) > 0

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
  SELECT id,type,label_ar,title,subtitle,href
  FROM ranked
  WHERE type_rank<=6
  ORDER BY score DESC,title
  LIMIT least(greatest(coalesce(p_limit,40),1),40);
$function$;


-- The surface is named, not inherited.
REVOKE ALL ON FUNCTION public.search_public_content(text, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.search_public_content(text, integer) TO anon, authenticated, service_role;

-- Two guards, both fail closed.
--
-- The first is a claim about the function; the second is a claim about its filters. Reading the
-- body says every visibility column is filtered, but reading is not proving, and a definer
-- function that leaks an unpublished row publishes something nobody approved. So the second guard
-- builds the row it needs: a probe story and a probe hadith are inserted with a token that appears
-- nowhere else, the function is asked for that token, and the row must come back while published
-- and must not come back once unpublished. The published half is the control: without it a row
-- that the index never carried would look like a row the filter correctly hid, and the guard would
-- pass while proving nothing.
DO $guard$
DECLARE
  fn oid := 'public.search_public_content(text,integer)'::regprocedure;
  probe text := 'زقفوبطريقالاول';
  probe2 text := 'زقفوبطريقالثاني';
  story_id uuid;
  hadith_id uuid;
  book uuid;
  hits int;
  probe_num text;
BEGIN
  IF NOT (SELECT prosecdef FROM pg_proc WHERE oid = fn) THEN
    RAISE EXCEPTION 'search_public_content is not SECURITY DEFINER';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_proc
    WHERE oid = fn AND proconfig IS NOT NULL AND 'search_path=pg_catalog' = ANY (proconfig)
  ) THEN
    RAISE EXCEPTION 'search_public_content has no pinned search_path';
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_proc p, aclexplode(p.proacl) a
    WHERE p.oid = fn AND a.grantee = 0 AND a.privilege_type = 'EXECUTE'
  ) THEN
    RAISE EXCEPTION 'PUBLIC can still execute search_public_content';
  END IF;

  IF NOT (
    has_function_privilege('anon', fn, 'EXECUTE')
    AND has_function_privilege('authenticated', fn, 'EXECUTE')
    AND has_function_privilege('service_role', fn, 'EXECUTE')
  ) THEN
    RAISE EXCEPTION 'search_public_content is missing a named EXECUTE grant';
  END IF;

  INSERT INTO public.stories (slug, title, content, category, published, is_approved, user_id)
  VALUES ('guard-probe-' || replace(gen_random_uuid()::text, '-', ''), probe, probe, probe, TRUE, TRUE, NULL)
  RETURNING id INTO story_id;

  SELECT count(*) INTO hits FROM public.search_public_content(probe, 40) r WHERE r.id = story_id::text;
  IF hits = 0 THEN
    RAISE EXCEPTION 'probe story % is not returned even while published, so the hidden-row check would prove nothing', story_id;
  END IF;

  UPDATE public.stories SET published = FALSE WHERE id = story_id;

  SELECT count(*) INTO hits FROM public.search_public_content(probe, 40) r WHERE r.id = story_id::text;
  IF hits > 0 THEN
    RAISE EXCEPTION 'search_public_content returned unpublished story %', story_id;
  END IF;

  DELETE FROM public.stories WHERE id = story_id;

  SELECT id INTO book FROM public.hadith_books ORDER BY id LIMIT 1;
  IF book IS NULL THEN
    RAISE EXCEPTION 'no hadith book to attach the probe to';
  END IF;

  -- hadith_number is numeric in practice: a trigger derives the integer hadith_sort from it, so a
  -- word-shaped probe number fails the insert. A nine-digit number in a range no real hadith uses.
  probe_num := (900000000 + (random() * 99999999)::int)::text;
  INSERT INTO public.hadiths (book_id, hadith_number, text_ar, published)
  VALUES (book, probe_num, probe2, TRUE)
  RETURNING id INTO hadith_id;

  SELECT count(*) INTO hits FROM public.search_public_content(probe2, 40) r WHERE r.id = hadith_id::text;
  IF hits = 0 THEN
    RAISE EXCEPTION 'probe hadith % is not returned even while published, so the hidden-row check would prove nothing', hadith_id;
  END IF;

  UPDATE public.hadiths SET published = FALSE WHERE id = hadith_id;

  SELECT count(*) INTO hits FROM public.search_public_content(probe2, 40) r WHERE r.id = hadith_id::text;
  IF hits > 0 THEN
    RAISE EXCEPTION 'search_public_content returned unpublished hadith %', hadith_id;
  END IF;

  DELETE FROM public.hadiths WHERE id = hadith_id;

  RAISE NOTICE 'search_public_content: definer, pinned, granted, and both hidden-row probes held';
END
$guard$;
