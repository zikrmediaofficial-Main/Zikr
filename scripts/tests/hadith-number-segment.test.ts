import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { HADITH_NUMBER_SEGMENT, hadithNumberSegment } from "../../src/lib/hadith-number";
import { stripComments } from "../lib/source-code.mjs";

// The route parsed the hadith segment as a positive integer, and 6,108 of the 7,235 numbers the 22
// December re-key produces carry a letter. So 84% of the collection would have had no canonical URL,
// and an old copied link either 400'd or landed on a different hadith - a wrong citation on screen,
// which is the one mistake a re-render cannot fix.
//
// These are the segment rules, and they are the same rules the page uses: one function, so the route
// and the service cannot disagree about what a number looks like.

// What sunnah's numbering actually contains.
for (const good of ["2244", "969b", "2243d", "3033b", "1", "9999z"]) {
  assert.equal(hadithNumberSegment(good), good, `${good} is a hadith number`);
}

// Case and whitespace are normalized, because a copied link can carry either.
assert.equal(hadithNumberSegment(" 2244B "), "2244b");
assert.equal(hadithNumberSegment("969B"), "969b");

// `2244x` is a well-SHAPED number that no row carries, and that is the acceptance case: it parses,
// the query finds nothing, and the page answers not-found. The shape rule is not a whitelist of the
// letters sunnah uses - a whitelist would 400 the first new variant letter instead of 404ing it.
assert.equal(hadithNumberSegment("2244x"), "2244x");

// Not a number at all: not-found before any query, and never a 400.
for (const bad of ["abc", "", "   ", "22445", "-1", "1.5", "٢٢٤٤", "2244b1", "2244 x", null, undefined, 2244]) {
  assert.equal(hadithNumberSegment(bad as unknown), null, `refused: ${String(bad)}`);
}

// Zero is not a hadith. It is a number, so it passes the shape and the query simply finds nothing -
// but the route must not turn it into a positive integer the way the old parse did.
assert.equal(hadithNumberSegment("0"), "0");

assert.equal(HADITH_NUMBER_SEGMENT.source, "^[0-9]{1,4}[a-z]?$");

// The route must not parse the segment as a number again, in either place it reads it.
const page = stripComments(readFileSync("src/app/(ar)/hadith/[book]/[id]/page.tsx", "utf8"));
assert.doesNotMatch(page, /parsePositiveIntegerRouteSegment/, "the hadith route must not parse its segment as an integer");
assert.equal(
  (page.match(/hadithNumberSegment\(/g) ?? []).length,
  2,
  "both the metadata and the page body must use the segment rule",
);

// The service must take the text through to the query rather than the parsed integer.
const service = stripComments(readFileSync("src/features/hadith/services/hadith.ts", "utf8"));
assert.match(service, /number: string \| number/, "getHadithByNumber must accept a lettered number");
assert.match(service, /hadith_number=eq\.\$\{encodeURIComponent\(raw\)\}/, "the query must compare the text value");
assert.match(service, /export \{ HADITH_NUMBER_SEGMENT, hadithNumberSegment \} from "@\/lib\/hadith-number"/, "the service re-exports the one rule, so it cannot drift from the route");
assert.doesNotMatch(service, /hadith_number=eq\.\$\{number\}/, "and never the raw integer");

console.log("hadith route: the number is text, and a segment that is not one is not-found");
