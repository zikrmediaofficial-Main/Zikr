export const PUBLIC_CONTENT_THRESHOLDS = {
  /**
   * The floor for an article body, and it is deliberately low.
   *
   * It used to be 1800, and that number was doing two jobs at once: it was a length rule AND the
   * thing that decided whether an English body existed. A real article of 1,425 words was refused
   * by it, and a one-line placeholder of 47 characters passed a separate 400-character check in a
   * script, so the same question had two answers in two places and could disagree with the field
   * in the file as well.
   *
   * Now the floor is only a floor. Whether a body EXISTS is `hasRealEditorialBody`, and that one
   * function answers it everywhere: the page, the index, the sitemap, the catalogue bake and the
   * guard test.
   */
  article: 400,
  story: 900,
  biography: 1200,
  dua: 80,
} as const;

/**
 * What counts as SUBSTANTIAL, which is a different question from whether a body exists.
 *
 * The AdSense readiness guard needs this number: a reviewer landing on a page of 400 characters
 * sees a thin page. Keeping it here, named for what it is, stops the two questions being answered
 * by one constant - which is how `article: 1800` came to be both a length rule and a proxy for
 * "has English".
 */
export const SUBSTANTIAL_ARTICLE_CHARS = 1800;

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
