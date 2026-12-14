import assert from "node:assert/strict";
import { articleCoverFor, ARTICLE_COVERS } from "../../src/features/articles/services/article-cover";

const seerahFamily = ["set-05", "set-03", "set-10"];

// Every article gets a real cover: the index rendered a grey placeholder on all 175 published
// cards because no row has a stored featured image and the fallback was a faint icon.
const plain = articleCoverFor({ slug: "zikr-auto-abc", tags: [], titleAr: "عنوان عام" });
assert.match(plain, /^\/article-covers\/set-\d{2}\.webp$/, "a derived cover must always be a real asset path");

// Stable across renders: the same article must not change picture between page loads.
assert.equal(
  articleCoverFor({ slug: "zikr-auto-abc", tags: ["إيمان"], titleAr: "عنوان" }),
  articleCoverFor({ slug: "zikr-auto-abc", tags: ["إيمان"], titleAr: "عنوان" }),
  "the cover must be deterministic for a given article",
);

// Topic affinity: a seerah article draws from the seerah family, not from the whole set.
const seerah = articleCoverFor({ slug: "seerah-x", tags: ["سيرة"], titleAr: "السيرة النبوية كمنهج" });
assert.ok(
  seerahFamily.some(name => seerah.endsWith(`/${name}.webp`)),
  `a seerah article must use a seerah scene, got ${seerah}`,
);

// Variety inside a family: two seerah articles do not have to share one picture.
const variants = new Set(["a", "b", "c", "d", "e", "f"].map(suffix => articleCoverFor({ slug: `seerah-${suffix}`, tags: ["سيرة"], titleAr: "السيرة" })));
assert.ok(variants.size > 1, "a topic family must not collapse to a single image");

// The whole set stays in use, and no path points outside it.
for (const name of ARTICLE_COVERS) {
  assert.match(articleCoverFor({ slug: `slug-${name}`, tags: [], titleAr: "" }), /^\/article-covers\/set-\d{2}\.webp$/);
}

// Missing data still produces a cover rather than an empty card.
assert.match(articleCoverFor({ slug: "", tags: null, titleAr: null }), /^\/article-covers\//, "empty input must still yield a cover");

console.log("article cover contract passed.");
