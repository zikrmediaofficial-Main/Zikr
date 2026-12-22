-- A khatmah unit can be a run of whole surahs, because a short chapter is not a film.
--
-- The owner's rule is that a Quran film is never under a minute. The bundled corpus contains Al-Ikhlas at
-- 25.4 seconds and Al-Kawthar at 26.6, and both are mushaf: refusing them is not an option, and padding them
-- or slowing the recitation would be a lie about how the Quran sounds. So a unit may carry the next chapter
-- in mushaf order with it, and the next after that if it is still short, until the unit clears a minute.
--
-- WHY A COUNT AND NOT A LIST OF SURAH IDS. The invariant is contiguity: the surahs in a unit are adjacent in
-- the mushaf and in mushaf order, never a selection. A start plus a count makes a non-contiguous unit
-- unrepresentable - the database refuses it by construction - where an array would happily store 93 and 99
-- together and depend on a validator to catch it, and a validator is the thing that gets skipped.
--
-- WHAT THIS DOES NOT DO.
--   1. It changes no data. Every existing unit is a single surah (or a passage inside one), so the default of
--      1 is exactly what every row already is, and no backfill is needed.
--   2. It cannot check that `to_ayah` is the last surah's real ayah count: that number lives in the surah
--      table, not here, so it is validated in code (src/features/videos/services/quran-khatmah-runs.ts) and
--      asserted by a test. Do not read the CHECK below as covering it.
--   3. It does not seed a run plan. The grouping needs each chapter's measured recitation length, which lives
--      in the bundled audio manifest rather than in this database; the plan is seeded from that manifest by
--      the script that already seeds plans, using the same function the tests cover.
--
-- `surah_id + surah_count - 1 <= 114` is the constraint that stops a run walking off the end of the mushaf.

ALTER TABLE public.quran_khatmah_units
  ADD COLUMN IF NOT EXISTS surah_count smallint NOT NULL DEFAULT 1;

-- Named so the failure reads as what it is rather than as a generic check violation.
ALTER TABLE public.quran_khatmah_units
  DROP CONSTRAINT IF EXISTS quran_khatmah_units_surah_count_check;

ALTER TABLE public.quran_khatmah_units
  ADD CONSTRAINT quran_khatmah_units_surah_count_check
  CHECK (surah_count >= 1 AND surah_id + surah_count - 1 <= 114);

-- The plan kind gains the run, so a plan can say which shape it walks in.
ALTER TABLE public.quran_khatmah_plans
  DROP CONSTRAINT IF EXISTS quran_khatmah_plans_unit_kind_check;

ALTER TABLE public.quran_khatmah_plans
  ADD CONSTRAINT quran_khatmah_plans_unit_kind_check
  CHECK (unit_kind IN ('surah', 'passage', 'surah_run'));

COMMENT ON COLUMN public.quran_khatmah_units.surah_count IS
  'How many whole surahs this unit covers, starting at surah_id, in mushaf order. 1 is a window in one surah.';
