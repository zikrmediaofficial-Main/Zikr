/**
 * Runs the alignment gate over the chapters we have recordings for, so the threshold is chosen from
 * where true matches actually land instead of from taste. Prints, per chapter, the score of the real
 * chapter and the score of a chapter it is not - the second number is what the floor has to sit above.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { checkQuranAlignment, type HeardWord, type MushafAyah } from "../src/features/videos/services/quran-alignment-check";

type MushafRow = { surah_id: number; ayah_number: number; text_uthmani: string };

const dir = process.argv[2] ?? "/downloads/quran-align-20261217";
const mushafPath = process.argv[3] ?? "public/quran/mushaf-hafs.json";
const mushaf = JSON.parse(readFileSync(mushafPath, "utf8")) as MushafRow[];
const ayahsOf = (surahId: number): MushafAyah[] =>
  mushaf.filter((row) => row.surah_id === surahId).map((row) => ({ ayahNumber: row.ayah_number, text: row.text_uthmani }));

const files = readdirSync(dir).filter((name) => name.endsWith(".json")).sort();
const chapters = files.map((name) => Number(name.replace(".json", "")));

const positives: number[] = [];
const negatives: number[] = [];
for (const chapter of chapters) {
  const heard = JSON.parse(readFileSync(join(dir, `${String(chapter).padStart(3, "0")}.json`), "utf8")) as HeardWord[];
  const own = checkQuranAlignment({ surahId: chapter, ayahs: ayahsOf(chapter), heard });
  positives.push(own.score);
  const otherChapter = chapters[(chapters.indexOf(chapter) + 1) % chapters.length];
  const other = checkQuranAlignment({ surahId: otherChapter, ayahs: ayahsOf(otherChapter), heard });
  negatives.push(other.score);
  console.log(
    [
      String(chapter).padStart(3),
      `words=${heard.length}`.padEnd(10),
      `own=${own.score.toFixed(3)}`,
      own.ok ? "OK " : "REFUSED",
      `other(${otherChapter})=${other.score.toFixed(3)}`,
      own.ok ? "" : `| ${own.reason}`,
    ].join(" "),
  );
}

const low = Math.min(...positives);
const high = Math.max(...negatives);
console.log(`\ntrue matches: ${low.toFixed(3)} .. ${Math.max(...positives).toFixed(3)}`);
console.log(`false matches: ${Math.min(...negatives).toFixed(3)} .. ${high.toFixed(3)}`);
console.log(`gap: ${(low - high).toFixed(3)}`);
