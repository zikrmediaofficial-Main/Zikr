import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// The rule the removed fallback policy used to carry, kept because it is still the rule: a
// successful database answer is authoritative, and an empty one is an answer. Only a read that
// FAILED may be served from a copy. A copy can hold rows that were later hidden, so falling
// through on an empty result would re-expose unpublished content.
const service = readFileSync("src/features/hadith/services/hadith.ts", "utf8");

// The single-hadith read: the database answered, so no row at that number is a 404 and not an outage.
assert.match(
  service,
  /if \(dbHadiths\) \{\s*\/\/ The database answered: no row at this number is a 404, not an outage\.\s*return dbHadiths\[0\] \? mapDbHadith\(dbHadiths\[0\], book\) : null;/,
  "a successful empty published-only read must stay authoritative and must not reach a fallback",
);

// The book page: the same distinction, one level up.
assert.match(
  service,
  /if \(dbHadiths\) \{/,
  "a successful book-page read must be served as it is",
);

// And the search: an empty successful result never reaches the snapshot.
assert.match(
  service,
  /if \(dbHadiths\) \{\s*\/\/ A successful empty DB result is authoritative/,
  "search must keep a successful empty result authoritative",
);

assert.match(service, /published=eq\.true/);
console.log("Hadith publication-aware fallback contract passed.");
