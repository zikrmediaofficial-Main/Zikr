import 'server-only';

import { supabaseServerAnonRequest } from '@/lib/supabase/server';
import { getSurahName } from '@/features/quran/utils/surah-names';
import { stripArabicMarks } from '@/lib/search/arabic-marks';
import { surahNameToId } from '@/features/quran/utils/surah-mapping';

/**
 * The verses an answer names, read back from the Quran the site holds.
 *
 * «المراجع والثقة» may only show what the answer itself used, and a verse is used when
 * the answer names its reference. Comparing that reference as a string fails on the
 * forms a model actually writes («سورة الرعد، آية 28», «الرعد: 28», «البقرة ٢٤٩»), so a
 * comfort answer that quoted «ألا بذكر الله تطمئن القلوب» carried no ayah card while an
 * article that mentions the verse sat in the block. Reading the reference by surah and
 * ayah number and fetching the ayah makes the citation and the block agree, and it shows
 * the verse itself rather than a tafsir paragraph about it.
 *
 * A reference the Quran does not hold resolves to nothing. The block stays empty rather
 * than showing the nearest verse.
 */

const MAX_VERSES = 3;

function foldDigits(value: string): string {
  return value
    .replace(/[\u0660-\u0669]/g, digit => String(digit.charCodeAt(0) - 0x0660))
    .replace(/[\u06f0-\u06f9]/g, digit => String(digit.charCodeAt(0) - 0x06f0));
}

/** Same folding the rest of the search uses: no diacritics, one alif, one yaa, one taa. */
function normalizeName(value: string): string {
  return stripArabicMarks(foldDigits(String(value ?? '')).normalize('NFKC'))
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/\s+/g, ' ')
    .trim();
}

const SURAH_BY_NAME = new Map<string, number>(
  Object.entries(surahNameToId).map(([name, id]) => [normalizeName(name), id]),
);

function escapeForRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Longest name first, so «آل عمران» wins over any shorter name inside it. */
const NAME_ALTERNATION = [...SURAH_BY_NAME.keys()]
  .sort((a, b) => b.length - a.length)
  .map(escapeForRegExp)
  .join('|');

const SURAH_THEN_NUMBER = new RegExp(
  `(?<![\\p{L}])(${NAME_ALTERNATION})(?![\\p{L}])\\s*(?:[،,:]\\s*)?(?:ايه\\s*)?(\\d{1,3})(?!\\d)`,
  'gu',
);
const NAMED_AFTER_SURAH = /(?:سوره|سورة)\s+([^،,:\n]{1,30}?)\s*[،,:]?\s*(?:ايه\s*)?(\d{1,3})(?!\d)/gu;
const NUMBERED = /(?:سوره|سورة)\s*(?:رقم\s*)?(\d{1,3})\s*[،,:]?\s*ايه\s*(\d{1,3})/gu;

export type VerseReference = { surah: number; ayah: number };

/**
 * Every verse reference the answer prints, in the order it prints them.
 *
 * A surah name followed by a number is only trusted where a reference lives: inside
 * parentheses, after a dash, or right after «سورة». «الناس 3» in ordinary prose is not a
 * reference, and a parser that treats it as one puts a verse card under an answer that
 * never quoted it.
 */
export function parseVerseReferences(answer: string): VerseReference[] {
  const text = normalizeName(answer);
  const hits: (VerseReference & { at: number })[] = [];
  const push = (surah: number, ayah: number, at: number) => {
    if (!Number.isFinite(surah) || !Number.isFinite(ayah)) return;
    if (surah < 1 || surah > 114 || ayah < 1 || ayah > 286) return;
    if (hits.some(item => item.surah === surah && item.ayah === ayah)) return;
    hits.push({ surah, ayah, at });
  };

  // «سورة 3، آية 124» / «سورة رقم 3، آية 124» — unambiguous wherever it appears.
  for (const match of text.matchAll(NUMBERED)) {
    push(Number(match[1]), Number(match[2]), match.index ?? 0);
  }
  // «سورة الرعد، آية 28» — the word «سورة» makes it a reference on its own.
  for (const match of text.matchAll(NAMED_AFTER_SURAH)) {
    const id = SURAH_BY_NAME.get(match[1].trim());
    if (id) push(id, Number(match[2]), match.index ?? 0);
  }

  const segments: { text: string; at: number }[] = [];
  for (const match of text.matchAll(/\(([^()]{2,200})\)/gu)) {
    segments.push({ text: match[1], at: (match.index ?? 0) + 1 });
  }
  for (const match of text.matchAll(/[—–]\s*([^\n()]{2,120})/gu)) {
    segments.push({ text: match[1], at: (match.index ?? 0) + 1 });
  }
  for (const segment of segments) {
    for (const match of segment.text.matchAll(SURAH_THEN_NUMBER)) {
      const id = SURAH_BY_NAME.get(match[1].trim());
      if (id) push(id, Number(match[2]), segment.at + (match.index ?? 0));
    }
  }

  return hits
    .sort((a, b) => a.at - b.at)
    .slice(0, MAX_VERSES)
    .map(({ surah, ayah }) => ({ surah, ayah }));
}

function verseLabel(surah: number, ayah: number): string {
  const name = getSurahName(surah);
  return name ? `${name}: ${ayah}` : `سورة ${surah}: ${ayah}`;
}

/** The ayah text for each reference the answer names, read from the Quran this site holds. */
export async function resolveVersesIn(answer: string): Promise<{ text: string; reference: string }[]> {
  const references = parseVerseReferences(answer);
  if (references.length === 0) return [];

  const rows = await Promise.all(references.map(async reference => {
    try {
      const found = await supabaseServerAnonRequest<Record<string, unknown>[]>(
        `/rest/v1/quran_ayahs?select=surah_id,ayah_number,text_ar,text_uthmani&surah_id=eq.${reference.surah}&ayah_number=eq.${reference.ayah}&limit=1`,
      );
      return { reference, row: found[0] };
    } catch (error) {
      console.warn('[spiritual-ai] verse lookup failed', error instanceof Error ? error.message : error);
      return { reference, row: undefined };
    }
  }));

  return rows
    .filter((item): item is { reference: VerseReference; row: Record<string, unknown> } => Boolean(item.row))
    .map(item => ({
      text: String(item.row.text_ar ?? item.row.text_uthmani ?? '').replace(/\s+/g, ' ').trim(),
      reference: verseLabel(item.reference.surah, item.reference.ayah),
    }))
    .filter(verse => verse.text.length > 0);
}
