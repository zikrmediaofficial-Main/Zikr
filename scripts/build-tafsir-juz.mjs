#!/usr/bin/env node
/**
 * Builds the per-juz tafsir reading data from the offline Quran files.
 *
 * Two outputs, because they are read by two different things:
 *   content/tafsir/juz-ayahs.json   the ayah text, bundled with the app so a juz
 *                                   page is prerendered with its text in the HTML
 *   public/tafsir/juz/NNN.json      the tafsir itself, served as a static asset
 *                                   and fetched only when a reader opens an ayah
 *
 * The tafsir stays out of the bundle on purpose: all 30 juz of it is 4.5 MB, and
 * the worker has to start fast.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const read = (path) => JSON.parse(readFileSync(join(root, path), 'utf8'));

const ayahs = read('public/offline-content/v1/ayahs.json');
const tafsirRows = read('public/offline-content/v1/tafsir.json');
const mushaf = read('content/mushaf/bundle.json');

const surahMeta = new Map(mushaf.index.surahs.map((s) => [s.id, s]));
const tafsirByAyah = new Map();
for (const row of tafsirRows) {
  const text = (row.tafsir_ar ?? '').trim();
  if (text) tafsirByAyah.set(`${row.surah_id}:${row.ayah_number}`, text);
}

// The source data folds the basmala into the first ayah of most surahs. The
// reading page shows it once above the surah instead of inside ayah 1, which is
// what a mushaf page does. The string is taken from 1:1 so no copy is hand-typed.
const basmalaAyah = ayahs.find((a) => a.surah_id === 1 && a.ayah_number === 1);
const BASMALA = (basmalaAyah?.text_uthmani ?? '').replace(/^\uFEFF/, '').trim();

const TOTAL_JUZ = 30;
const juzAyahs = {};
const juzTafsir = {};
const missingTafsir = [];
const missingSurah = new Set();

for (let juz = 1; juz <= TOTAL_JUZ; juz += 1) {
  const rows = ayahs
    .filter((a) => a.juz === juz)
    .sort((a, b) => a.surah_id - b.surah_id || a.ayah_number - b.ayah_number);

  const list = [];
  const surahs = [];
  const seen = new Set();
  const tafsir = {};

  for (const row of rows) {
    let text = (row.text_uthmani ?? row.text_ar ?? '').replace(/^\uFEFF/, '').trim();
    if (row.ayah_number === 1 && row.surah_id !== 1 && BASMALA && text.startsWith(BASMALA)) {
      text = text.slice(BASMALA.length).trim();
    }
    list.push({ s: row.surah_id, a: row.ayah_number, t: text });
    if (!seen.has(row.surah_id)) {
      seen.add(row.surah_id);
      const meta = surahMeta.get(row.surah_id);
      if (!meta) missingSurah.add(row.surah_id);
      const firstAyah = rows.find((r) => r.surah_id === row.surah_id);
      const firstText = (firstAyah?.text_uthmani ?? '').replace(/^\uFEFF/, '').trim();
      surahs.push({
        id: row.surah_id,
        name: meta?.name ?? `سورة ${row.surah_id}`,
        slug: meta?.slug ?? String(row.surah_id),
        page: firstAyah?.page ?? null,
        basmala: row.surah_id !== 1 && row.surah_id !== 9 && firstText.startsWith(BASMALA),
      });
    }
    const body = tafsirByAyah.get(`${row.surah_id}:${row.ayah_number}`);
    if (body) tafsir[`${row.surah_id}:${row.ayah_number}`] = body;
    else missingTafsir.push(`${row.surah_id}:${row.ayah_number}`);
  }

  if (list.length === 0) throw new Error(`juz ${juz} has no ayahs`);
  juzAyahs[juz] = { ayahs: list, surahs };
  juzTafsir[juz] = { juz, tafsir };
}

mkdirSync(join(root, 'content/tafsir'), { recursive: true });
mkdirSync(join(root, 'public/tafsir/juz'), { recursive: true });

writeFileSync(join(root, 'content/tafsir/juz-ayahs.json'), JSON.stringify(juzAyahs));
for (let juz = 1; juz <= TOTAL_JUZ; juz += 1) {
  const name = String(juz).padStart(3, '0');
  writeFileSync(join(root, `public/tafsir/juz/${name}.json`), JSON.stringify(juzTafsir[juz]));
}

const counts = Object.values(juzAyahs).map((j) => j.ayahs.length);
console.log(`tafsir-juz: ${ayahs.length} ayahs across ${TOTAL_JUZ} juz`);
console.log(`tafsir-juz: ayahs per juz ${Math.min(...counts)}-${Math.max(...counts)}`);
console.log(`tafsir-juz: ${tafsirByAyah.size} tafsir entries, ${missingTafsir.length} ayahs without tafsir`);
if (missingTafsir.length > 0) {
  console.log(`tafsir-juz: first missing ${missingTafsir.slice(0, 5).join(', ')}`);
}
const withBasmala = Object.values(juzAyahs).flatMap((j) => j.surahs).filter((s) => s.basmala).length;
console.log(`tafsir-juz: ${withBasmala} surah entries carry a basmala line`);
if (missingSurah.size > 0) {
  console.log(`tafsir-juz: surahs with no name in the mushaf index: ${[...missingSurah].join(', ')}`);
}
