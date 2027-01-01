/**
 * Caption for a verse video.
 *
 * The owner's report (Telegram 88081601) was that every caption carried the
 * same generic template and a dead link. A caption now says what this verse
 * says: the verse, one short reflection about it, the reference, the
 * recitation and source credit in Arabic, and exactly one link to the
 * canonical host.
 */

import { quranTextCreditAr } from "./quran-text-credit";
import { fitCaptionLines, type CaptionParts } from "./caption-fit";

export const QURAN_CREDIT_TERMS_URL =
  "https://api-docs.quran.foundation/legal/developer-terms/";
export const QURAN_CREDIT_TERMS_CHECKED_AT = "2026-12-13";

/**
 * The credit line, built from the reciter the row was rendered with.
 *
 * The previous constant named مشاري راشد العفاسي on every Quran video regardless of which of the
 * ten reciters the render used. That is a false attribution rather than a missing credit, and a
 * viewer cannot detect it. When the row carries no reciter the line names no one: a caption with
 * no name is a missing credit, which the publish guard reports, while a caption with the wrong
 * name is worse than either.
 *
 * Quran Foundation asks for both credits wherever their content plays: the reciter alone is half
 * the obligation, and "quran.com" is the product name rather than the party the terms name.
 *
 * The wording is not invented. This exact string is already live in the descriptions of eighteen
 * published videos (measured 2026-12-13 01:59 EET from the public pages), so there is one credit
 * shape in the world to check rather than two.
 *
 * One word changed on 2026-12-18: it used to open «النص والتلاوة:» - text and recitation - which
 * claimed the TEXT for Quran Foundation. The text we render is Tanzil's, under CC BY 3.0, so the
 * line now credits the recitation only and the text credit is a line of its own below it. A credit
 * that names the wrong party is the defect this module exists to prevent, and it was naming one.
 */
export function verseCaptionCredit(reciterNameAr?: string | null): string {
  const name = (reciterNameAr ?? "").replace(/\s+/gu, " ").trim();
  const recitation = name
    ? `التلاوة: Quran data provided by Quran Foundation (quran.com). القارئ: ${name}`
    : "التلاوة: Quran data provided by Quran Foundation (quran.com).";
  return [recitation, quranTextCreditAr()].join("\n");
}
export const VERSE_CAPTION_TAGS = "#القرآن_الكريم #تدبر";

export type VerseCaptionInput = {
  verseText: string;
  reflection?: string | null;
  /** The clip's own title, when the row has one: the owner asked for it in the caption on 20 December. */
  title?: string | null;
  /** The install line. The channel's own constant, so the caption and the film say the same thing. */
  appDownloadLine?: string | null;
  /**
   * The licence line, when the film's audio has one we can actually name.
   *
   * Absent means the caption says nothing about a licence rather than naming a source we cannot support:
   * the owner's instruction, and the state the Quran audio is in until its provenance is recorded.
   */
  licenceLine?: string | null;
  surahName: string;
  ayahNumber: string;
  publicPath: string;
  canonicalOrigin: string;
  tags?: string;
  /** The reciter the video was rendered with, in Arabic, when the row knows it. */
  reciterNameAr?: string | null;
};

function clean(value: string | null | undefined): string {
  return (value ?? "").replace(/\s+/gu, " ").trim();
}

type VerseCaptionLines = {
  lines: string[];
  /** Lines the caption always carries, whatever the cap: the title, the links and the licence. */
  required: string[];
};

function verseCaptionLines(input: VerseCaptionInput): VerseCaptionLines {
  const origin = input.canonicalOrigin.trim().replace(/\/+$/u, "");
  if (!/^https?:\/\/[^\s/]+$/u.test(origin)) {
    throw new Error("A bare https origin is required to build a verse caption.");
  }
  const verseText = clean(input.verseText);
  const surahName = clean(input.surahName);
  const ayahNumber = clean(input.ayahNumber);
  if (!verseText || !surahName || !ayahNumber) {
    throw new Error("A verse caption needs the verse text, the surah and the ayah number.");
  }
  const publicPath = input.publicPath.startsWith("/") ? input.publicPath : "/" + input.publicPath;
  const licence = clean(input.licenceLine);
  const link = origin + publicPath;
  const title = clean(input.title);
  const appLine = clean(input.appDownloadLine);
  const lines = [
    title,
    verseText,
    clean(input.reflection),
    "سورة " + surahName + " — الآية " + ayahNumber,
    licence,
    clean(input.tags ?? VERSE_CAPTION_TAGS),
    link,
    appLine,
  ].filter((line) => line.length > 0);
  // What the owner named on 20 December is required, not optional: the clip's title, the site link, the
  // install link and the licence. The cap governs what else fits; it cannot drop these.
  const required = [title, link, appLine, licence].filter((line) => line.length > 0);
  return { lines, required };
}

/** The full text, unchanged: what the description field carries. */
export function buildVerseCaption(input: VerseCaptionInput): string {
  const { lines } = verseCaptionLines(input);
  return lines.join("\n\n").replace(/\n{3,}/gu, "\n\n").trim();
}

/**
 * The caption and the description together, for a caption that is capped.
 *
 * The caption takes whole lines until the next one would cross the cap; every line is in the
 * description. Nothing is cut, so nothing ends mid-sentence.
 */
export function buildVerseCaptionParts(input: VerseCaptionInput): CaptionParts {
  const { lines, required } = verseCaptionLines(input);
  return fitCaptionLines(lines, { required });
}

/**
 * Splits a queued verse title ("آية اليوم — البقرة 2:5 | <verse text>") into the
 * parts the caption needs. Returns null when the title does not carry them, so
 * a caller never guesses a verse.
 */
export function parseVerseTitle(title: string): { surahName: string; ayahNumber: string; verseText: string } | null {
  const [head, ...rest] = title.split("|");
  const verseText = rest.join("|").trim();
  const match = head.match(/([^—–]+?)\s+(\d+)\s*:\s*(\d+)\s*$/u);
  if (!match || !verseText) return null;
  const surahName = match[1].trim();
  if (!surahName) return null;
  return { surahName, ayahNumber: match[3], verseText };
}
