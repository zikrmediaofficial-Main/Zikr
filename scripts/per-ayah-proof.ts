/**
 * Per-ayah proof: surah 104 (Al-Humazah), every ayah its own file and its own card.
 *
 * The audio is the CC0 chapter we already own, cut once at the measured boundaries - no runtime cutting, no
 * timings at render time, one file per verse. Surah 104 is chosen because the chapter catalogue excludes it
 * outright (BUNDLED_QURAN_EXCLUDED_SURAHS = [104]), so this is a surah the whole-chapter path could never film.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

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

const BASMALA = "بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ";
const INVISIBLE = /[\uFEFF\u200B-\u200F]/g;
const MARKS = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]/g;
const bare = (value: string) => value.normalize("NFC").replace(INVISIBLE, "").replace(MARKS, "").replace(/\s+/g, " ").trim();

/**
 * The stored ayah 1 of 113 surahs carries the basmala in front of the verse, and the recording performs it too.
 * Neither is a defect in the data or in the measurement - the audio really does open with it, which is why
 * ayah 1 starts at 0 in every chapter. What is a defect is drawing it as though it were part of the verse, under
 * a label that says "الآية ١". So the card splits it off: the basmala gets its own line, the verse gets the rest.
 */
function splitBasmala(surahId: number, ayahNumber: number, text: string): { basmala: string | null; verse: string } {
  if (ayahNumber !== 1 || surahId === 1 || surahId === 9) return { basmala: null, verse: text };
  const target = bare(BASMALA).replace(/\s+/g, "");
  if (!bare(text).replace(/\s+/g, "").startsWith(target)) return { basmala: null, verse: text };
  // Drop leading WORDS until the normalised prefix covers the basmala, then keep the rest. Working in raw
  // characters put the tail of the basmala back into the verse once and dropped a word of the verse the second
  // time; the words are the unit the reader sees, so the split is on words.
  const words = text.split(/\s+/);
  let consumed = "";
  let index = 0;
  for (; index < words.length; index += 1) {
    consumed += bare(words[index]).replace(/\s+/g, "");
    if (consumed.length >= target.length) {
      index += 1;
      break;
    }
  }
  return { basmala: BASMALA, verse: words.slice(index).join(" ") };
}

/** Wrap on the characters a reader sees, not on the diacritics: a 96px line of Uthmani text holds about 26. */
function wrap(text: string, perLine = 26): string {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const width = (candidate: string) => bare(candidate).length;
    if (width((line + " " + word).trim()) > perLine && line) {
      lines.push(line.trim());
      line = word;
    } else {
      line = (line + " " + word).trim();
    }
  }
  if (line) lines.push(line);
  return lines.join("\\N");
}


function assFor(ayahNumber: number, verseText: string, basmala: string | null, seconds: number): string {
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
Dialogue: 0,0:00:00.00,${end},Verse,,0,0,0,,${wrap(verseText)}
${basmalaLine}Dialogue: 0,0:00:00.00,${end},Label,,0,0,0,,سورة الهمزة — الآية ${arabicNumber(ayahNumber)}
`;
}

const rows: Array<{ ayah: number; seconds: number; file: string; film: string }> = [];
for (const timing of timings) {
  const text = verses.get(timing.ayahNumber)!;
  const seconds = (timing.endMs - timing.startMs) / 1000;
  const cut = `${OUT}/104-${String(timing.ayahNumber).padStart(3, "0")}.mp3`;
  const ass = `${OUT}/104-${String(timing.ayahNumber).padStart(3, "0")}.ass`;
  const film = `${OUT}/104-${String(timing.ayahNumber).padStart(3, "0")}.mp4`;
  const split = splitBasmala(104, timing.ayahNumber, text);
  writeFileSync(ass, assFor(timing.ayahNumber, split.verse, split.basmala, seconds), "utf8");
  // The render's own cut command, run once, offline: after this there is no cutting at render time.
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-ss", (timing.startMs / 1000).toFixed(3), "-t", seconds.toFixed(3),
    "-i", "/downloads/zikr/public/audio/quran/104.mp3", "-c:a", "libmp3lame", "-q:a", "2", cut]);
  execFileSync("ffmpeg", ["-y", "-loglevel", "error",
    "-loop", "1", "-framerate", "30", "-t", seconds.toFixed(3),
    "-i", "/downloads/zikr/public/clay-sets/set-02-town-street-f8fa3beb.png",
    "-i", cut,
    "-filter_complex",
    "[0:v]scale=1620:-1,zoompan=z='min(1+0.002*on,1.06)':x='(iw-iw/zoom)*(0.12+0.76*min(on/240,1))':y='(ih-ih/zoom)*0.5':d=1:s=1080x1920:fps=30,drawbox=x=0:y=ih-520:w=iw:h=420:color=black@0.38:t=fill,ass=" + ass + ",format=yuv420p[v]",
    "-map", "[v]", "-map", "1:a", "-c:v", "libx264", "-preset", "veryfast", "-crf", "23",
    "-c:a", "aac", "-b:a", "128k", "-shortest", film]);
  rows.push({ ayah: timing.ayahNumber, seconds: Number(seconds.toFixed(3)), file: cut, film });
}

console.log("ayah | seconds | cut | film");
for (const row of rows) console.log(`${String(row.ayah).padStart(4)} | ${row.seconds.toFixed(3).padStart(7)} | ${row.file.split("/").pop()} | ${row.film.split("/").pop()}`);
writeFileSync(`${OUT}/manifest.json`, JSON.stringify(rows, null, 2));
console.log("films:", rows.length, "total seconds:", rows.reduce((sum, r) => sum + r.seconds, 0).toFixed(2));
