-- migration: concurrent
--
-- Search reads its indexes again, and stops re-reading every matching hadith by primary key.
--
-- Read from production on 2026-12-22 (pg_indexes, pg_stat_user_indexes, EXPLAIN ANALYZE of the
-- function body), because the question was whether the slowness was missing indexes or the code:
--
--   hadiths_searchable_normalized_full_idx   present, valid, 16 MB, 1,975 scans, last 2026-12-21
--   hadiths_text_ar_trgm_full_idx            present, valid, 32 MB
--   quran_ayahs_searchable_normalized_idx    ABSENT - only the _mapped column was indexed
--   articles_searchable_normalized_idx       ABSENT
--   articles_searchable_tags_normalized_idx  ABSENT
--
-- So the hadith indexes the 2026-12-19 work built are there and are being used; the two tables the
-- quran and article branches read had no index on the column those branches match. Measured with
-- EXPLAIN ANALYZE on the function body for q=الصلاة, before and after the three indexes below:
--
--   before  9,319 ms   quran branch 4,526 ms (114 per-surah index scans, filter never index-served)
--                      articles 1,621 ms (seq scan, no index), hadith 2,400 ms
--   after   1,871 ms   quran branch   149 ms (BitmapOr of the two GIN indexes, 1.2 ms per surah)
--                      articles    68 ms, hadith 1,329 ms
--
-- The remaining 1.3 s of hadith was the branch reading every matching row a second time by primary
-- key: capped_ids kept only `id`, so the select re-joined public.hadiths for 420 rows carrying
-- 24 KB of text and vectors each. Carrying the five columns the select needs out of the lateral
-- that already has the row removes that pass. Same rows, same predicates, same order.
--
--   after that change:  q=الصلاة 140 ms, q=الله 297 ms, q=الزكاة ~330 ms, no-match 126 ms
--
-- Parity was checked by running the old function and the new body side by side on production and
-- diffing the JSON, ordered by id: الصلاة (26 rows), الله (40), الزكاة (22), prayer (23),
-- زززززز (0) - identical in every case.
--
-- The function keeps its 5 s statement_timeout. It is not what makes this fast; the indexes and
-- the removed re-read are. Lowering it is a separate change, argued from the numbers above.

create index concurrently if not exists quran_ayahs_searchable_normalized_idx
  on public.quran_ayahs using gin (searchable_normalized);

create index concurrently if not exists articles_searchable_normalized_idx
  on public.articles using gin (searchable_normalized);

create index concurrently if not exists articles_searchable_tags_normalized_idx
  on public.articles using gin (searchable_tags_normalized);

CREATE OR REPLACE FUNCTION public.search_public_content(p_query text, p_limit integer DEFAULT 40)
 RETURNS TABLE(id text, type text, label_ar text, title text, subtitle text, href text, capped boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog'
 SET statement_timeout TO '5s'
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
    SELECT hb.id AS book_id, s.id, s.text_ar, s.hadith_number, s.grade_ar, s.searchable_normalized,
           count(*) OVER (PARTITION BY hb.id) AS per_book
    FROM public.hadith_books hb
    CROSS JOIN LATERAL (
      SELECT hh.id, hh.text_ar, hh.hadith_number, hh.grade_ar, hh.searchable_normalized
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
      c.id::text,'hadith'::text,'حديث'::text,left(c.text_ar,120),
      concat_ws(' — ', b.name_ar, 'حديث ' || c.hadith_number, nullif(c.grade_ar,'')),
      ('/hadith/' || b.slug || '/' || c.hadith_number),
      ts_rank_cd(c.searchable_normalized,q.query)
    FROM capped_ids c
    JOIN public.hadith_books b ON b.id = c.book_id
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
  ),
  -- One article, one row.
  --
  -- public.articles and public.content_library both carry editorial articles, and migration
  -- 20261218120000 moved the code-only articles into content_library while their rows stayed in
  -- articles. So the same slug is returned twice, once at /articles/{slug} and once at
  -- /content/{slug}, and a reader sees two cards for one piece. Measured on production
  -- 2026-12-19 with q=الزكاة: zakat-digital-guidance and zikr-article-expansion-12 each appeared
  -- twice, reproducibly, and the page-level dedupe could not catch it because both rows come from
  -- this function rather than from two different sources.
  --
  -- The key is the slug for the three article-shaped types and the id for everything else, so the
  -- dedupe touches nothing but the case that is broken. Where both rows survive the per-type cap,
  -- the higher-scoring one wins and a tie goes to the content_library row, because /content/ is the
  -- surface the library now uses.
  deduped AS (
    SELECT DISTINCT ON (dedupe_key)
      r.id, r.type, r.label_ar, r.title, r.subtitle, r.href, r.capped, r.score
    FROM (
      SELECT r.id, r.type, r.label_ar, r.title, r.subtitle, r.href, r.score, r.type_rank,
        f.capped,
        CASE
          WHEN r.type IN ('article', 'content', 'library')
            THEN regexp_replace(r.href, '^/(articles|content|library)/', '')
          ELSE r.id
        END AS dedupe_key,
        CASE r.type WHEN 'content' THEN 0 WHEN 'article' THEN 1 ELSE 0 END AS type_preference
      FROM ranked r
      CROSS JOIN cap_flag f
      WHERE r.type_rank<=6
    ) r
    ORDER BY dedupe_key, r.score DESC, r.type_preference, r.title
  )
  SELECT id, type, label_ar, title, subtitle, href, capped
  FROM deduped
  ORDER BY score DESC, title
  LIMIT least(greatest(coalesce(p_limit,40),1),40);
$function$;

comment on function public.search_public_content(text, integer) is
  'Public search across the corpus. 2026-12-22: the quran and article branches match columns that had no GIN index (quran_ayahs.searchable_normalized, articles.searchable_normalized, articles.searchable_tags_normalized), and the hadith branch re-read every capped row by primary key. With those fixed the worst measured query runs in about 300 ms instead of 9.3 s. The 5 s ceiling stays as the guard it was.';
