/**
 * Backfill Hadith English by matching Arabic text.
 *
 * The English sync in `sync-hadith-english.ts` looks rows up by collection and number, which
 * only works while our numbering matches the source's. It does not: our rows come from
 * Open-Hadith-Data, whose order differs after the first few entries in most collections, so
 * that sync reports rows found and writes none.
 *
 * This script ignores numbering entirely. It downloads each collection's Arabic and English
 * editions, pairs them by the source's own number, normalises the Arabic, and matches our
 * rows by exact normalised text. A row is only written when the Arabic matches exactly and
 * the row has no English yet, so nothing is guessed and nothing is overwritten.
 *
 *   npx tsx scripts/backfill-hadith-english.ts --dry-run --book bukhari --sample 5
 *   npx tsx scripts/backfill-hadith-english.ts --book bukhari
 */

import { supabaseServerAdminRequest } from "../src/lib/supabase/admin-rest";

type Edition = { hadiths: Array<{ hadithnumber: number; text: string }> };
type Row = { id: string; hadith_number: string; text_ar: string | null; text_en: string | null };

/** Our book slug -> the fawazahmed0 edition name that carries the same collection. */
const EDITIONS: Record<string, string> = {
  bukhari: "bukhari",
  muslim: "muslim",
  abudawud: "abudawud",
  tirmidhi: "tirmidhi",
  nasai: "nasai",
  ibnmajah: "ibnmajah",
  muwatta: "malik",
};

const CDN = "https://cdn.jsdelivr.net/gh/fawazahmed0/hadith-api@1/editions";
const PAGE = 500;
const WRITE_BATCH = 100;

const DIACRITICS = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g;
const NON_ARABIC = /[^\u0621-\u064A\s]/g;

/**
 * Fold Arabic to a comparison key: no diacritics, no tatweel, unified hamza/alef forms,
 * ta marbuta as ha, no punctuation or Latin digits, single spaces. The same function runs on
 * both sides of the comparison, so any consistent choice works.
 */
export function normalizeArabic(value: string | null | undefined): string {
  if (!value) return "";
  return value
    .replace(/[\u200e\u200f]/g, "")
    .replace(DIACRITICS, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/[ؤئ]/g, "ء")
    .replace(NON_ARABIC, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function flag(name: string): string | null {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] ?? "" : null;
}

function hasFlag(name: string): boolean {
  return process.argv.includes(`--${name}`);
}

async function loadEdition(name: string): Promise<Edition> {
  const response = await fetch(`${CDN}/${name}.json`);
  if (!response.ok) throw new Error(`Edition ${name} unavailable (${response.status})`);
  return (await response.json()) as Edition;
}

async function buildIndex(book: string): Promise<Map<string, string>> {
  const edition = EDITIONS[book];
  if (!edition) throw new Error(`No source edition mapped for ${book}`);
  const [arabic, english] = await Promise.all([loadEdition(`ara-${edition}`), loadEdition(`eng-${edition}`)]);
  const englishByNumber = new Map(english.hadiths.map(row => [row.hadithnumber, row.text]));
  const index = new Map<string, string>();
  for (const row of arabic.hadiths) {
    const text = (englishByNumber.get(row.hadithnumber) ?? "").trim();
    if (!text) continue;
    const key = normalizeArabic(row.text);
    if (!key) continue;
    // A key seen twice is ambiguous; drop it rather than pick one at random.
    if (index.has(key)) {
      index.delete(key);
      continue;
    }
    index.set(key, text);
  }
  return index;
}

async function loadMissing(book: string, offset: number): Promise<Row[]> {
  const query = new URLSearchParams({
    select: "id,hadith_number,text_ar,text_en",
    published: "eq.true",
    or: "(text_en.is.null,text_en.eq.)",
    order: "hadith_number.asc",
    limit: String(PAGE),
    offset: String(offset),
  });
  const rows = await supabaseServerAdminRequest<Row[]>(
    `/rest/v1/hadiths?book_id=eq.${book}&${query}`,
  );
  return rows ?? [];
}

async function bookIdFor(slug: string): Promise<string> {
  const rows = await supabaseServerAdminRequest<Array<{ id: string }>>(
    `/rest/v1/hadith_books?select=id&slug=eq.${slug}`,
  );
  const id = rows?.[0]?.id;
  if (!id) throw new Error(`Unknown hadith book: ${slug}`);
  return id;
}

async function writeEnglish(updates: Array<{ id: string; text: string }>): Promise<number> {
  let written = 0;
  for (let index = 0; index < updates.length; index += WRITE_BATCH) {
    const chunk = updates.slice(index, index + WRITE_BATCH);
    await Promise.all(
      chunk.map(update =>
        supabaseServerAdminRequest(`/rest/v1/hadiths?id=eq.${update.id}&or=(text_en.is.null,text_en.eq.)`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json", Prefer: "return=minimal" },
          body: JSON.stringify({ text_en: update.text }),
        }),
      ),
    );
    written += chunk.length;
  }
  return written;
}

async function main() {
  const slug = flag("book");
  if (!slug) throw new Error("Pass --book <slug>");
  const dryRun = hasFlag("dry-run");
  const sampleSize = Number(flag("sample") ?? 5);

  const [bookId, index] = await Promise.all([bookIdFor(slug), buildIndex(slug)]);
  let offset = 0;
  let seen = 0;
  let matched = 0;
  const updates: Array<{ id: string; text: string }> = [];
  const samples: Array<{ number: string; arabic: string; english: string }> = [];

  for (;;) {
    const rows = await loadMissing(bookId, offset);
    if (rows.length === 0) break;
    for (const row of rows) {
      seen += 1;
      const english = index.get(normalizeArabic(row.text_ar));
      if (!english) continue;
      matched += 1;
      updates.push({ id: row.id, text: english });
      if (samples.length < sampleSize) {
        samples.push({
          number: row.hadith_number,
          arabic: (row.text_ar ?? "").slice(0, 120),
          english: english.slice(0, 160),
        });
      }
    }
    offset += rows.length;
    if (rows.length < PAGE) break;
  }

  const summary = { book: slug, dryRun, missingRows: seen, matched, indexSize: index.size };
  if (dryRun) {
    console.log(JSON.stringify({ ...summary, samples }, null, 2));
    return;
  }

  const written = await writeEnglish(updates);
  console.log(JSON.stringify({ ...summary, written }, null, 2));
}

const invokedDirectly = process.argv[1]?.includes("backfill-hadith-english") ?? false;
if (invokedDirectly) {
  main().catch(error => {
    console.error("[backfill-hadith-english] failed:", error);
    process.exitCode = 1;
  });
}
