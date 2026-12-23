-- The run plan: units of whole surahs, grouped only where a chapter is too short to be a film on its own.
--
-- The owner's rule is that a Quran film is never under a minute, and the bundled corpus contains chapters at
-- 25 and 26 seconds. Refusing them is not an option and padding them is a lie about how the Quran sounds, so a
-- unit carries the next chapter in mushaf order with it until it clears a minute - the minimum that clears,
-- never everything adjacent. src/features/videos/services/quran-khatmah-runs.ts is the rule;
-- scripts/tests/quran-khatmah-run-seed.test.ts fails if this file and that function ever disagree.
--
-- WHAT THE REASONS MEAN, because they are the point of this plan rather than a note on it:
--   clears-floor            the unit clears a minute and can be filmed.
--   no-bundled-recording    this chapter has no bundled recitation at all, so it cannot be filmed today. 76 of
--                           the 114 are in this state. It is a manifest gap, not a licence problem: the reciter
--                           is CC0 worldwide and covers 113 chapters, and 49 of the 76 are simply not bundled.
--   short-cannot-extend     the chapter is bundled, measured, comes to less than a minute, and has no recorded
--                           neighbour to join. NO UNIT IS IN THIS STATE: Al-Fatiha at 58.8 seconds is 1.2 short
--                           and the renderer holds its last frame to reach the minute, so the exception was
--                           removed by a render parameter rather than recorded.
--
-- The 27 chapters excluded for tajweed (3, 8-32, 67) are inside no-bundled-recording here. They are not ours
-- to close: the reciter states he is re-recording them, and they close themselves when he does.
--
-- `to_ayah` is the last surah's ayah count, read from quran_surahs rather than typed, because the mushaf is
-- that table. The CHECK on surah_count stops a run walking off the end of it.
--
-- WHAT THIS FILE WRITES, for the apply workflow: it creates no object, so the read-back has nothing
-- to open. It writes one row into quran_khatmah_plans and one unit per row of the VALUES list below,
-- which is 106. The workflow reads that count before and after the apply and refuses the run if the
-- table does not hold at least that many afterwards. `>=` rather than `=`: both inserts end in ON
-- CONFLICT DO NOTHING, so a second apply writes nothing and must still pass.
-- proof: public.quran_khatmah_units >= 106

INSERT INTO public.quran_khatmah_plans (slug, name_ar, unit_kind, status, started_on, note)
VALUES (
  'mushaf-khatmah-runs',
  'الختمة الكاملة — وحدات من سور متتالية',
  'surah_run',
  'active',
  DATE '2026-12-22',
  'وحدة لكل سورة أو لكل سور متتالية، حتى تتجاوز الوحدة دقيقة كاملة. السور المتتالية بترتيب المصحف، والحد الأدنى الذي يتجاوز الدقيقة، لا كل ما يجاور.'
)
ON CONFLICT (slug) DO NOTHING;

