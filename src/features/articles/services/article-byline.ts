/**
 * The byline in the language of the page it appears on.
 *
 * Every article we publish is signed with one of four Arabic bylines, and the English tree
 * rendered them as-is: a card with an English title and an Arabic author under it. The byline is
 * ours, not a person's name, so it has an English form; a named author would not be translated.
 *
 * A byline with no entry here falls through unchanged rather than being guessed, and
 * scripts/tests/article-byline.test.ts fails when a content file carries one we have not mapped.
 */
import type { Locale } from "@/lib/i18n";

const EDITORIAL_BYLINES_EN: Record<string, string> = {
  "فريق التحرير في ذِكر": "ZIKR Editorial Team",
  "فريق تحرير ذِكر": "ZIKR Editorial Team",
  "فريق تحرير ZIKR": "ZIKR Editorial Team",
  "ذِكر – هيئة التحرير": "ZIKR Editorial Board",
};

export function articleAuthorFor(author: string | undefined, locale: Locale): string | undefined {
  if (!author) return undefined;
  if (locale !== "en") return author;
  return EDITORIAL_BYLINES_EN[author] ?? author;
}

export const editorialBylinesEn = EDITORIAL_BYLINES_EN;
