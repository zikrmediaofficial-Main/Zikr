#!/usr/bin/env node
/**
 * Builds the 604-page mushaf from the committed offline Quran snapshot.
 *
 * Source: public/offline-content/v1/ayahs.json + surahs.json
 * Output: public/mushaf/pages/001.json .. 604.json + public/mushaf/index.json
 *
 * Every ayah keeps its Uthmani text; the basmala that the source prepends to
 * the first ayah of a surah is split out so the page can print it as a header,
 * except for Al-Fatiha (where it is ayah 1) and At-Tawbah (which has none).
 */
import { mkdir, readFile, writeFile, rm } from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const SNAPSHOT = path.join(root, "public/offline-content/v1");
const OUT = path.join(root, "public/mushaf");
const PAGES = path.join(OUT, "pages");
const BASMALA_NORMALIZED = "بسم الله الرحمن الرحيم";
// The snapshot writes the basmala with full diacritics that differ by edition
// (alef wasla, superscript alef, small high marks), so compare a stripped form
// and slice the original by walking the same characters.
const MARKS = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640\uFEFF]/g;
const stripMarks = (value) => value.replace(MARKS, "").replace(/[\u0622\u0623\u0625\u0671]/g, "\u0627");
function splitBasmala(text) {
  let consumed = 0;
  let normalized = "";
  for (let i = 0; i < text.length && normalized.length < BASMALA_NORMALIZED.length; i += 1) {
    consumed = i + 1;
    normalized += stripMarks(text[i]);
  }
  if (normalized !== BASMALA_NORMALIZED) return { basmala: false, rest: text };
  // Consume the trailing vowel marks and space that belong to the basmala.
  while (consumed < text.length && (stripMarks(text[consumed]) === "" || /\s/.test(text[consumed]))) {
    consumed += 1;
  }
  return { basmala: true, rest: text.slice(consumed).trim() };
}
const TOTAL_PAGES = 604;

const clean = (text) => String(text ?? "").replace(/^\uFEFF/, "").trim();

const ayahs = JSON.parse(await readFile(path.join(SNAPSHOT, "ayahs.json"), "utf8"));
const surahs = JSON.parse(await readFile(path.join(SNAPSHOT, "surahs.json"), "utf8"));
const surahName = new Map(surahs.map((row) => [row.id, row.name_ar]));

const byPage = new Map();
for (const row of ayahs) {
  const page = Number(row.page);
  if (!Number.isInteger(page) || page < 1 || page > TOTAL_PAGES) {
    throw new Error(`ayah ${row.surah_id}:${row.ayah_number} has no valid page (${row.page})`);
  }
  let text = clean(row.text_uthmani || row.text_ar);
  let basmala = false;
  if (row.ayah_number === 1 && row.surah_id !== 1 && row.surah_id !== 9) {
    const split = splitBasmala(text);
    text = split.rest;
    basmala = split.basmala;
  }
  const ayah = { s: row.surah_id, a: row.ayah_number, t: text };
  if (basmala) ayah.b = 1;
  if (row.sajda) ayah.sajda = 1;
  const bucket = byPage.get(page) ?? [];
  bucket.push(ayah);
  byPage.set(page, bucket);
}

await rm(PAGES, { recursive: true, force: true });
await mkdir(PAGES, { recursive: true });

const index = { pages: [], surahs: [] };
let written = 0;
for (let page = 1; page <= TOTAL_PAGES; page += 1) {
  const pageAyahs = byPage.get(page);
  if (!pageAyahs || !pageAyahs.length) throw new Error(`page ${page} has no ayahs`);
  pageAyahs.sort((a, b) => a.s - b.s || a.a - b.a);
  const surahIds = [...new Set(pageAyahs.map((a) => a.s))];
  const first = ayahs.find((row) => row.surah_id === pageAyahs[0].s && row.ayah_number === pageAyahs[0].a);
  const record = {
    page,
    juz: first?.juz ?? null,
    hizb: first?.hizb ?? null,
    surahs: surahIds.map((id) => ({ id, name: surahName.get(id) ?? "" })),
    ayahs: pageAyahs,
  };
  await writeFile(path.join(PAGES, `${String(page).padStart(3, "0")}.json`), `${JSON.stringify(record)}\n`, "utf8");
  index.pages.push({ p: page, juz: record.juz, surahs: surahIds });
  written += 1;
}

index.surahs = surahs
  .map((row) => ({
    id: row.id,
    name: row.name_ar,
    slug: row.slug,
    ayahs: row.ayahs_count,
    place: row.revelation_place,
    page: index.pages.find((entry) => entry.surahs.includes(row.id))?.p,
  }))
  .sort((a, b) => a.id - b.id);

await writeFile(path.join(OUT, "index.json"), `${JSON.stringify(index)}\n`, "utf8");

// Per-page tafsir (Al-Muyassar) so the reader can open it on demand without
// shipping the whole 4.5 MB file to the browser.
const TA = path.join(OUT, "tafsir");
await rm(TA, { recursive: true, force: true });
await mkdir(TA, { recursive: true });
const tafsirRows = JSON.parse(await readFile(path.join(SNAPSHOT, "tafsir.json"), "utf8"));
const pageOfAyah = new Map(ayahs.map((row) => [`${row.surah_id}:${row.ayah_number}`, Number(row.page)]));
const tafsirByPage = new Map();
for (const row of tafsirRows) {
  const page = pageOfAyah.get(`${row.surah_id}:${row.ayah_number}`);
  if (!page) continue;
  const bucket = tafsirByPage.get(page) ?? [];
  bucket.push({ s: row.surah_id, a: row.ayah_number, t: String(row.tafsir_ar ?? "").trim() });
  tafsirByPage.set(page, bucket);
}
let tafsirPages = 0;
for (let page = 1; page <= TOTAL_PAGES; page += 1) {
  const bucket = (tafsirByPage.get(page) ?? []).sort((a, b) => a.s - b.s || a.a - b.a);
  if (!bucket.length) continue;
  await writeFile(path.join(TA, `${String(page).padStart(3, "0")}.json`), `${JSON.stringify(bucket)}\n`, "utf8");
  tafsirPages += 1;
}

// Reciters for the page player. Every reciter's surah files follow
// <base_url_template>/<zero padded surah>.mp3.
const reciters = JSON.parse(await readFile(path.join(SNAPSHOT, "quran_reciters.json"), "utf8"));
const reciterList = reciters
  .filter((row) => row.base_url_template && row.code)
  .map((row) => ({ code: row.code, name: row.name_ar, template: row.base_url_template.replace(/\/$/, "") }));
await writeFile(path.join(OUT, "reciters.json"), `${JSON.stringify(reciterList)}\n`, "utf8");

const basmalaCount = index.pages.length && [...byPage.values()].flat().filter((a) => a.b === 1).length;
console.log(`pages written: ${written}`);
console.log(`ayahs: ${ayahs.length} · sajda: ${ayahs.filter((r) => r.sajda).length}`);
console.log(`basmala split out: ${basmalaCount} surahs (expected 112)`);
console.log(`tafsir pages: ${tafsirPages} · reciters: ${reciterList.length}`);