WITH runs(position, surah_id, surah_count, status, reason) AS (
  VALUES
  (1, 1, 1, 'pending', null),
  (2, 2, 1, 'awaiting_recording', 'no-bundled-recording'),
  (3, 3, 1, 'awaiting_recording', 'no-bundled-recording'),
  (4, 4, 1, 'awaiting_recording', 'no-bundled-recording'),
  (5, 5, 1, 'awaiting_recording', 'no-bundled-recording'),
  (6, 6, 1, 'awaiting_recording', 'no-bundled-recording'),
  (7, 7, 1, 'awaiting_recording', 'no-bundled-recording'),
  (8, 8, 1, 'awaiting_recording', 'no-bundled-recording'),
  (9, 9, 1, 'awaiting_recording', 'no-bundled-recording'),
  (10, 10, 1, 'awaiting_recording', 'no-bundled-recording'),
  (11, 11, 1, 'awaiting_recording', 'no-bundled-recording'),
  (12, 12, 1, 'awaiting_recording', 'no-bundled-recording'),
  (13, 13, 1, 'awaiting_recording', 'no-bundled-recording'),
  (14, 14, 1, 'awaiting_recording', 'no-bundled-recording'),
  (15, 15, 1, 'awaiting_recording', 'no-bundled-recording'),
  (16, 16, 1, 'awaiting_recording', 'no-bundled-recording'),
  (17, 17, 1, 'awaiting_recording', 'no-bundled-recording'),
  (18, 18, 1, 'awaiting_recording', 'no-bundled-recording'),
  (19, 19, 1, 'awaiting_recording', 'no-bundled-recording'),
  (20, 20, 1, 'awaiting_recording', 'no-bundled-recording'),
  (21, 21, 1, 'awaiting_recording', 'no-bundled-recording'),
  (22, 22, 1, 'awaiting_recording', 'no-bundled-recording'),
  (23, 23, 1, 'awaiting_recording', 'no-bundled-recording'),
  (24, 24, 1, 'awaiting_recording', 'no-bundled-recording'),
  (25, 25, 1, 'awaiting_recording', 'no-bundled-recording'),
  (26, 26, 1, 'awaiting_recording', 'no-bundled-recording'),
  (27, 27, 1, 'awaiting_recording', 'no-bundled-recording'),
  (28, 28, 1, 'awaiting_recording', 'no-bundled-recording'),
  (29, 29, 1, 'awaiting_recording', 'no-bundled-recording'),
  (30, 30, 1, 'awaiting_recording', 'no-bundled-recording'),
  (31, 31, 1, 'awaiting_recording', 'no-bundled-recording'),
  (32, 32, 1, 'awaiting_recording', 'no-bundled-recording'),
  (33, 33, 1, 'awaiting_recording', 'no-bundled-recording'),
  (34, 34, 1, 'awaiting_recording', 'no-bundled-recording'),
  (35, 35, 1, 'awaiting_recording', 'no-bundled-recording'),
  (36, 36, 1, 'awaiting_recording', 'no-bundled-recording'),
  (37, 37, 1, 'awaiting_recording', 'no-bundled-recording'),
  (38, 38, 1, 'awaiting_recording', 'no-bundled-recording'),
  (39, 39, 1, 'awaiting_recording', 'no-bundled-recording'),
  (40, 40, 1, 'awaiting_recording', 'no-bundled-recording'),
  (41, 41, 1, 'awaiting_recording', 'no-bundled-recording'),
  (42, 42, 1, 'awaiting_recording', 'no-bundled-recording'),
  (43, 43, 1, 'awaiting_recording', 'no-bundled-recording'),
  (44, 44, 1, 'awaiting_recording', 'no-bundled-recording'),
  (45, 45, 1, 'awaiting_recording', 'no-bundled-recording'),
  (46, 46, 1, 'awaiting_recording', 'no-bundled-recording'),
  (47, 47, 1, 'awaiting_recording', 'no-bundled-recording'),
  (48, 48, 1, 'awaiting_recording', 'no-bundled-recording'),
  (49, 49, 1, 'awaiting_recording', 'no-bundled-recording'),
  (50, 50, 1, 'awaiting_recording', 'no-bundled-recording'),
  (51, 51, 1, 'awaiting_recording', 'no-bundled-recording'),
  (52, 52, 1, 'awaiting_recording', 'no-bundled-recording'),
  (53, 53, 1, 'awaiting_recording', 'no-bundled-recording'),
  (54, 54, 1, 'awaiting_recording', 'no-bundled-recording'),
  (55, 55, 1, 'awaiting_recording', 'no-bundled-recording'),
  (56, 56, 1, 'awaiting_recording', 'no-bundled-recording'),
  (57, 57, 1, 'awaiting_recording', 'no-bundled-recording'),
  (58, 58, 1, 'awaiting_recording', 'no-bundled-recording'),
  (59, 59, 1, 'awaiting_recording', 'no-bundled-recording'),
  (60, 60, 1, 'awaiting_recording', 'no-bundled-recording'),
  (61, 61, 1, 'awaiting_recording', 'no-bundled-recording'),
  (62, 62, 1, 'pending', null),
  (63, 63, 1, 'pending', null),
  (64, 64, 1, 'awaiting_recording', 'no-bundled-recording'),
  (65, 65, 1, 'awaiting_recording', 'no-bundled-recording'),
  (66, 66, 1, 'awaiting_recording', 'no-bundled-recording'),
  (67, 67, 1, 'awaiting_recording', 'no-bundled-recording'),
  (68, 68, 1, 'awaiting_recording', 'no-bundled-recording'),
  (69, 69, 1, 'awaiting_recording', 'no-bundled-recording'),
  (70, 70, 1, 'awaiting_recording', 'no-bundled-recording'),
  (71, 71, 1, 'awaiting_recording', 'no-bundled-recording'),
  (72, 72, 1, 'awaiting_recording', 'no-bundled-recording'),
  (73, 73, 1, 'awaiting_recording', 'no-bundled-recording'),
  (74, 74, 1, 'awaiting_recording', 'no-bundled-recording'),
  (75, 75, 1, 'pending', null),
  (76, 76, 1, 'awaiting_recording', 'no-bundled-recording'),
  (77, 77, 1, 'awaiting_recording', 'no-bundled-recording'),
  (78, 78, 1, 'awaiting_recording', 'no-bundled-recording'),
  (79, 79, 1, 'awaiting_recording', 'no-bundled-recording'),
  (80, 80, 1, 'pending', null),
  (81, 81, 1, 'pending', null),
  (82, 82, 1, 'pending', null),
  (83, 83, 1, 'awaiting_recording', 'no-bundled-recording'),
  (84, 84, 1, 'pending', null),
  (85, 85, 1, 'pending', null),
  (86, 86, 1, 'pending', null),
  (87, 87, 1, 'pending', null),
  (88, 88, 1, 'pending', null),
  (89, 89, 1, 'pending', null),
  (90, 90, 1, 'pending', null),
  (91, 91, 1, 'pending', null),
  (92, 92, 1, 'pending', null),
  (93, 93, 1, 'pending', null),
  (94, 94, 2, 'pending', null),
  (95, 96, 1, 'pending', null),
  (96, 97, 2, 'pending', null),
  (97, 99, 1, 'pending', null),
  (98, 100, 1, 'pending', null),
  (99, 101, 1, 'pending', null),
  (100, 102, 1, 'pending', null),
  (101, 103, 2, 'pending', null),
  (102, 105, 2, 'pending', null),
  (103, 107, 2, 'pending', null),
  (104, 109, 2, 'pending', null),
  (105, 111, 2, 'pending', null),
  (106, 113, 2, 'pending', null))
INSERT INTO public.quran_khatmah_units (plan_id, position, surah_id, from_ayah, to_ayah, surah_count, status, last_error)
SELECT p.id, r.position, r.surah_id, 1, s.ayahs_count, r.surah_count, r.status, r.reason
FROM runs r
JOIN public.quran_khatmah_plans p ON p.slug = 'mushaf-khatmah-runs'
JOIN public.quran_surahs s ON s.id = r.surah_id + r.surah_count - 1
ON CONFLICT (plan_id, position) DO NOTHING;
