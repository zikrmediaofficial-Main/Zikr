import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { buildLeafRows, type LeafRow } from "../../src/features/quran/components/mushaf-leaf-rows";

/**
 * A page of the mushaf is its rows.
 *
 * The reader drew two rows that are not on a printed page: a surah band at the
 * top of every page that ran through a surah, because the "no previous surah"
 * state was the number 0 and a page's first ayah looked like a surah change,
 * and a row holding nothing but a verse number, because the number was pushed
 * after its row had closed. Both pushed every line below them down the page.
 * These are the two pages that showed it: 293 continues الإسراء and opens الكهف
 * part-way down, and 3 continues البقرة.
 */
const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const readJson = (path: string) => JSON.parse(readFileSync(join(root, path), "utf8"));

const lengths = readJson("content/quran-page-lines.json") as Record<string, number[]>;
const index = readJson("content/mushaf/bundle.json").index as {
  surahs: { id: number; name: string; slug: string; ayahs: number }[];
};
const page = (number: number) => readJson(`public/mushaf/pages/${String(number).padStart(3, "0")}.json`);

const rowsFor = (number: number): LeafRow[] => {
  const data = page(number);
  return buildLeafRows(data, lengths[String(number)], false, index.surahs);
};

const words = (rows: LeafRow[]) => rows.filter((row) => row.kind === "words");
const bands = (rows: LeafRow[]) => rows.filter((row) => row.kind === "band");

for (const number of [3, 293, 604]) {
  const rows = rowsFor(number);

  // A printed page has no line that holds only a verse number.
  const orphan = rows.findIndex(
    (row) => row.kind === "words" && row.items.every((item) => item.number !== undefined),
  );
  assert.equal(orphan, -1, `page ${number} draws a row holding only a verse number at index ${orphan}`);

  // The page is set in the line map's rows, no more and no fewer.
  assert.equal(
    words(rows).length,
    lengths[String(number)].length,
    `page ${number} must draw one row per printed line`,
  );

  // Every band sits where a surah begins, so the first row is a band only when
  // the page itself opens a surah.
  const firstAyah = page(number).ayahs[0];
  assert.equal(
    rows[0].kind === "band",
    firstAyah.a === 1,
    `page ${number} draws a surah band at the top only when its first ayah opens that surah`,
  );
  for (const band of bands(rows)) assert.ok(band.kind === "band");
}

// 293 continues الإسراء from the page before and opens الكهف part-way down: one
// band, and it is الكهف.
assert.equal(bands(rowsFor(293)).length, 1, "page 293 carries exactly one surah band");
assert.match((bands(rowsFor(293))[0] as { kind: "band"; label: string }).label, /الكهف/, "the band on page 293 is الكهف");
assert.equal(rowsFor(293)[0].kind, "words", "page 293 opens on its lines, not on a band");

// 3 continues البقرة and opens nothing.
assert.equal(bands(rowsFor(3)).length, 0, "page 3 carries no surah band");
assert.equal(rowsFor(3)[0].kind, "words", "page 3 opens on its lines");

// 604 is the other shape: three surahs begin on it.
assert.equal(bands(rowsFor(604)).length, 3, "page 604 carries a band for each surah that begins on it");
