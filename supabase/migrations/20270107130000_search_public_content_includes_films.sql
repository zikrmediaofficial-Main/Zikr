-- migration: concurrent
--
-- Search sees the films.
--
-- The public library publishes 120 films and site search could not return one of them. The reason
-- was not a filter or a flag: public.search_public_content, the function behind /api/search, unions
-- the ayahs, surahs, hadiths, duas, articles, content library, prophets, companions, scholars and
-- stories, and has no branch over public.videos at all. A visitor searching a film's name was
-- answered "Results from the local copy: the Quran and the articles only", which was honest about
-- the fallback path and silent about the gap.
--
-- Two pieces, and both are needed: the videos table gets the same normalised search column every
-- other searchable table has, with its GIN index, and the function gains a branch that matches it.
--
-- The branch's predicates are the public listing's own (published, general audience, not
-- siteHidden), so search cannot surface a film the library would not show. The per-type cap already
-- in the function gives films at most six results, which is the same share every other type gets.
--
-- Not applied by the lane that wrote it: migrations wait for the apply window.

alter table public.videos
  add column if not exists searchable_normalized tsvector generated always as (
    to_tsvector('simple', private.normalize_arabic_search_text(
      coalesce(title,'') || ' ' || coalesce(description,'') || ' ' || coalesce(slug,'')
    ))
  ) stored;

create index concurrently if not exists videos_searchable_normalized_idx
  on public.videos using gin (searchable_normalized);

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

    UNION ALL

    -- Films. The public library publishes 120 films and search could not see one of them: this
    -- function unions ayahs, surahs, hadiths, duas, articles, the content library, prophets,
    -- companions, scholars and stories, and never public.videos. A visitor who searched for a film
    -- by name was told the library is not searched, which was true.
    --
    -- The predicates are the public listing's own, not a second opinion about what is public: the
    -- same published flag, the same general-audience test the listing applies, and the same
    -- siteHidden exclusion. A film the library would not show must not arrive through search.
    SELECT v.id::text,'video'::text,'فيديو'::text,
      coalesce(nullif(v.title,''),v.slug),
      coalesce(nullif(v.description,''),'فيديو من إنتاج ذِكر'),
      ('/videos/' || v.slug),
      ts_rank_cd(v.searchable_normalized,q.query)
    FROM public.videos v
    CROSS JOIN query_terms q
    WHERE v.published IS TRUE
      AND (v.metadata->>'audience' IS NULL OR v.metadata->>'audience' = 'general')
      AND coalesce(v.metadata->>'siteHidden','false') <> 'true'
      AND char_length(q.normalized)>=2
      AND numnode(q.query)>0
      AND v.searchable_normalized @@ q.query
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
  'Public search across the corpus. 2026-12-23: films join the corpus - public.videos gains searchable_normalized (title, description, slug) with a GIN index, and the function gains a branch over it using the public listing''s own visibility predicates. Until this migration the function had no branch over public.videos at all, so a film could not be found by search even though its page renders.';
