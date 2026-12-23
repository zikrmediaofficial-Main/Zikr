/**
 * LOCAL-ONLY proof that the cutter reproduces the trial's eleven clips.
 *
 * It measures the film the trial used - card changes from the text layer, the audio envelope at 20 ms -
 * builds the page plan from the film's own ayahs, and runs the pure planner. Nothing is rendered, uploaded
 * or published: this is the measurement the hook will do at the end of a render, run on the film whose
 * numbers a person already approved.
 *
 *   npx tsx scripts/tmp-local/clip-cut-proof.ts [film.mp4]
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

import { resolveVideoComposition } from "../../src/features/videos/services/video-composition";
import { planAyahPages, type QuranFilmAyah } from "../../src/features/videos/services/quran-ayah-pages";
import { planFilmClipCuts } from "../../src/features/videos/services/clip-cut-plan";

const FILM = process.argv[2] ?? "public/videos/auto-friday-quran-2026-12-18-5005118bfc64b487.mp4";
const FPS = 30;
const WINDOW_SECONDS = 0.02;

function sh(command: string, args: string[]): Buffer {
  return execFileSync(command, args, { maxBuffer: 1024 * 1024 * 1024 });
}

function probeDuration(file: string): number {
  const out = execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file], {
    encoding: "utf8",
  });
  return Number(out.trim());
}

/** Mean absolute difference between consecutive text-mask frames, at 30 fps. */
function measureCardChanges(file: string, crop: string): number[] {
  const raw = sh("ffmpeg", [
    "-v", "error", "-nostdin", "-i", file,
    "-vf", crop + ",format=gray,lut=y='if(gt(val,185),255,0)',scale=96:92",
    "-f", "rawvideo", "-pix_fmt", "gray", "-",
  ]);
  const frameBytes = 96 * 92;
  const frames = Math.floor(raw.length / frameBytes);
  const changes: number[] = [];
  let previous = raw.subarray(0, frameBytes);
  for (let frame = 1; frame < frames; frame += 1) {
    const current = raw.subarray(frame * frameBytes, (frame + 1) * frameBytes);
    let sum = 0;
    for (let index = 0; index < frameBytes; index += 1) sum += Math.abs(current[index] - previous[index]);
    const diff = sum / frameBytes;
    if (diff > 1.5) {
      const at = frame / FPS;
      // One card change is one event: a fade can cross the threshold on several frames in a row.
      if (!changes.length || at - changes[changes.length - 1] > 1) changes.push(at);
    }
    previous = current;
  }
  return changes;
}

/** 20 ms RMS over the film's own audio. */
function measureEnvelope(file: string): number[] {
  const raw = sh("ffmpeg", ["-v", "error", "-nostdin", "-i", file, "-vn", "-ac", "1", "-ar", "8000", "-f", "s16le", "-"]);
  const samples = Math.floor(raw.length / 2);
  const perWindow = Math.round(WINDOW_SECONDS * 8000);
  const envelope: number[] = [];
  for (let start = 0; start + perWindow <= samples; start += perWindow) {
    let sum = 0;
    for (let index = start; index < start + perWindow; index += 1) {
      const value = raw.readInt16LE(index * 2);
      sum += value * value;
    }
    envelope.push(Math.sqrt(sum / perWindow));
  }
  return envelope;
}

type MushafRow = { surah_id: number; ayah_number: number; text_ar?: string | null; text_uthmani?: string | null };
const mushaf = JSON.parse(readFileSync("public/quran/mushaf-hafs.json", "utf8")) as MushafRow[];
const ayahs: QuranFilmAyah[] = mushaf
  .filter((row) => row.surah_id === 62 && row.ayah_number >= 1 && row.ayah_number <= 11)
  .sort((left, right) => left.ayah_number - right.ayah_number)
  .map((row) => ({ ayahNumber: row.ayah_number, text: String(row.text_uthmani ?? row.text_ar ?? "") }));

const composition = resolveVideoComposition({
  category: "quran",
  audience: "general",
  seed: "auto-friday-quran-2026-12-18",
  width: 1080,
  height: 1920,
});
const pagePlan = planAyahPages(ayahs, { lineChars: composition.lineChars, linesPerPage: composition.linesPerPage });
const unitCardCounts: number[] = [];
for (const page of pagePlan.pageAyahs) {
  const last = unitCardCounts.length - 1;
  if (last >= 0 && pagePlan.pageAyahs.filter((entry) => entry.ayahNumber === page.ayahNumber).length > 0) {
    // counted below
  }
  void last;
}
for (const ayah of ayahs) {
  unitCardCounts.push(pagePlan.pageAyahs.filter((page) => page.ayahNumber === ayah.ayahNumber).length);
}

const durationSeconds = probeDuration(FILM);
const cardChanges = measureCardChanges(FILM, "crop=460:440:330:1340");
const envelope = measureEnvelope(FILM);
const plan = planFilmClipCuts({
  durationSeconds,
  cardChangesSeconds: cardChanges,
  envelope,
  unitCardCounts,
  windowSeconds: WINDOW_SECONDS,
});

console.log(JSON.stringify({
  film: FILM,
  durationSeconds,
  pages: pagePlan.pages.length,
  pageAyahs: pagePlan.pageAyahs.map((page) => page.ayahNumber),
  unitCardCounts,
  cardChanges: cardChanges.map((value) => Number(value.toFixed(2))),
  clips: plan.clips.map((clip) => ({
    unit: clip.unitIndex + 1,
    card: clip.firstCard,
    cardChange: clip.cardChangeSeconds,
    start: clip.startSeconds,
    end: clip.endSeconds,
    length: clip.durationSeconds,
    drift: clip.driftSeconds,
  })),
  refusals: plan.refusals,
  clipCount: plan.clips.length,
  minLength: Math.min(...plan.clips.map((clip) => clip.durationSeconds)),
  maxLength: Math.max(...plan.clips.map((clip) => clip.durationSeconds)),
  keptSeconds: plan.keptSeconds,
  droppedSeconds: plan.droppedSeconds,
  maxDriftSeconds: Math.max(...plan.clips.map((clip) => Math.abs(clip.driftSeconds))),
}, null, 2));
