/**
 * Choosing related articles when the relation table has nothing to say.
 *
 * `content_relations` is rebuilt in batches and only records pairs that share a topic, so a
 * published article that matches nothing has no edge at all and its related block renders
 * empty. This is the second chance, and it is deliberately strict.
 *
 * An article is eligible only when it shares a tag or a topic with the seed. A shared
 * category alone is not enough: the largest shelf holds sixty-five articles, so category
 * alone would make every article "related" to every other one, and a block that reports a
 * relation nobody measured is worse than an empty block. When nothing qualifies, this
 * returns nothing and the page stays empty, which is the honest answer.
 */
import { topicsForArticle } from "@/lib/content-topics";

export type FallbackArticleSeed = {
  slug: string;
  tags: string[];
  categoryId: string | null;
  /** Topic slugs the seed already matches; computed by the caller with topicsForArticle. */
  topics: string[];
};

export type FallbackArticleCandidate = {
  slug: string;
  titleAr: string;
  titleEn: string;
  tags: string[];
  categoryId: string | null;
};

const TAG_WEIGHT = 3;
const TOPIC_WEIGHT = 2;
const SAME_CATEGORY_WEIGHT = 1;

function normalize(values: readonly string[]): Set<string> {
  return new Set(values.map((value) => value.trim().toLowerCase()).filter(Boolean));
}

/**
 * How strongly a candidate relates to the seed, or null when it does not relate at all.
 *
 * Null is the important half: it is what keeps an unrelated article out of the block rather
 * than letting it in as the nearest row in the table.
 */
export function fallbackArticleScore(
  seed: FallbackArticleSeed,
  candidate: FallbackArticleCandidate,
): number | null {
  if (!candidate.slug || candidate.slug === seed.slug) return null;
  if (!candidate.titleAr.trim()) return null;

  const seedTags = normalize(seed.tags);
  const candidateTags = normalize(candidate.tags);
  let sharedTags = 0;
  for (const tag of candidateTags) {
    if (seedTags.has(tag)) sharedTags += 1;
  }

  const seedTopics = new Set(seed.topics);
  const candidateTopics = topicsForArticle({
    tags: candidate.tags,
    titleAr: candidate.titleAr,
  });
  let sharedTopics = 0;
  for (const topic of candidateTopics) {
    if (seedTopics.has(topic)) sharedTopics += 1;
  }

  if (sharedTags === 0 && sharedTopics === 0) return null;

  const sameCategory =
    seed.categoryId && candidate.categoryId === seed.categoryId ? 1 : 0;

  return (
    sharedTags * TAG_WEIGHT + sharedTopics * TOPIC_WEIGHT + sameCategory * SAME_CATEGORY_WEIGHT
  );
}

/** Ranked candidates, strongest first, ties broken by slug so the block is stable. */
export function rankFallbackArticles(
  seed: FallbackArticleSeed,
  candidates: readonly FallbackArticleCandidate[],
  limit = 6,
): FallbackArticleCandidate[] {
  const safeLimit = Math.max(1, Math.min(12, Math.trunc(limit)));
  const scored: Array<{ candidate: FallbackArticleCandidate; score: number }> = [];
  const seen = new Set<string>();

  for (const candidate of candidates) {
    if (seen.has(candidate.slug)) continue;
    const score = fallbackArticleScore(seed, candidate);
    if (score === null) continue;
    seen.add(candidate.slug);
    scored.push({ candidate, score });
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.candidate.slug.localeCompare(b.candidate.slug);
  });

  return scored.slice(0, safeLimit).map((entry) => entry.candidate);
}
