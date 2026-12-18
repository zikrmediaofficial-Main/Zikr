/**
 * One new surah, measured with a locally available ASR and filmed as a single ayah card.
 *
 * Surah 106 Al-Quraysh: 4 ayahs, 39.8s, a surah we have never had. The word timings come from whisper (local,
 * CPU), the alignment gate accepted the chapter at 86%, and the planner produced the boundaries below.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { cardAss, ensureScrim, scrimChain, splitBasmala } from "./per-ayah-card";

const OUT = "/downloads/per-ayah-proof";
mkdirSync(OUT, { recursive: true });

// The timings come from the report, unless a corrected file is given: the boundary check names a boundary that is
// one word late, and the repair is a file of its own rather than an edit to the planner.
const override = process.argv[2];
const timings = override
  ? (JSON.parse(readFileSync(override, "utf8")) as Array<{ ayahNumber: number; startMs: number; endMs: number }>)
  : (() => {
      const report = execFileSync("npx", ["--yes", "tsx@4.23.15", "scripts/quran-ayah-timings-report.ts", "/tmp/dumps-local", "public/audio/quran", "--emit"], {
        cwd: "/downloads/zikr",
        encoding: "utf8",
        maxBuffer: 1 << 26,
      });
      const block = /\[106, \[([\s\S]*?)\n  \]\],/.exec(report)![1];
      return [...block.matchAll(/ayahNumber: (\d+), startMs: (\d+), endMs: (\d+)/g)].map((m) => ({
        ayahNumber: Number(m[1]),
        startMs: Number(m[2]),
        endMs: Number(m[3]),
      }));
    })();
console.log("106 timings:", timings.map((t) => `${t.ayahNumber}:${(t.startMs / 1000).toFixed(2)}-${(t.endMs / 1000).toFixed(2)}`).join("  "));

const mushaf = JSON.parse(readFileSync("/downloads/zikr/public/quran/mushaf-hafs.json", "utf8")) as Array<{
  surah_id: number; ayah_number: number; text_uthmani?: string | null; text_ar?: string | null;
}>;
const verseOf = (n: number) => {
  const row = mushaf.find((r) => r.surah_id === 106 && r.ayah_number === n)!;
  return String(row.text_uthmani ?? row.text_ar ?? "").trim();
};

const arabicNumber = (v: number) => String(v).replace(/[0-9]/g, (d) => "٠١٢٣٤٥٦٧٨٩"[Number(d)]);

const rows: Array<Record<string, unknown>> = [];
for (const timing of timings) {
  const text = verseOf(timing.ayahNumber);
  const split = splitBasmala({ surahId: 106, ayahNumber: timing.ayahNumber, text });
  const seconds = (timing.endMs - timing.startMs) / 1000;
  const tag = `106-${String(timing.ayahNumber).padStart(3, "0")}`;
  const cut = `${OUT}/${tag}.mp3`;
  const assPath = `${OUT}/${tag}.ass`;
  const film = `${OUT}/${tag}.mp4`;
  const card = cardAss({ label: `سورة قريش — الآية ${arabicNumber(timing.ayahNumber)}`, verse: split.verse, basmala: split.basmala, seconds });
  if (card.layout.overflows) console.warn(`106:${timing.ayahNumber} needs ${card.layout.lines.length} lines at the floor size (${card.layout.fontSize}px)`);
  writeFileSync(assPath, card.ass, "utf8");
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-ss", (timing.startMs / 1000).toFixed(3), "-t", seconds.toFixed(3),
    "-i", "/downloads/zikr/public/audio/quran/106.mp3", "-c:a", "libmp3lame", "-q:a", "2", cut]);
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-loop", "1", "-framerate", "30", "-t", seconds.toFixed(3),
    "-i", "/downloads/zikr/public/clay-sets/set-10-well-palms-e27cca58.png", "-i", cut,
    "-loop", "1", "-framerate", "30", "-t", seconds.toFixed(3), "-i", ensureScrim(),
    "-filter_complex",
    "[0:v]scale=1620:-1,zoompan=z='min(1+0.002*on,1.06)':x='(iw-iw/zoom)*(0.12+0.76*min(on/240,1))':y='(ih-ih/zoom)*0.5':d=1:s=1080x1920:fps=30[bg];" + scrimChain() + "ass=" + assPath + ",format=yuv420p[v]",
    "-map", "[v]", "-map", "1:a", "-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-c:a", "aac", "-b:a", "128k", "-shortest", film]);
  rows.push({ ayah: timing.ayahNumber, startMs: timing.startMs, endMs: timing.endMs, seconds, verse: split.verse, basmala: split.basmala, film });
  console.log(`106:${timing.ayahNumber} ${seconds.toFixed(2)}s  ${split.verse}`);
}
writeFileSync(`${OUT}/manifest-106.json`, JSON.stringify(rows, null, 2));
console.log("films:", rows.length);
