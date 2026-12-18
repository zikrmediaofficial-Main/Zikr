/**
 * One new surah, measured with a locally available ASR and filmed as a single ayah card.
 *
 * Surah 106 Al-Quraysh: 4 ayahs, 39.8s, a surah we have never had. The word timings come from whisper (local,
 * CPU), the alignment gate accepted the chapter at 86%, and the planner produced the boundaries below.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

const OUT = "/downloads/per-ayah-proof";
mkdirSync(OUT, { recursive: true });

const report = execFileSync("npx", ["--yes", "tsx@4.23.15", "scripts/quran-ayah-timings-report.ts", "/tmp/dumps-local", "public/audio/quran", "--emit"], {
  cwd: "/downloads/zikr",
  encoding: "utf8",
  maxBuffer: 1 << 26,
});
const block = /\[106, \[([\s\S]*?)\n  \]\],/.exec(report)![1];
const timings = [...block.matchAll(/ayahNumber: (\d+), startMs: (\d+), endMs: (\d+)/g)].map((m) => ({
  ayahNumber: Number(m[1]),
  startMs: Number(m[2]),
  endMs: Number(m[3]),
}));
console.log("106 timings:", timings.map((t) => `${t.ayahNumber}:${(t.startMs / 1000).toFixed(2)}-${(t.endMs / 1000).toFixed(2)}`).join("  "));

const mushaf = JSON.parse(readFileSync("/downloads/zikr/public/quran/mushaf-hafs.json", "utf8")) as Array<{
  surah_id: number; ayah_number: number; text_uthmani?: string | null; text_ar?: string | null;
}>;
const verseOf = (n: number) => {
  const row = mushaf.find((r) => r.surah_id === 106 && r.ayah_number === n)!;
  return String(row.text_uthmani ?? row.text_ar ?? "").trim();
};

const MARKS = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\uFEFF\u200B-\u200F]/g;
const bare = (v: string) => v.normalize("NFC").replace(MARKS, "").replace(/\s+/g, " ").trim();
const BASMALA = "بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ";
const arabicNumber = (v: number) => String(v).replace(/[0-9]/g, (d) => "٠١٢٣٤٥٦٧٨٩"[Number(d)]);

function splitBasmala(ayahNumber: number, text: string) {
  if (ayahNumber !== 1) return { basmala: null as string | null, verse: text };
  const target = bare(BASMALA).replace(/\s+/g, "");
  if (!bare(text).replace(/\s+/g, "").startsWith(target)) return { basmala: null, verse: text };
  const words = text.split(/\s+/);
  let consumed = "";
  let index = 0;
  for (; index < words.length; index += 1) {
    consumed += bare(words[index]).replace(/\s+/g, "");
    if (consumed.length >= target.length) { index += 1; break; }
  }
  return { basmala: BASMALA, verse: words.slice(index).join(" ") };
}

const ass = (label: string, verse: string, basmala: string | null, seconds: number) => {
  const end = `0:00:${seconds.toFixed(2).padStart(5, "0")}`;
  const basmalaLine = basmala ? `Dialogue: 0,0:00:00.00,${end},Basmala,,0,0,0,,${basmala}\n` : "";
  return `[Script Info]
ScriptType: v4.00+
PlayResX: 1080
PlayResY: 1920
WrapStyle: 2

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Verse,Noto Sans Arabic,96,&H00FFFFFF,&H00FFFFFF,&H00101010,&H00000000,0,0,0,0,100,100,0,0,1,4,4,2,70,70,360,1
Style: Basmala,Noto Sans Arabic,64,&H00DCDCDC,&H00DCDCDC,&H00101010,&H00000000,0,0,0,0,100,100,0,0,1,3,3,8,70,70,190,1
Style: Label,Noto Sans Arabic,44,&H00E8E8E8,&H00E8E8E8,&H00101010,&H00000000,0,0,0,0,100,100,0,0,1,3,3,8,70,70,110,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
Dialogue: 0,0:00:00.00,${end},Verse,,0,0,0,,${verse.replace(/\s+/g, "\\N")}
${basmalaLine}Dialogue: 0,0:00:00.00,${end},Label,,0,0,0,,${label}
`;
};

const rows: Array<Record<string, unknown>> = [];
for (const timing of timings) {
  const text = verseOf(timing.ayahNumber);
  const split = splitBasmala(timing.ayahNumber, text);
  const seconds = (timing.endMs - timing.startMs) / 1000;
  const tag = `106-${String(timing.ayahNumber).padStart(3, "0")}`;
  const cut = `${OUT}/${tag}.mp3`;
  const assPath = `${OUT}/${tag}.ass`;
  const film = `${OUT}/${tag}.mp4`;
  writeFileSync(assPath, ass(`سورة قريش — الآية ${arabicNumber(timing.ayahNumber)}`, split.verse, split.basmala, seconds), "utf8");
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-ss", (timing.startMs / 1000).toFixed(3), "-t", seconds.toFixed(3),
    "-i", "/downloads/zikr/public/audio/quran/106.mp3", "-c:a", "libmp3lame", "-q:a", "2", cut]);
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-loop", "1", "-framerate", "30", "-t", seconds.toFixed(3),
    "-i", "/downloads/zikr/public/clay-sets/set-10-well-palms-e27cca58.png", "-i", cut,
    "-filter_complex",
    "[0:v]scale=1620:-1,zoompan=z='min(1+0.002*on,1.06)':x='(iw-iw/zoom)*(0.12+0.76*min(on/240,1))':y='(ih-ih/zoom)*0.5':d=1:s=1080x1920:fps=30,drawbox=x=0:y=ih-520:w=iw:h=420:color=black@0.38:t=fill,ass=" + assPath + ",format=yuv420p[v]",
    "-map", "[v]", "-map", "1:a", "-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-c:a", "aac", "-b:a", "128k", "-shortest", film]);
  rows.push({ ayah: timing.ayahNumber, startMs: timing.startMs, endMs: timing.endMs, seconds, verse: split.verse, basmala: split.basmala, film });
  console.log(`106:${timing.ayahNumber} ${seconds.toFixed(2)}s  ${split.verse}`);
}
writeFileSync(`${OUT}/manifest-106.json`, JSON.stringify(rows, null, 2));
console.log("films:", rows.length);
