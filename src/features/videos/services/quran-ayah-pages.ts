import { paginateCaptionText } from "./video-composition";

/**
 * The page plan for a quran film's card, so the verses stay whole.
 *
 * The bundled quran path lost its words on 2026-12-15, when the card was cut down to the surah name and
 * its ayah range because the mark gate refused a verse drawn with detached diacritics. The gate now seats
 * marks with complex shaping and measures every render against a verified reference, so the words can come
 * back - and coming back means being drawn as verses rather than as one paragraph.
 *
 * Two rules, both learned from a probe frame rather than from taste:
 *
 * 1. A page never splits an ayah. The word-count paginator broke 105:4 and 105:5 across two pages, and the
 *    scenario spec for the verse branch has said all along that a span is never split mid-ayah. A page holds
 *    whole ayahs; only an ayah too long for an empty page is split, and then it is named in `splitAyahs` so
 *    the caller can see it instead of discovering it on a frame.
 *
 * 2. The basmala appears once, at the opening. The mushaf rows store it inside the first ayah (and for
 *    al-Fatiha the basmala *is* ayah 1), so it is kept there - the recitation opens with it. A basmala on any
 *    later ayah is stripped, because that would be a line the recitation does not repeat.
 */

/** The opening words, as this mushaf writes them, without their diacritics compared for equality. */
const BASMALA_MARKS = /^[\u061F\u0640\s]*/u;
const BASMALA_WORDS = ["بسم", "الله", "الرحمن", "الرحيم"];

/** Strip diacritics and Quranic annotation marks, and fold the letter forms, so spellings compare equal. */
function bareArabic(value: string): string {
  return value
    // A drawn line break is a space to a reader, and the pages carry them.
    .replace(/\\N/gu, " ")
    .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u08D3-\u08FF\uFEFF\u0640]/gu, "")
    // Alef wasla, alef with hamza above or below, and alef with madda are the same letter to a reader; the
    // basmala in this mushaf opens with alef wasla, so comparing against plain alef needs the fold.
    .replace(/[\u0671\u0623\u0625\u0622]/gu, "\u0627")
    .replace(/\u0649/gu, "\u064A")
    .replace(/\u0629/gu, "\u0647")
    .replace(BASMALA_MARKS, "")
    .replace(/\s+/gu, " ")
    .trim();
}

/** The basmala this text starts with, exactly as it was written, or null when it starts with something else. */
export function leadingBasmala(text: string): string | null {
  // A drawn line break is a space to a reader. Working on the flattened text keeps the word count honest
  // whether the caller passes an ayah or a page that already carries breaks.
  const flat = text.replace(/\\N/g, " ").replace(/\s+/gu, " ").trim();
  const words = flat.split(" ").filter(Boolean);
  if (words.length < BASMALA_WORDS.length) return null;
  const opening = words.slice(0, BASMALA_WORDS.length).map((word) => bareArabic(word)).join(" ");
  if (opening !== BASMALA_WORDS.join(" ")) return null;
  return words.slice(0, BASMALA_WORDS.length).join(" ");
}

export type QuranFilmAyah = { ayahNumber: number; text: string };

/**
 * The ayah texts a film draws, with any basmala after the opening removed.
 *
 * The first ayah keeps whatever it starts with, because that is the recitation's opening line and for
 * al-Fatiha it is the ayah itself.
 */
export function quranFilmAyahTexts(ayahs: readonly QuranFilmAyah[]): string[] {
  return ayahs
    .map((ayah) => ayah.text.replace(/\\N/g, " ").replace(/\s+/gu, " ").trim())
    .filter((text) => text.length > 0)
    .map((text, index) => {
      if (index === 0) return text;
      const basmala = leadingBasmala(text);
      if (!basmala) return text;
      const rest = text.slice(basmala.length).trim();
      // An ayah that is nothing but the basmala is left alone rather than emptied: an empty page is worse
      // than a repeated opening line, and this cannot happen in the mushaf this repo carries.
      return rest.length > 0 ? rest : text;
    });
}

