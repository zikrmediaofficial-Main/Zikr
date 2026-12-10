/**
 * Caption for a verse video.
 *
 * The owner's report (Telegram 88081601) was that every caption carried the
 * same generic template and a dead link. A caption now says what this verse
 * says: the verse, one short reflection about it, the reference, the
 * recitation and source credit in Arabic, and exactly one link to the
 * canonical host.
 */

export const VERSE_CAPTION_CREDIT = "تلاوة: مشاري راشد العفاسي · النص من quran.com";
export const VERSE_CAPTION_TAGS = "#القرآن_الكريم #تدبر";

export type VerseCaptionInput = {
  verseText: string;
  reflection?: string | null;
  surahName: string;
  ayahNumber: string;
  publicPath: string;
  canonicalOrigin: string;
  tags?: string;
};

function clean(value: string | null | undefined): string {
  return (value ?? "").replace(/\s+/gu, " ").trim();
}

export function buildVerseCaption(input: VerseCaptionInput): string {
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
  const lines = [
    verseText,
    clean(input.reflection),
    "سورة " + surahName + " — الآية " + ayahNumber,
    VERSE_CAPTION_CREDIT,
    clean(input.tags ?? VERSE_CAPTION_TAGS),
    origin + publicPath,
  ].filter((line) => line.length > 0);
  return lines.join("\n\n").replace(/\n{3,}/gu, "\n\n").trim();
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
