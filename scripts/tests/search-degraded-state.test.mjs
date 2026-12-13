import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

/**
 * A search that could not reach the index must not read as "the library has nothing".
 *
 * The route used to answer a failed index with an empty array, which the page rendered with its
 * ordinary empty state: "no results for ...". A reader cannot tell that from a broken index, and
 * the empty array was also what invited the 46 MB corpus fallback. Both are asserted here.
 */

const service = readFileSync("src/features/search/services/search.ts", "utf8");
const page = readFileSync("src/app/(ar)/search/page.tsx", "utf8");
const view = readFileSync("src/features/search/components/search-view.tsx", "utf8");

assert.match(service, /export type SearchOutcome = \{ results: PublicSearchResult\[\]; degraded: boolean \}/);
assert.match(service, /if \(indexed\.state === "failed"\) return \{ results: \[\], degraded: true \}/, "a failed index must be reported as degraded");
assert.match(service, /legacyGlobalSearch/, "an unconfigured deployment must still reach the bundled fallback");
assert.match(page, /degraded=\{degraded\}/, "the page must pass the degraded state to the view");
assert.match(view, /degraded \? copy\.degraded : copy\.noResults/, "the empty state must say which of the two things happened");
for (const locale of ["ar", "en"]) {
  assert.match(view, new RegExp(`${locale}:[\\s\\S]*?degraded:`), `the ${locale} copy must have a degraded message`);
}

console.log("Search degraded state: reachable, passed through, and worded in both locales.");
