/**
 * Article covers.
 *
 * `articles.featured_image_url` is null on every published row and nothing in the publishing
 * flow has ever written it, so every card on the index rendered the same faint placeholder and
 * the library read as unfinished. Rather than leave a blank field that has to be filled by hand
 * for each new article, a cover is derived at render time from assets the project already owns:
 * the eleven clay scene stills in public/article-covers, cropped from public/clay-sets.
 *
 * The rule: a real featured image always wins. This only answers the question "what do we show
 * when there is none", and it answers it the same way every time for the same article.
 */

import { topicsForArticle } from "@/lib/content-topics";

/** Landscape derivatives of the clay sets: 800x450 webp, 21-63 KB each, 436 KB for all eleven. */
export const ARTICLE_COVERS = [
  "set-01", "set-02", "set-03", "set-04", "set-05", "set-06",
  "set-07", "set-08", "set-09", "set-10", "set-11",
] as const;

export type ArticleCoverName = (typeof ARTICLE_COVERS)[number];

/**
 * Which scenes suit which subject. Each list is a family rather than a single image so a topic
 * page does not repeat one picture; the slug decides inside the family.
 */
const COVERS_BY_TOPIC: Record<string, ArticleCoverName[]> = {
  quran: ["set-07", "set-08", "set-04"],
  tafsir: ["set-07", "set-08"],
  hadith: ["set-08", "set-02"],
  seerah: ["set-05", "set-03", "set-10"],
  history: ["set-03", "set-11", "set-10"],
  dua: ["set-01", "set-09", "set-06"],
  adhkar: ["set-01", "set-09"],
  tazkiyah: ["set-06", "set-09", "set-01"],
  family: ["set-02", "set-03"],
  fiqh: ["set-11", "set-02"],
  aqeedah: ["set-07", "set-05"],
  knowledge: ["set-02", "set-08", "set-11"],
  hardship: ["set-06", "set-09"],
  kids: ["set-10", "set-04"],
};

/** Stable per-slug choice: the same article always gets the same cover, on every render. */
function stableIndex(seed: string, length: number): number {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash) % Math.max(1, length);
}

export type ArticleCoverInput = {
  slug: string;
  tags?: string[] | null;
  titleAr?: string | null;
};

/**
 * The cover path for an article with no featured image. Always returns a usable path: a card
 * with no image at all is the outcome this exists to prevent.
 */
export function articleCoverFor(input: ArticleCoverInput): string {
  const topics = topicsForArticle({
    categorySlug: null,
    tags: input.tags ?? [],
    titleAr: input.titleAr ?? "",
  });
  const family = topics.flatMap(topic => COVERS_BY_TOPIC[topic] ?? []);
  const pool: readonly ArticleCoverName[] = family.length > 0 ? family : ARTICLE_COVERS;
  const seed = input.slug || input.titleAr || "zikr";
  return `/article-covers/${pool[stableIndex(seed, pool.length)]}.webp`;
}
