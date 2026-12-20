import type { MushafPage } from "@/lib/content/mushaf";

/**
 * The rows a printed page of the mushaf is set in.
 *
 * Kept out of the reader component so the row shape can be tested against the
 * real page files: the rows are the page, and a row that should not exist shows
 * up as a line that is not on the printed page.
 */

export type SurahMeta = { id: number; name: string; ayahs: number; slug?: string };

const englishName = (meta?: SurahMeta) =>
  meta?.slug
    ? meta.slug
        .split("-")
        .map((part) => (part ? part[0].toUpperCase() + part.slice(1) : part))
        .join("-")
    : (meta?.name ?? "");

export type LeafItem = {
  text: string;
  s: number;
  a: number;
  ayahText: string;
  number?: number;
  sajda?: 1;
};

export type LeafRow =
  | { kind: "band"; label: string }
  | { kind: "basmala" }
  | { kind: "words"; items: LeafItem[] };

/**
 * Split a page into the mushaf's own rows. Word counts per row come from the
 * quran.com line map, already scaled onto this text's word count, so a page
 * draws as fixed justified lines instead of one flowing block.
 */
export function buildLeafRows(page: MushafPage, lengths: number[], isEnglish: boolean, surahsIndex: SurahMeta[]): LeafRow[] {
  const rows: LeafRow[] = [];
  let items: LeafItem[] = [];
  let rowIndex = 0;
  let used = 0;
  // null means "no ayah of this page has been placed yet". A surah index can
  // never be null, so a page that opens in the middle of a surah cannot be
  // mistaken for a page where that surah begins.
  let previousSurah: number | null = null;
  const closeRow = () => {
    if (items.length > 0) rows.push({ kind: "words", items });
    items = [];
    used = 0;
  };
  for (const ayah of page.ayahs) {
    // The band belongs where the surah begins: on the page's first ayah only
    // when that ayah is the surah's first, and on any later ayah that opens a
    // surah. A page that continues a surah opens straight into its lines.
    const firstOnPage = previousSurah === null;
    const opensSurah = ayah.a === 1 && (firstOnPage || ayah.s !== previousSurah);
    previousSurah = ayah.s;
    if (opensSurah) {
      closeRow();
      const surah = page.surahs.find((row) => row.id === ayah.s);
      rows.push({
        kind: "band",
        label: isEnglish ? englishName(surahsIndex.find((row) => row.id === ayah.s)) : `سورة ${surah?.name ?? ""}`,
      });
      if (ayah.b === 1) rows.push({ kind: "basmala" });
    }
    const words = ayah.t.split(/\s+/).filter(Boolean);
    for (const word of words) {
      items.push({ text: word, s: ayah.s, a: ayah.a, ayahText: ayah.t });
      used += 1;
      if (used >= (lengths[rowIndex] ?? lengths[lengths.length - 1] ?? 10)) {
        rowIndex += 1;
        closeRow();
      }
    }
    // The verse number closes the line the ayah ends on. When the ayah ends
    // exactly at the end of a printed line the row has already closed, and the
    // number used to start a row of its own, pushing every line below it down.
    const number: LeafItem = { text: "", s: ayah.s, a: ayah.a, ayahText: ayah.t, number: ayah.a, sajda: ayah.sajda };
    const lastRow = rows[rows.length - 1];
    if (items.length === 0 && lastRow?.kind === "words") lastRow.items.push(number);
    else items.push(number);
  }
  closeRow();
  return rows;
}
