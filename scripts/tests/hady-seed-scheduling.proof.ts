/**
 * Would the هادي weekly seed fire, and for which episode?
 *
 * That question cannot be answered by reading the code: the seed fires once a week, and the defect
 * this exists for was a call that never happened at all - it sat behind `!seriesProgramEnabled`, so it
 * was skipped whenever the daily programme was running, which is the normal state.
 *
 * DRY RUN ONLY. VIDEO_AUTOMATION_DRY_RUN=true makes the seed take its own dry-run branch: it resolves
 * the episode, the source and the gate, prints the automation key it planned, and returns before the
 * POST. Nothing is written and no episode is seeded early.
 */
import { seedWeeklyHadyEpisodeRequest } from "../jobs/template-video-automation";
import { resolveVideoSource } from "../../src/features/videos/services/video-sources";

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

const cases = [
  { label: "the season's first episode", when: new Date("2026-12-24T09:17:00Z"), expectSeeded: true },
  { label: "the following week", when: new Date("2026-12-31T09:17:00Z"), expectSeeded: true },
  { label: "the day after the first episode", when: new Date("2026-12-25T09:17:00Z"), expectSeeded: false },
];

// The source resolver, both ways: a chapter verse with measured boundaries must still resolve to the chapter recording with
// its measured window (the path that made films before today), and week 1's verse must resolve to
// its own file with a window that is the whole file.
const chapterVerse = await resolveVideoSource("quran", "quran:93:1");
console.log(
  `${chapterVerse && chapterVerse.audioUrl === "bundled-quran://surah/093" && chapterVerse.audioStartMs === 0 && (chapterVerse.audioEndMs ?? 0) > 0 ? "ok  " : "FAIL"} ` +
    `quran:93:1 -> audioUrl=${chapterVerse?.audioUrl ?? "null"} window=${chapterVerse?.audioStartMs ?? "?"}..${chapterVerse?.audioEndMs ?? "?"}`,
);
const ayahVerse = await resolveVideoSource("quran", "quran:21:83");
console.log(
  `${ayahVerse && ayahVerse.audioUrl === "bundled-quran-ayah://ayah/021083" && ayahVerse.audioStartMs === 0 && (ayahVerse.audioEndMs ?? 0) > 16000 ? "ok  " : "FAIL"} ` +
    `quran:21:83 -> audioUrl=${ayahVerse?.audioUrl ?? "null"} window=${ayahVerse?.audioStartMs ?? "?"}..${ayahVerse?.audioEndMs ?? "?"}`,
);
let failed = 0;
if (!(chapterVerse && chapterVerse.audioUrl === "bundled-quran://surah/093" && chapterVerse.audioStartMs === 0 && (chapterVerse.audioEndMs ?? 0) > 0)) failed += 1;
if (!(ayahVerse && ayahVerse.audioUrl === "bundled-quran-ayah://ayah/021083" && ayahVerse.audioStartMs === 0 && (ayahVerse.audioEndMs ?? 0) > 16000)) failed += 1;
for (const item of cases) {
  const iso = item.when.toISOString();
  const weekday = WEEKDAYS[item.when.getUTCDay()];
  const created = await seedWeeklyHadyEpisodeRequest(item.when);
  const seeded = created === 1;
  const ok = seeded === item.expectSeeded;
  if (!ok) failed += 1;
  console.log(
    `${ok ? "ok  " : "FAIL"} ${iso} (${weekday}) — ${item.label}: created=${created}, ` +
      `expected ${item.expectSeeded ? "1 (a seed is planned)" : "0 (refused)"}`,
  );
}
console.log(
  failed === 0
    ? "hady-seed-scheduling: OK — both Thursdays plan a seed, the Friday is refused"
    : `hady-seed-scheduling: ${failed} case(s) failed`,
);
process.exit(failed === 0 ? 0 : 1);
