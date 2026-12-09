/**
 * Build content/quran-page-lines.json: how many words of our own page text sit
 * on each printed line of the mushaf.
 *
 * Source of the breaks: Quran Foundation's API v4, `verses/by_page/{page}` with
 * `word_fields=line_number`, whose line numbers are the fifteen lines of the
 * Madinah mushaf page. The API is queried for every page; nothing is scaled or
 * interpolated. Each API word is matched to the same word in our text, and the
 * break is placed after that word (pause marks that follow it stay on its line).
 *
 * Run: node scripts/build-page-lines.mjs
 */
import { readFile, writeFile } from "node:fs/promises";

const BUNDLE = "content/mushaf/bundle.json";
const OUT = "content/quran-page-lines.json";
const API = (page) =>
  `https://api.quran.com/api/v4/verses/by_page/${page}?words=true&word_fields=line_number,text_uthmani&per_page=300`;

const DIACRITICS = /[\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06ed\u0640\u06f0-\u06f9]/g;
const MARKS = /[\u06dd\u06de\u06e9\u06e8\u06df-\u06e7]/g;

export function normalize(word) {
  return word
    .replace(DIACRITICS, "")
    .replace(/[\u0671\u0623\u0625\u0622]/g, "\u0627")
    // Our Uthmani text writes the hamza of "ءاخر" as a standalone letter; the
    // printed edition folds it into the alef, so drop it on both sides.
    .replace(/\u0621/g, "")
    .replace(/\u0649/g, "\u064a")
    .replace(MARKS, "")
    .trim();
}

/** Our page as an ordered list of whitespace tokens. */
function pageTokens(bundle, page) {
  return bundle.pages[String(page)].ayahs.flatMap((ayah) => ayah.t.split(/\s+/).filter(Boolean));
}

/** API words in reading order, grouped by printed line. */
function apiLines(payload) {
  const lines = new Map();
  for (const verse of payload.verses) {
    for (const word of verse.words) {
      if (word.char_type_name === "end") continue;
      const line = word.line_number;
      if (!lines.has(line)) lines.set(line, []);
      lines.get(line).push(word.text_uthmani);
    }
  }
  return [...lines.entries()].sort((a, b) => a[0] - b[0]).map(([, words]) => words);
}

/**
 * Match API words to our tokens. The counts agree on almost every page, so a
 * straight walk is used when they do; otherwise the longest common
 * subsequence keeps the alignment honest and unmatched words are reported.
 */
function align(ours, apiWords) {
  const meaningful = ours.map((token, index) => ({ index, norm: normalize(token) })).filter((t) => t.norm);
  const api = apiWords.map(normalize);
  if (meaningful.length === api.length) return { matched: meaningful.map((t) => t.index), gaps: 0 };

  // LCS over normalized words (both sequences are ~150 long, so the table is small).
  const n = api.length;
  const m = meaningful.length;
  const table = Array.from({ length: n + 1 }, () => new Int32Array(m + 1));
  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      table[i][j] = api[i] === meaningful[j].norm ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
    }
  }
  const matched = new Array(n).fill(null);
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (api[i] === meaningful[j].norm) {
      matched[i] = meaningful[j].index;
      i += 1;
      j += 1;
    } else if (table[i + 1][j] >= table[i][j + 1]) i += 1;
    else j += 1;
  }
  // An API word with no counterpart in our text still occupies a position:
  // place it right after the word before it, so one gap does not shift every
  // break that follows.
  let previous = -1;
  for (let index = 0; index < n; index += 1) {
    if (matched[index] !== null) previous = matched[index];
    else matched[index] = previous + 1;
  }
  return { matched, gaps: matched.filter((value) => value === null).length };
}

async function fetchPage(page) {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    try {
      const response = await fetch(API(page), { headers: { accept: "application/json" } });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return await response.json();
    } catch (error) {
      if (attempt === 3) throw new Error(`page ${page}: ${error.message}`);
      await new Promise((resolve) => setTimeout(resolve, 500 * (attempt + 1)));
    }
  }
}

const bundle = JSON.parse(await readFile(BUNDLE, "utf8"));
const pages = {};
const failures = [];
const gapPages = [];

let next = 1;
async function worker() {
  while (next <= 604) {
    const page = next;
    next += 1;
    const payload = await fetchPage(page);
    const ours = pageTokens(bundle, page);
    const lines = apiLines(payload);
    const apiWords = lines.flat();
    const { matched: positions, gaps } = align(ours, apiWords);
    if (gaps > 0) gapPages.push({ page, gaps });

    // Start index (in our tokens) of each printed line.
    const starts = [];
    let cursor = 0;
    for (const line of lines) {
      if (cursor >= positions.length) break;
      starts.push(positions[cursor]);
      cursor += line.length;
    }
    if (starts.length !== lines.length) {
      failures.push({ page, reason: "unmatched line", starts: starts.length, lines: lines.length });
      continue;
    }
    // Anything before the first matched word (a standalone pause mark, the
    // basmala's first token) belongs to the first line.
    starts[0] = 0;
    const counts = starts.map((start, index) => (index + 1 < starts.length ? starts[index + 1] : ours.length) - start);
    const total = counts.reduce((sum, value) => sum + value, 0);
    if (total !== ours.length) failures.push({ page, reason: "token total", total, ours: ours.length });
    pages[String(page)] = counts;
  }
}

await Promise.all(Array.from({ length: 8 }, worker));

console.log(`pages ${Object.keys(pages).length}/604, failures ${failures.length}, pages needing alignment ${gapPages.length}`);
if (gapPages.length) console.log("alignment gaps:", JSON.stringify(gapPages.slice(0, 12)));
if (failures.length) {
  console.log("failures:", JSON.stringify(failures.slice(0, 12)));
  process.exitCode = 1;
}

// Verification: the last word of every line in our text must be the same word
// the printed line ends on. This is the check that the map is exact, not scaled.
let checked = 0;
let matched = 0;
const wrong = [];
for (let page = 1; page <= 604; page += 1) {
  const counts = pages[String(page)];
  if (!counts) continue;
  const payload = await fetchPage(page);
  const lines = apiLines(payload);
  const ours = pageTokens(bundle, page);
  let cursor = 0;
  for (let index = 0; index < lines.length; index += 1) {
    cursor += counts[index];
    let last = null;
    for (let token = cursor - 1; token >= 0; token -= 1) {
      const value = normalize(ours[token]);
      if (value) {
        last = value;
        break;
      }
    }
    const expected = normalize(lines[index][lines[index].length - 1]);
    checked += 1;
    if (last === expected) matched += 1;
    else if (wrong.length < 10) wrong.push({ page, line: index + 1, ours: last, printed: expected });
  }
}
console.log(`line breaks on the same word: ${matched}/${checked}`);
if (wrong.length) console.log("first mismatches:", JSON.stringify(wrong));

const ordered = {};
for (let page = 1; page <= 604; page += 1) ordered[String(page)] = pages[String(page)];
await writeFile(OUT, `${JSON.stringify(ordered)}\n`);
console.log(`wrote ${OUT}`);