/**
 * The ayahs this renderer may draw across pages, by chapter, and no others.
 *
 * The rule is that a page never splits an ayah. It has one exception, and the exception is a list rather
 * than a loosened rule: a page that continues an ayah now carries an ayah marker, so a continuation page
 * can no longer be mistaken for the start of a new verse. That is what lets a chapter whose verses run
 * past two pages be filmable at all.
 *
 * The lists are measured, not chosen. At the quran wrap of 34 characters a line and 3 lines a page a
 * page holds 102 characters, so an ayah longer than 204 cannot stay on one page. These are exactly the
 * bundled ayahs that pass it: Al-Jumu'ah 5 is 221 characters, Al-Munafiqun 1 and 4 are 209 and 240.
 * Every other ayah of every bundled chapter stays whole, and the page test compares this map with what
 * the planner actually splits, in both directions - so an entry that no longer splits fails the test as
 * surely as a split that is not listed. When the wrap moved from 26 to 34 on 2026-12-18 this map went
 * from thirteen ayahs to three, and Al-Bayyina's two entries went with it: its longest ayah is 185
 * characters, and 204 fit two pages.
 */
export const AYAHS_DRAWN_ACROSS_PAGES: Readonly<Record<number, readonly number[]>> = {
  62: [5],
  63: [1, 4],
};

/** Whether this ayah may be drawn across pages: only the chapters above, and only for those ayahs. */
export function mayDrawAyahAcrossPages(surahId: number, ayahNumber: number): boolean {
  return (AYAHS_DRAWN_ACROSS_PAGES[surahId] ?? []).includes(ayahNumber);
}

export type AyahPageMeta = {
  /** The ayah the page opens with, or the ayah it continues. */
  ayahNumber: number;
  /**
   * True when the page is the tail of an ayah that began on an earlier page.
   *
   * A page that continues a verse has to say so, or it reads as a new verse: Al-Jumu'ah 5 is 221
   * characters and runs to four pages, and page ten looked exactly like the start of an ayah.
   */
  continuation: boolean;
};

export type AyahPagePlan = {
  pages: string[];
  /** One entry per page, in the same order, saying which ayah each page belongs to. */
  pageAyahs: AyahPageMeta[];
  /** Ayahs drawn on a page of their own because the verse is longer than one page. Empty is the usual case. */
  overflowAyahs: number[];
  /** Ayahs that could not fit even a page of their own and were split. Only an ayah over twice the page. */
  splitAyahs: number[];
};

/**
 * Pack whole ayahs into pages of at most `lineChars * linesPerPage` characters.
 *
 * A page is filled with as many whole ayahs as fit. A verse longer than a whole page gets a page of its own
 * rather than being cut: al-Fatiha's last ayah is 90 characters against a 78-character page, and cutting it
 * would be the defect this function exists to prevent. Only an ayah longer than two pages is split, and then
 * it is named in `splitAyahs`, because at that length there is no whole-page answer at this size.
 */
export function planAyahPages(
  ayahs: readonly QuranFilmAyah[],
  options: { lineChars: number; linesPerPage: number },
): AyahPagePlan {
  const lineChars = Math.max(12, Math.floor(options.lineChars));
  const linesPerPage = Math.max(1, Math.floor(options.linesPerPage));
  const budget = lineChars * linesPerPage;
  const texts = quranFilmAyahTexts(ayahs);
  const pages: string[] = [];
  const pageAyahs: AyahPageMeta[] = [];
  const overflowAyahs: number[] = [];
  const splitAyahs: number[] = [];
  let current: string[] = [];
  let currentLength = 0;
  let currentAyah = 0;

  const flush = () => {
    if (!current.length) return;
    pages.push(wrapPageLines(current.join(" "), lineChars));
    pageAyahs.push({ ayahNumber: currentAyah, continuation: false });
    current = [];
    currentLength = 0;
  };

  const kept = ayahs.filter((ayah) => ayah.text.trim().length > 0);
  texts.forEach((text, index) => {
    const ayahNumber = kept[index]?.ayahNumber ?? index + 1;
    if (text.length > budget * 2) {
      // Longer than two pages: there is no whole-page answer at this size, so it is split and said so.
      flush();
      splitAyahs.push(ayahNumber);
      paginateCaptionText(text, lineChars, linesPerPage).forEach((piece, pieceIndex) => {
        pages.push(piece);
        // Every page after the first is a continuation of this ayah, and carries its number.
        pageAyahs.push({ ayahNumber, continuation: pieceIndex > 0 });
      });
      return;
    }
    if (text.length > budget) {
      // Longer than one page, shorter than two: it gets a page of its own and stays whole.
      flush();
      overflowAyahs.push(ayahNumber);
      pages.push(wrapPageLines(text, lineChars));
      pageAyahs.push({ ayahNumber, continuation: false });
      return;
    }
    const joined = current.length ? currentLength + 1 + text.length : text.length;
    if (joined > budget) flush();
    if (!current.length) currentAyah = ayahNumber;
    current.push(text);
    currentLength = current.length === 1 ? text.length : currentLength + 1 + text.length;
  });
  flush();
  return { pages, pageAyahs, overflowAyahs, splitAyahs };
}

