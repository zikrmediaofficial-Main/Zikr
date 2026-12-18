/**
 * Turns the aligner's word timings into the ayah timings the splitter plans with, and prints the plan.
 *
 * Three things have to be true before a chapter's timings can ship: the alignment gate has to confirm the
 * recording is that chapter, the splitter has to be able to cut it into films at the ceiling without
 * cutting an ayah, and every film has to clear the floor. A chapter that fails any of the three is printed
 * with its reason instead of being written, so the hand-measurement list is the output, not a guess.
 *
 *   npx tsx scripts/quran-ayah-timings-report.ts [dumpsDir] [audioDir] [--emit]
 */
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { checkQuranAlignment, type HeardWord, type MushafAyah } from "../src/features/videos/services/quran-alignment-check";
import { planQuranAyahWindows, type AyahTiming } from "../src/features/videos/services/quran-ayah-windows";

const dumpsDir = process.argv[2] ?? "/downloads/quran-align-20261217";
const audioDir = process.argv[3] ?? "public/audio/quran";
const MAX_SECONDS = 30;

type MushafRow = { surah_id: number; ayah_number: number; text_uthmani: string };
const mushaf = JSON.parse(readFileSync("public/quran/mushaf-hafs.json", "utf8")) as MushafRow[];
const ayahsOf = (surahId: number): MushafAyah[] =>
  mushaf
    .filter((row) => row.surah_id === surahId)
    .map((row) => ({ ayahNumber: row.ayah_number, text: row.text_uthmani }))
    .sort((a, b) => a.ayahNumber - b.ayahNumber);

const durationOf = (surahId: number): number =>
  Number(
    execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", join(audioDir, `${String(surahId).padStart(3, "0")}.mp3`)])
      .toString()
      .trim(),
  );

const chapters = readdirSync(dumpsDir)
  .filter((name) => name.endsWith(".json"))
  .map((name) => Number(name.replace(".json", "")))
  .sort((a, b) => a - b);

const ready: Record<number, AyahTiming[]> = {};
const refused: Array<{ surahId: number; reason: string }> = [];

for (const surahId of chapters) {
  const heard = JSON.parse(readFileSync(join(dumpsDir, `${String(surahId).padStart(3, "0")}.json`), "utf8")) as HeardWord[];
  const verdict = checkQuranAlignment({ surahId, ayahs: ayahsOf(surahId), heard });
  if (!verdict.ok) {
    refused.push({ surahId, reason: verdict.reason });
    console.log(`${String(surahId).padStart(3)}  REFUSED by the gate: ${verdict.reason}`);
    continue;
  }
  const timings: AyahTiming[] = verdict.ayahs.map((ayah) => ({
    surahId,
    ayahNumber: ayah.ayahNumber,
    startMs: Math.round(ayah.cutStartSeconds * 1000),
    endMs: Math.round(ayah.cutEndSeconds * 1000),
  }));
  const duration = durationOf(surahId);
  const tailSeconds = Math.max(0, Number((duration - timings[timings.length - 1].endMs / 1000).toFixed(2)));
  const plan = planQuranAyahWindows({
    surahId,
    timings,
    audioDurationSeconds: duration,
    maxSeconds: MAX_SECONDS,
    preambleSeconds: 0,
    tailSeconds,
  });
  if (!plan.ok) {
    refused.push({ surahId, reason: plan.reason });
    console.log(`${String(surahId).padStart(3)}  REFUSED by the planner: ${plan.reason}`);
    continue;
  }
  ready[surahId] = timings;
  const windows = plan.windows
    .map((window) => `${window.fromAyah}-${window.toAyah} ${window.durationSeconds.toFixed(1)}s`)
    .join(" | ");
  console.log(
    `${String(surahId).padStart(3)}  gate ${(verdict.score * 100).toFixed(0)}%  ${ayahsOf(surahId).length} ayahs  ${plan.windows.length} film(s)  ${windows}  (file ${duration.toFixed(1)}s, tail ${tailSeconds}s)`,
  );
}

const literal = Object.keys(ready)
  .map(Number)
  .sort((a, b) => a - b)
  .map((surahId) => {
    const rows = ready[surahId]
      .map((timing) => `    { surahId: ${surahId}, ayahNumber: ${timing.ayahNumber}, startMs: ${timing.startMs}, endMs: ${timing.endMs} },`)
      .join("\n");
    return `  [${surahId}, [\n${rows}\n  ]],`;
  })
  .join("\n");

console.log(`\n${Object.keys(ready).length} chapter(s) ready, ${refused.length} refused.`);
for (const item of refused) console.log(`  refused ${item.surahId}: ${item.reason}`);
if (process.argv.includes("--emit")) {
  console.log("\n=== QURAN_AYAH_TIMINGS ===\n" + literal);
}
