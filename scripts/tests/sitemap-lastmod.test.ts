/**
 * The sitemap index's lastmod comes from the content, not from the clock.
 *
 * Measured on production 19 December: the index's <lastmod> moved every five seconds and carried no
 * cf-cache-status, so the Worker regenerated it per request. Google reads lastmod as "when this content
 * last changed"; a value that moves on every fetch is either ignored or makes it recrawl every URL on a
 * schedule that means nothing. On a site whose problem is that Google does not fetch, "everything
 * changed five seconds ago" is worse than silence.
 *
 * The rule is asserted on the pure function, so it holds whether or not a built artefact is present:
 * the newest content date, and nothing invented when no entry carries one.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { newestLastModified } from "../../src/lib/seo/sitemap-entries";

const newest = newestLastModified([
  { lastModified: "2026-12-10T00:00:00.000Z" },
  { lastModified: "2026-12-17T20:47:17.824Z" },
  { lastModified: new Date("2026-12-01T00:00:00.000Z") },
  {},
]);
assert.equal(newest, "2026-12-17T20:47:17.824Z", "the newest content date wins, whether it arrives as a string or a Date");

// A row with no date, or a date that does not parse, must not become the answer.
assert.equal(newestLastModified([{}, { lastModified: "not a date" }]), null, "no usable date means no lastmod, rather than one invented");
assert.equal(newestLastModified([]), null, "an empty list has no lastmod");

// Stability is the property that matters: the same input gives the same answer, always.
const once = newestLastModified([{ lastModified: "2026-12-17T20:47:17.824Z" }]);
const again = newestLastModified([{ lastModified: "2026-12-17T20:47:17.824Z" }]);
assert.equal(once, again, "two evaluations of the same content agree");

// And the route must not stamp the clock. This is the defect itself, asserted where it was made.
const route = readFileSync("src/app/(ar)/sitemap-index.xml/route.ts", "utf8");
assert.doesNotMatch(route, /const lastMod = new Date\(\)\.toISOString\(\)/, "the index no longer stamps the clock into lastmod");
assert.match(route, /const entries = await getSitemapEntries\(\)/, "the route reads the six-hour cached sitemap entry set once");
assert.match(route, /getSitemapShardCountForEntryCount\(entries\.length\)/, "the same entry set determines the shard count");
assert.match(route, /getSitemapLastModified\(entries\)/, "the same cached entry set determines lastmod");
assert.doesNotMatch(route, /getSitemapLastModified\(\)/, "the route must not trigger a second uncached sitemap build");
assert.doesNotMatch(route, /getSitemapShardCount\(\)/, "the route must not read the cached entries again just for the count");
assert.match(route, /lastMod \? `<lastmod>/, "and omits the element entirely when there is no honest answer");

console.log("sitemap-lastmod: ok — newest content date, nothing invented, and the clock is gone from the route");
