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
 * Where a body came from, which decides whether it has to clear the length floor.
 *
 * `committed` is a body that lives in this repository: a person wrote it, a review read it, and a
 * merge put it on main. That is an approval, and a stronger one than a stored status column,
 * because it is the thing a reviewer actually put their name on. A committed body is therefore
 * publishable without the floor - but it still has to be a body, so an empty one and a known
 * placeholder are still refused. "Approved by construction" must not decay into "always served".
 *
 * `row` is a body that arrived at runtime, from the database or from a generated catalogue.
 * Nobody approved that one, so the floor is what stands in for a reviewer, exactly as before.
 */
export type EditorialBodyOrigin = "committed" | "row";

/**
 * Is this article body publishable, given where it came from?
 *
 * One predicate, used everywhere the question is asked: the article page (does the reader get a
 * body or the notice), the article service (does the slug resolve at all), the English index, the
 * sitemap, the catalogue bake and the guard test. A second opinion on the same question is how
 * this project has lost days, so there is one function and it takes the origin as an argument
 * rather than each caller re-deciding what counts.
 */
export function isPublishableEditorialBody(
  value: unknown,
  origin: EditorialBodyOrigin = "row",
): boolean {
  const text = normalizedText(value);
  // Refused whatever the origin: a page with no body is not an article, and a placeholder is a
  // promise rather than prose.
  if (!text) return false;
  const lower = text.toLowerCase();
  if (PLACEHOLDER_BODIES.some((placeholder) => lower.startsWith(placeholder))) return false;
  if (origin === "committed") return true;
  return text.length >= PUBLIC_CONTENT_THRESHOLDS.article;
}

/**
 * Does this article body exist, for a body nobody has approved?
 *
 * Kept as the name every existing caller already asks: the floor plus the placeholder refusal,
 * which is the rule for database rows. A body that came from a committed file asks
 * `isPublishableEditorialBody(body, "committed")` instead.
 */
export function hasRealEditorialBody(value: unknown): boolean {
  return isPublishableEditorialBody(value, "row");
}

/**
 * Generated site articles are created in Arabic first and translated by the bounded English sync.
 * Their publisher must wait until all three English fields exist and the body clears the same
 * publication-quality floor used by the article routes. Other article origins keep their existing
 * publication policy.
 */
export function hasPublishableAutomatedArticleTranslation(input: {
  automation: unknown;
  title_en: unknown;
  summary_en: unknown;
  content_en: unknown;
}): boolean {
  if (input.automation !== "written-content-v2") return true;
  return Boolean(
    normalizedText(input.title_en) &&
    normalizedText(input.summary_en) &&
    hasRealEditorialBody(input.content_en),
  );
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
