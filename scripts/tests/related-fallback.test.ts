import assert from "node:assert/strict";
import {
  fallbackArticleScore,
  rankFallbackArticles,
  type FallbackArticleCandidate,
  type FallbackArticleSeed,
} from "../../src/features/relations/services/related-fallback-rank";

const seed: FallbackArticleSeed = {
  slug: "seed-article",
  tags: ["التوبة", "القلب"],
  categoryId: "cat-tazkiyah",
  topics: ["tazkiyah"],
};

function candidate(overrides: Partial<FallbackArticleCandidate> & { slug: string }): FallbackArticleCandidate {
  return {
    titleAr: "مقال بلا عنوان",
    titleEn: "",
    tags: [],
    categoryId: null,
    ...overrides,
  };
}

// A shared tag is a measured relation, and it scores.
const sharedTag = candidate({ slug: "shared-tag", tags: ["التوبة"], categoryId: "cat-other" });
assert.ok((fallbackArticleScore(seed, sharedTag) ?? 0) > 0, "a shared tag must qualify");

// A shared topic, from the title alone, also qualifies: the relation is still measured.
// "الصبر" is a tazkiyah keyword, so a piece on patience genuinely shares the seed's subject.
const sameTopic = candidate({ slug: "same-topic", titleAr: "الصبر عند الشدة", categoryId: "cat-other" });
assert.ok((fallbackArticleScore(seed, sameTopic) ?? 0) > 0, "a shared topic must qualify");

// A title whose only topic is one the seed does not carry does not qualify.
const otherTopic = candidate({ slug: "other-topic", titleAr: "مخارج الحروف وصفاتها", categoryId: "cat-other" });
assert.equal(fallbackArticleScore(seed, otherTopic), null, "a topic the seed does not carry must not qualify");

// The case this guard exists for: nothing shared but the category. Same shelf is not a
// relation, and the block must stay empty rather than report one.
const categoryOnly = candidate({ slug: "category-only", titleAr: "إدارة الوقت", categoryId: "cat-tazkiyah" });
assert.equal(fallbackArticleScore(seed, categoryOnly), null, "a shared category alone must not qualify");

// Nothing shared at all, including a different category.
const unrelated = candidate({ slug: "unrelated", titleAr: "أحكام الزكاة", categoryId: "cat-fiqh" });
assert.equal(fallbackArticleScore(seed, unrelated), null, "an unrelated article must not qualify");

// The seed never recommends itself.
assert.equal(fallbackArticleScore(seed, candidate({ slug: "seed-article", tags: ["التوبة"] })), null);

// Ranking: strongest first, and a block made only of same-shelf neighbours is empty.
const ranked = rankFallbackArticles(seed, [categoryOnly, sharedTag, sameTopic, unrelated], 6);
assert.deepEqual(
  ranked.map((item) => item.slug),
  ["shared-tag", "same-topic"],
  "only measured matches are ranked, strongest first",
);
assert.deepEqual(
  rankFallbackArticles(seed, [categoryOnly, unrelated], 6),
  [],
  "an article with nothing genuinely related gets nothing rather than the nearest row",
);

// Ties break by slug so the block does not reshuffle between builds.
const tieA = candidate({ slug: "aaa", tags: ["التوبة"] });
const tieB = candidate({ slug: "bbb", tags: ["التوبة"] });
assert.deepEqual(
  rankFallbackArticles(seed, [tieB, tieA], 6).map((item) => item.slug),
  ["aaa", "bbb"],
  "equal scores must be ordered by slug",
);

// The limit is respected and clamped.
const many = Array.from({ length: 20 }, (_, index) => candidate({ slug: `tag-${index}`, tags: ["التوبة"] }));
assert.equal(rankFallbackArticles(seed, many, 4).length, 4);
assert.ok(rankFallbackArticles(seed, many, 99).length <= 12);

console.log("related fallback: measured matches only, empty when nothing relates");
