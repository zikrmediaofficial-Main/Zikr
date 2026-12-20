import assert from "node:assert/strict";
import { filmContentHash, filmContentCanonical } from "../../src/features/videos/providers/film-content-hash";
import { videoContentHash } from "../../src/features/videos/providers/content-hash";

const words = "أَعُوذُ بِكَلِمَاتِ اللَّهِ التَّامَّاتِ مِنْ شَرِّ مَا خَلَقَ";

// 1. Two renders of the same film under different automation keys - different templateVersion and
// style - are ONE film hash. That is the duplicate the existing unique index let through.
const renderA = { category: "adhkar", sourceId: "adhkar:evening:9", text: words, format: "vertical", templateVersion: "paper@1", language: "ar", style: "calm" };
const renderB = { ...renderA, templateVersion: "library@1", style: "warm" };
assert.notEqual(videoContentHash(renderA), videoContentHash(renderB), "the old hash separates the two renders - that is the bug");
assert.equal(filmContentHash(renderA), filmContentHash(renderB), "the film hash must not separate two renders of one film");

// 2. Different words are different films.
assert.notEqual(filmContentHash({ ...renderA, text: words + " أيضًا" }), filmContentHash(renderA));
assert.notEqual(filmContentHash({ ...renderA, category: "dua" }), filmContentHash(renderA));

// 3. Whitespace around the words is not a difference; whitespace inside them is.
assert.equal(filmContentHash({ ...renderA, text: `  ${words}  ` }), filmContentHash(renderA));

// 4. A missing format on an old row is not a different film from a new row with no format.
assert.equal(filmContentHash({ category: "adhkar", text: words, format: null }), filmContentHash({ category: "adhkar", text: words }));

// 5. The canonical string is what a SQL backfill must reproduce: fields joined by U+001F, trimmed.
assert.equal(filmContentCanonical(renderA), ["adhkar", "adhkar:evening:9", words, "vertical"].join("\u001f"));

console.log("Film hash passed: two renders of one film collide, different words do not.");
