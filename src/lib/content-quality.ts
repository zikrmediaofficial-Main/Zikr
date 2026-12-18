export const PUBLIC_CONTENT_THRESHOLDS = {
  /**
   * The floor for an article body: a page shorter than this is a fragment, not an article.
   *
   * It stays at 1800 on purpose. What changed on 2026-12-18 is not the number but who answers the
   * question: `hasRealEditorialBody` derives it from the body (this floor plus a placeholder
   * check) instead of a stored `translation_status` field that could contradict the text beside
   * it. A body of 1,425 words was being refused by the old stored flag while a 52-character
   * placeholder passed a separate 400-character check in a script; both now go through one
   * predicate, and the floor itself is unchanged.
   */
  article: 1800,
  story: 900,
  biography: 1200,
  dua: 80,
} as const;

/**
 * The one-line placeholders that were shipped as `content_en` on 21 files.
 *
 * A placeholder is not a short article: it is a sentence that says the article is not written. It
 * has to be recognised by its text, because it is longer than any floor low enough to admit real
 * short-form writing, and it is the only thing in the corpus that is a promise rather than prose.
 */
const PLACEHOLDER_BODIES = [
  "original arabic editorial article prepared for zikr",
] as const;

/**
 * Does this article body exist?
 *
 * One predicate, used everywhere the question is asked: the article page (does the reader get a
 * body or the notice), the English index (is it listed), the sitemap (is it indexable), the
 * catalogue bake (is it declared pending) and the guard test (does the derivation match the body).
 *
 * A body exists when it is not a known placeholder and it is at least `article` characters of
 * normalised text. Nothing else is consulted, and no stored flag can contradict it.
 */
export function hasRealEditorialBody(value: unknown): boolean {
  const text = normalizedText(value);
  if (text.length < PUBLIC_CONTENT_THRESHOLDS.article) return false;
  const lower = text.toLowerCase();
  return !PLACEHOLDER_BODIES.some((placeholder) => lower.startsWith(placeholder));
}

export function normalizedText(value: unknown): string {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
}

export function hasMinimumEditorialDepth(value: unknown, minimum: number): boolean {
  return normalizedText(value).length >= minimum;
}

export function estimateReadingMinutes(value: unknown, wordsPerMinute = 180): number {
  const words = normalizedText(value).split(" ").filter(Boolean).length;
  return Math.max(1, Math.ceil(words / wordsPerMinute));
}

export function splitEditorialParagraphs(value: unknown): string[] {
  return (typeof value === "string" ? value : "")
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);
}