/**
 * Break one page into drawn lines of at most `lineChars`, joined with the ASS line break.
 *
 * The composition's style wraps nothing on its own (WrapStyle 2), so a page that carries no breaks is drawn as
 * one long line and runs off both edges of the frame. The word-count paginator inserts its own breaks; a page
 * packed from whole ayahs has to do the same, and a page holding one long ayah is allowed more lines than
 * `linesPerPage` rather than being cut in two.
 */
export function wrapPageLines(page: string, lineChars: number): string {
  const width = Math.max(12, Math.floor(lineChars));
  const words = page.replace(/\\N/g, " ").split(/\s+/u).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    if (!line) {
      line = word;
      continue;
    }
    if (line.length + 1 + word.length <= width) line += " " + word;
    else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  return lines.join("\\N");
}

/** The words of the film as one string, which is what the row's approved text has to be. */
export function quranFilmBodyText(ayahs: readonly QuranFilmAyah[]): string {
  return quranFilmAyahTexts(ayahs).join(" ");
}

/**
 * The window of a film a clip covers, named by ayah rather than by seconds.
 *
 * Seconds are what a cut is made of, but ayahs are what a clip IS: the unit is one verse, and the two ends
 * of the clip are decided by where that verse starts and ends. Naming the window this way is also what lets
 * the caption track be planned for the clip instead of for the film - the plan reads the same list the film
 * was rendered from, and keeps the part the clip covers.
 */
export type VideoClipSpec = {
  /** The first ayah in the clip, inclusive. */
  fromAyah: number;
  /** The last ayah in the clip, inclusive. A long ayah stays one clip, so this is normally equal to the first. */
  toAyah: number;
};

/** The clip a row describes, or null when the row is a film. Never guesses a window from a malformed block. */
export function parseVideoClipSpec(value: unknown): VideoClipSpec | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const from = Number(record.fromAyah);
  const to = Number(record.toAyah);
  if (!Number.isInteger(from) || !Number.isInteger(to)) return null;
  if (from < 1 || to < from) return null;
  return { fromAyah: from, toAyah: to };
}

/**
 * The page plan for a clip: the clip's own ayahs, laid out at the film's own wrap.
 *
 * This is the whole of the card re-timing. A clip that carries the film's ayah list and is timed against
 * the clip's own fifteen seconds compresses thirteen cards into fifteen seconds, and the card either side
 * of the cut survives for a fraction of a second at the clip's edge. Planning from the clip's ayahs means
 * the neighbouring card is not in the plan at all, so it cannot be drawn - the defect is removed by
 * construction rather than by moving the cut to wherever the neighbour happens to stop.
 *
 * `text` is the clip's caption text: the same words the film draws for those ayahs, token for token, which
 * is what the approval inheritance compares against the parent.
 */
export function planClipAyahPages(
  ayahs: readonly QuranFilmAyah[],
  spec: VideoClipSpec,
  options: { lineChars: number; linesPerPage: number },
): AyahPagePlan & { text: string } {
  const inClip = ayahs.filter((ayah) => ayah.ayahNumber >= spec.fromAyah && ayah.ayahNumber <= spec.toAyah);
  if (!inClip.length) {
    throw new Error(
      "Clip covers ayahs " + spec.fromAyah + "-" + spec.toAyah + " and the row carries none of them: " +
        "a clip is a window of this film, so its window has to be inside it.",
    );
  }
  const plan = planAyahPages(inClip, options);
  return { ...plan, text: quranFilmAyahTexts(inClip).join(" ") };
}
