import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

/**
 * Two stores of the Quran text, one comparison.
 *
 * There are three copies of the same 6,236 verses in this repository and in the database it seeds:
 *
 *   public/quran/mushaf-hafs.json      what the quran pages serve and what the film gate reads
 *   content/mushaf/bundle.json         what the composer's references are checked against
 *   quran_ayahs (supabase/migrations)  the table search and spiritual-ai read
 *
 * Nothing compared them, so a verse could be offered from one and refused by another with no
 * explanation anyone could give. This test is the comparison. It fails on a wrong ayah count, a
 * different verse text, or a seeded row that disagrees with the shipped file.
 *
 * The one difference that is not drift is the basmala: the shipped file carries it as the opening of
 * ayah 1 in every surah but al-Fatiha (where it is ayah 1 itself) and at-Tawba (which has none), and
 * the bundle and the quran pages strip it for display. That rule is asserted here rather than allowed
 * silently, so the exemption cannot grow into a hiding place.
 */

const mushaf = JSON.parse(
  readFileSync(fileURLToPath(new URL("../../public/quran/mushaf-hafs.json", import.meta.url)), "utf8"),
) as Array<{ surah_id: number; ayah_number: number; text_uthmani: string | null }>;
const bundle = JSON.parse(
  readFileSync(fileURLToPath(new URL("../../content/mushaf/bundle.json", import.meta.url)), "utf8"),
) as {
  pages: Record<string, { ayahs: Array<{ s: number; a: number; t: string }> }>;
  index: { surahs: Array<{ id: number; name: string; ayahs: number }> };
};

const key = (surahId: number, ayahNumber: number) => `${surahId}:${ayahNumber}`;

/**
 * The basmala the shipped file carries on ayah 1 and the quran pages strip for display.
 *
 * Compared after removing the marks rather than as an exact string: the two stores spell the same words
 * with the marks in a different order, which is not a difference in the verse and must not be read as one.
 */
function bareArabic(text: string): string {
  return text
    .replace(/[\u064B-\u0652\u0670\u06D6-\u06ED]/gu, "")
    .replace(/\u0671/gu, "\u0627")
    .replace(/\s+/gu, " ")
    .trim();
}

const BASMALA_BARE = bareArabic("بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ");

// ── 1. The shipped file and the bundle describe the same 6,236 verses ───────────────────────────
assert.equal(mushaf.length, 6236, "the shipped mushaf holds 6,236 ayahs");
const bundleAyahs = Object.values(bundle.pages).flatMap((page) => page.ayahs);
assert.equal(bundleAyahs.length, 6236, "the bundle holds the same 6,236 ayahs");
assert.equal(bundle.index.surahs.length, 114, "and all 114 surahs");

const mushafByKey = new Map(mushaf.map((row) => [key(row.surah_id, row.ayah_number), row]));
const bundleByKey = new Map(bundleAyahs.map((row) => [key(row.s, row.a), row]));
assert.equal(mushafByKey.size, 6236, "the shipped mushaf has no duplicate verse");
assert.equal(bundleByKey.size, 6236, "the bundle has no duplicate verse");

const onlyInMushaf: string[] = [];
const onlyInBundle: string[] = [];
for (const id of mushafByKey.keys()) if (!bundleByKey.has(id)) onlyInMushaf.push(id);
for (const id of bundleByKey.keys()) if (!mushafByKey.has(id)) onlyInBundle.push(id);
assert.deepEqual(onlyInMushaf, [], "no verse exists in the shipped file and not in the bundle");
assert.deepEqual(onlyInBundle, [], "no verse exists in the bundle and not in the shipped file");

const textDisagreements: string[] = [];
const basmalaRows: string[] = [];
for (const [id, row] of mushafByKey) {
  const bundleRow = bundleByKey.get(id)!;
  const shipped = String(row.text_uthmani ?? "").trim();
  const actual = bundleRow.t.trim();
  const isOpeningAyah = row.ayah_number === 1 && row.surah_id !== 1 && row.surah_id !== 9;
  if (shipped === actual) continue;
  basmalaRows.push(id);
  if (!isOpeningAyah || !shipped.endsWith(actual)) {
    textDisagreements.push(`${id} reads differently in the two stores`);
    continue;
  }
  const prefix = shipped.slice(0, shipped.length - actual.length);
  if (bareArabic(prefix) !== BASMALA_BARE) {
    textDisagreements.push(`${id} differs by something other than the basmala: ${JSON.stringify(prefix)}`);
  }
}
assert.deepEqual(
  textDisagreements,
  [],
  "every verse reads the same in the shipped file and in the bundle, after the basmala rule",
);

