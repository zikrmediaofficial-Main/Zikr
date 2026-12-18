/**
 * Per-ayah proof: surah 104 (Al-Humazah), every ayah its own file and its own card.
 *
 * The audio is the CC0 chapter we already own, cut once at the measured boundaries - no runtime cutting, no
 * timings at render time, one file per verse. Surah 104 is chosen because the chapter catalogue excludes it
 * outright (BUNDLED_QURAN_EXCLUDED_SURAHS = [104]), so this is a surah the whole-chapter path could never film.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { cardAss, ensureScrim, scrimChain, splitBasmala } from "./per-ayah-card";

const OUT = "/downloads/per-ayah-proof";
mkdirSync(OUT, { recursive: true });

type Timing = { ayahNumber: number; startMs: number; endMs: number };
const source = readFileSync("/downloads/zikr/src/features/videos/services/quran-ayah-windows.ts", "utf8");
const block = /\[104, \[([\s\S]*?)\n  \]\],/.exec(source)![1];
const timings: Timing[] = [...block.matchAll(/ayahNumber: (\d+), startMs: (\d+), endMs: (\d+)/g)].map((m) => ({
  ayahNumber: Number(m[1]),
  startMs: Number(m[2]),
  endMs: Number(m[3]),
}));
const mushaf = JSON.parse(readFileSync("/downloads/zikr/public/quran/mushaf-hafs.json", "utf8")) as Array<{
  surah_id: number;
  ayah_number: number;
  text_uthmani?: string | null;
  text_ar?: string | null;
}>;
const verses = new Map(
  mushaf.filter((row) => row.surah_id === 104).map((row) => [Number(row.ayah_number), String(row.text_uthmani ?? row.text_ar ?? "").trim()]),
);
if (timings.length !== verses.size) throw new Error(`timings ${timings.length} vs verses ${verses.size}`);

const ARABIC_DIGITS = "٠١٢٣٤٥٦٧٨٩";
const arabicNumber = (value: number) => String(value).replace(/[0-9]/g, (d) => ARABIC_DIGITS[Number(d)]);


const rows: Array<{ ayah: number; seconds: number; file: string; film: string }> = [];
for (const timing of timings) {
  const text = verses.get(timing.ayahNumber)!;
  const seconds = (timing.endMs - timing.startMs) / 1000;
  const cut = `${OUT}/104-${String(timing.ayahNumber).padStart(3, "0")}.mp3`;
  const ass = `${OUT}/104-${String(timing.ayahNumber).padStart(3, "0")}.ass`;
  const film = `${OUT}/104-${String(timing.ayahNumber).padStart(3, "0")}.mp4`;
  const split = splitBasmala({ surahId: 104, ayahNumber: timing.ayahNumber, text });
  const card = cardAss({ label: `سورة الهمزة — الآية ${arabicNumber(timing.ayahNumber)}`, verse: split.verse, basmala: split.basmala, seconds });
  if (card.layout.overflows) console.warn(`104:${timing.ayahNumber} needs ${card.layout.lines.length} lines at the floor size (${card.layout.fontSize}px)`);
  writeFileSync(ass, card.ass, "utf8");
  // The render's own cut command, run once, offline: after this there is no cutting at render time.
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-ss", (timing.startMs / 1000).toFixed(3), "-t", seconds.toFixed(3),
    "-i", "/downloads/zikr/public/audio/quran/104.mp3", "-c:a", "libmp3lame", "-q:a", "2", cut]);
  execFileSync("ffmpeg", ["-y", "-loglevel", "error",
    "-loop", "1", "-framerate", "30", "-t", seconds.toFixed(3),
    "-i", "/downloads/zikr/public/clay-sets/set-02-town-street-f8fa3beb.png",
    "-i", cut,
    "-loop", "1", "-framerate", "30", "-t", seconds.toFixed(3), "-i", ensureScrim(),
    "-loop", "1", "-framerate", "30", "-t", seconds.toFixed(3), "-i", ensureScrim(),
    "-filter_complex",
    "[0:v]scale=1620:-1,zoompan=z='min(1+0.002*on,1.06)':x='(iw-iw/zoom)*(0.12+0.76*min(on/240,1))':y='(ih-ih/zoom)*0.5':d=1:s=1080x1920:fps=30[bg];" + scrimChain() + "ass=" + assPath + ",format=yuv420p[v]",
    "-map", "[v]", "-map", "1:a", "-c:v", "libx264", "-preset", "veryfast", "-crf", "23",
    "-c:a", "aac", "-b:a", "128k", "-shortest", film]);
  rows.push({ ayah: timing.ayahNumber, seconds: Number(seconds.toFixed(3)), file: cut, film });
}

console.log("ayah | seconds | cut | film");
for (const row of rows) console.log(`${String(row.ayah).padStart(4)} | ${row.seconds.toFixed(3).padStart(7)} | ${row.file.split("/").pop()} | ${row.film.split("/").pop()}`);
writeFileSync(`${OUT}/manifest.json`, JSON.stringify(rows, null, 2));
console.log("films:", rows.length, "total seconds:", rows.reduce((sum, r) => sum + r.seconds, 0).toFixed(2));
