-- English Al-Mukhtasar tafsir, held beside the Arabic tafsir of the same ayah.
--
-- The text is the English edition of "Al-Mukhtasar fi Tafsir Al-Quran Al-Karim" (Tafsir
-- Center for Quranic Studies), used under the written permission from IslamHouse.com /
-- QuranEnc.com of 13 Dec 2026. It is stored verbatim: one passage that explains a group
-- of ayahs is stored in full for every ayah of that group, which is the form the
-- permission allows ("Showing one passage with each of the verses it covers is
-- acceptable, as long as the text stays complete"). Nothing here abridges or reorders it.
--
-- Publication is two independent switches and both start off:
--   1. the staged copy lives in quran_tafsir_english_import, which nothing public reads;
--   2. quran_tafsir.tafsir_en stays null, so every English verse keeps its current state.
-- Publishing copies the staged rows into the live columns together with the edition's
-- version, so a page cannot render the English text without the version the licence
-- requires beside it.

ALTER TABLE public.quran_tafsir
  ADD COLUMN IF NOT EXISTS tafsir_en_version text,
  ADD COLUMN IF NOT EXISTS tafsir_en_name text,
  ADD COLUMN IF NOT EXISTS tafsir_en_source text,
  ADD COLUMN IF NOT EXISTS tafsir_en_source_url text,
  ADD COLUMN IF NOT EXISTS tafsir_en_retrieved_at timestamptz;

COMMENT ON COLUMN public.quran_tafsir.tafsir_en IS
  'English Al-Mukhtasar passage for this ayah, verbatim, repeated in full for each ayah a grouped passage covers. Null until the edition is published.';
COMMENT ON COLUMN public.quran_tafsir.tafsir_en_version IS
  'Version of the English edition shown with the text; the licence requires it wherever the text appears.';

CREATE TABLE IF NOT EXISTS public.quran_tafsir_editions (
  key text PRIMARY KEY,
  name text NOT NULL,
  language text NOT NULL,
  version text NOT NULL,
  released_on date,
  source_name text NOT NULL,
  source_url text NOT NULL,
  provenance_url text,
  passages_count integer,
  ayah_count integer,
  checksum text,
  retrieved_at timestamptz NOT NULL DEFAULT now(),
  published boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.quran_tafsir_editions IS
  'One row per imported edition of the Quran tafsir. published flips only when the attribution shown with the text is confirmed with the rights holder.';

ALTER TABLE public.quran_tafsir_editions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.quran_tafsir_editions FROM anon, authenticated;

CREATE TABLE IF NOT EXISTS public.quran_tafsir_english_import (
  surah_id integer NOT NULL,
  ayah_number integer NOT NULL,
  passage_id bigint,
  verses text[] NOT NULL,
  tafsir_en text NOT NULL,
  PRIMARY KEY (surah_id, ayah_number)
);

COMMENT ON TABLE public.quran_tafsir_english_import IS
  'Staged English Al-Mukhtasar text, one row per ayah, ready to publish into quran_tafsir. Not readable by anon or authenticated roles.';

ALTER TABLE public.quran_tafsir_english_import ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.quran_tafsir_english_import FROM anon, authenticated;

-- Publishing copies the staged copy into the live columns in one statement, with the
-- version and source stamped on every row so the attribution travels with the text.
CREATE OR REPLACE FUNCTION public.publish_quran_tafsir_english(p_edition_key text)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  edition public.quran_tafsir_editions;
  updated integer;
BEGIN
  SELECT * INTO edition FROM public.quran_tafsir_editions WHERE key = p_edition_key;
  IF edition.key IS NULL THEN
    RAISE EXCEPTION 'unknown tafsir edition: %', p_edition_key;
  END IF;

  UPDATE public.quran_tafsir AS t
     SET tafsir_en = s.tafsir_en,
         tafsir_en_version = edition.version,
         tafsir_en_name = edition.name,
         tafsir_en_source = edition.source_name,
         tafsir_en_source_url = edition.source_url,
         tafsir_en_retrieved_at = edition.retrieved_at,
         updated_at = now()
    FROM public.quran_tafsir_english_import AS s
   WHERE s.surah_id = t.surah_id
     AND s.ayah_number = t.ayah_number;

  GET DIAGNOSTICS updated = ROW_COUNT;

  UPDATE public.quran_tafsir_editions
     SET published = true, updated_at = now()
   WHERE key = p_edition_key;

  RETURN updated;
END;
$$;

REVOKE ALL ON FUNCTION public.publish_quran_tafsir_english(text) FROM PUBLIC, anon, authenticated;