// The only rows that differ before that rule are ayah 1 of every surah except al-Fatiha and at-Tawba.
const expectedBasmalaRows = new Set<string>();
for (const surah of bundle.index.surahs) {
  if (surah.id === 1 || surah.id === 9) continue;
  expectedBasmalaRows.add(key(surah.id, 1));
}
assert.deepEqual(
  [...basmalaRows].sort(),
  [...expectedBasmalaRows].sort(),
  "the basmala is the only difference between the two stores, and it is on exactly 112 rows",
);

// ── 2. The table's seed agrees with the shipped file, row by row ────────────────────────────────
const seedFiles = readdirSync("supabase/migrations")
  .filter((name) => /_quran_ayahs_seed_chunk_\d+\.sql$/.test(name))
  .sort();
assert.ok(seedFiles.length > 0, "the quran_ayahs seed is in the migrations directory");

const seeded = new Map<string, string>();
for (const file of seedFiles) {
  const sql = readFileSync(`supabase/migrations/${file}`, "utf8");
  const payload = /\$\$(\[[\s\S]*?\])\$\$/.exec(sql);
  assert.ok(payload, `${file} carries its rows as one jsonb array`);
  const rows = JSON.parse(payload[1]) as Array<{
    surah_id: number;
    ayah_number: number;
    text_uthmani: string | null;
  }>;
  for (const row of rows) {
    const id = key(row.surah_id, row.ayah_number);
    assert.ok(!seeded.has(id), `${id} is seeded once, in ${file}`);
    seeded.set(id, String(row.text_uthmani ?? "").trim());
  }
}

const seedDisagreements: string[] = [];
for (const [id, text] of seeded) {
  const row = mushafByKey.get(id);
  if (!row) {
    seedDisagreements.push(`${id} is seeded but is not in the shipped mushaf`);
    continue;
  }
  if (String(row.text_uthmani ?? "").trim() !== text) {
    seedDisagreements.push(`${id} reads differently in the seed and in the shipped mushaf`);
  }
}
assert.deepEqual(seedDisagreements, [], "the table's seed and the shipped file cannot disagree about a verse");

/**
 * The seed does not cover the whole mushaf, and that gap is recorded here rather than left to be
 * discovered: the repository holds chunks 02-14 of 14, and the rows chunk 01 would carry are absent.
 * Measured 2026-12-17: 5,814 of 6,236 ayahs are seeded, 422 are not, and every one of the 5,814 that
 * are seeded matches the shipped file exactly. A fresh database replay is therefore short 422 verses,
 * which is how a verse that exists can come back missing from a query. Fixing it is a migration that
 * re-seeds the gap; this test fails the moment the gap changes, in either direction, so it cannot grow
 * quietly and cannot be closed without someone saying so.
 */
const SEED_COVERAGE_GAP_2026_12_17 = 422;
const gap = [...mushafByKey.keys()].filter((id) => !seeded.has(id)).sort();
assert.equal(
  gap.length,
  SEED_COVERAGE_GAP_2026_12_17,
  `the seed covers ${seeded.size} of 6,236 ayahs; the gap was ${SEED_COVERAGE_GAP_2026_12_17} on 2026-12-17 ` +
    `(chunk 01 of 14 is not in the repository). It is now ${gap.length}: ${gap.slice(0, 12).join(", ")}` +
    (gap.length > 12 ? ", …" : ""),
);

console.log(
  "quran text stores: the shipped mushaf, the bundle and the table's seed describe the same 6,236 verses; " +
    `the basmala is the only difference and it is on 112 rows; ${gap.length} ayahs are not in the seed and that ` +
    "gap is recorded",
);
