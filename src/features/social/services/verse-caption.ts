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
  /** Lines that are never caption material: the credits and the canonical link. */
  descriptionOnly: string[];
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
  const credit = verseCaptionCredit(input.reciterNameAr);
  const link = origin + publicPath;
  const lines = [
    verseText,
    clean(input.reflection),
    "سورة " + surahName + " — الآية " + ayahNumber,
    credit,
    clean(input.tags ?? VERSE_CAPTION_TAGS),
    link,
  ].filter((line) => line.length > 0);
  // The credit and the link are description-only by rule, not by length: a caption that keeps a
  // credit only when it happens to fit is a caption the licence cannot rely on.
  const descriptionOnly = [credit, link].filter((line) => line.length > 0);
  return { lines, descriptionOnly };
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
  const { lines, descriptionOnly } = verseCaptionLines(input);
  return fitCaptionLines(lines, { descriptionOnly });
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
