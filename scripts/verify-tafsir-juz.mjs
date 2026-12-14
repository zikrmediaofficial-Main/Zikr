#!/usr/bin/env node
/**
 * The juz reading pages are generated data, so the check is that the generated
 * data still covers the Quran exactly once: 30 juz, 6,236 ayahs, every ayah with
 * a tafsir, and a static tafsir file for each juz that matches the ayah list.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const read = (path) => JSON.parse(readFileSync(join(root, path), 'utf8'));

const failures = [];
const TOTAL_AYAHS = 6236;
const TOTAL_JUZ = 30;

if (!existsSync(join(root, 'content/tafsir/juz-ayahs.json'))) {
  failures.push('content/tafsir/juz-ayahs.json is missing — run node scripts/build-tafsir-juz.mjs');
}

const bundle = existsSync(join(root, 'content/tafsir/juz-ayahs.json'))
  ? read('content/tafsir/juz-ayahs.json')
  : {};

const juzKeys = Object.keys(bundle);
if (juzKeys.length !== TOTAL_JUZ) {
  failures.push(`expected ${TOTAL_JUZ} juz, found ${juzKeys.length}`);
}

let ayahTotal = 0;
let tafsirTotal = 0;
const seen = new Set();

for (let juz = 1; juz <= TOTAL_JUZ; juz += 1) {
  const entry = bundle[String(juz)];
  if (!entry) {
    failures.push(`juz ${juz} is missing from the bundle`);
    continue;
  }
  if (!Array.isArray(entry.ayahs) || entry.ayahs.length === 0) {
    failures.push(`juz ${juz} has no ayahs`);
    continue;
  }
  if (!Array.isArray(entry.surahs) || entry.surahs.length === 0) {
    failures.push(`juz ${juz} has no surah list`);
  }
  ayahTotal += entry.ayahs.length;

  const file = join(root, `public/tafsir/juz/${String(juz).padStart(3, '0')}.json`);
  if (!existsSync(file)) {
    failures.push(`juz ${juz} has no static tafsir file`);
    continue;
  }
  const tafsir = read(`public/tafsir/juz/${String(juz).padStart(3, '0')}.json`);
  const entries = Object.keys(tafsir.tafsir ?? {});
  tafsirTotal += entries.length;

  for (const ayah of entry.ayahs) {
    const key = `${ayah.s}:${ayah.a}`;
    if (seen.has(key)) failures.push(`ayah ${key} appears in more than one juz`);
    seen.add(key);
    if (!ayah.t || ayah.t.length === 0) failures.push(`ayah ${key} has no text`);
    if (!tafsir.tafsir?.[key]) failures.push(`ayah ${key} in juz ${juz} has no tafsir`);
  }
}

// English layer: a licensed translation for every ayah, a static surah-name table,
// and temporary English tafsir entries that only ever point at real ayahs.
let englishTotal = 0;
let temporaryTotal = 0;

if (!existsSync(join(root, 'content/tafsir/rowwad-en.json'))) {
  failures.push('content/tafsir/rowwad-en.json is missing');
} else {
  const english = read('content/tafsir/rowwad-en.json');
  englishTotal = Object.keys(english).length;
  for (const key of seen) {
    const entry = english[key];
    if (!entry || typeof entry.t !== 'string' || entry.t.length === 0) {
      failures.push(`ayah ${key} has no English translation`);
    }
  }
  for (const key of Object.keys(english)) {
    if (!seen.has(key)) failures.push(`English translation has an unknown ayah ${key}`);
  }
  if (englishTotal !== TOTAL_AYAHS) {
    failures.push(`expected ${TOTAL_AYAHS} English translations, found ${englishTotal}`);
  }
}

if (!existsSync(join(root, 'content/tafsir/tafsir-en-temporary.json'))) {
  failures.push('content/tafsir/tafsir-en-temporary.json is missing');
} else {
  const temporary = read('content/tafsir/tafsir-en-temporary.json');
  temporaryTotal = Object.keys(temporary).length;
  if (temporaryTotal === 0) failures.push('the temporary English tafsir is empty');
  for (const [key, value] of Object.entries(temporary)) {
    if (!seen.has(key)) failures.push(`temporary English tafsir has an unknown ayah ${key}`);
    if (typeof value !== 'string' || value.trim().length === 0) {
      failures.push(`temporary English tafsir for ${key} is empty`);
    }
  }
}

if (!existsSync(join(root, 'content/tafsir/surah-names-en.json'))) {
  failures.push('content/tafsir/surah-names-en.json is missing');
} else {
  const names = read('content/tafsir/surah-names-en.json');
  const ids = Object.keys(names);
  if (ids.length !== 114) failures.push(`expected 114 English surah names, found ${ids.length}`);
  for (let id = 1; id <= 114; id += 1) {
    const name = names[String(id)];
    if (typeof name !== 'string' || name.trim().length === 0) {
      failures.push(`English surah name ${id} is missing`);
    }
  }
}

if (ayahTotal !== TOTAL_AYAHS) {
  failures.push(`expected ${TOTAL_AYAHS} ayahs across the juz, found ${ayahTotal}`);
}
if (tafsirTotal !== TOTAL_AYAHS) {
  failures.push(`expected ${TOTAL_AYAHS} tafsir entries across the juz, found ${tafsirTotal}`);
}

if (failures.length > 0) {
  console.error('tafsir-juz: FAILED');
  for (const failure of failures.slice(0, 20)) console.error(`  - ${failure}`);
  if (failures.length > 20) console.error(`  … and ${failures.length - 20} more`);
  process.exit(1);
}

console.log(
  `tafsir-juz: OK — ${TOTAL_JUZ} juz, ${ayahTotal} ayahs, ${tafsirTotal} tafsir entries, ${englishTotal} English translations, ${temporaryTotal} temporary English tafsir entries, 114 English surah names, one static file per juz`,
);
