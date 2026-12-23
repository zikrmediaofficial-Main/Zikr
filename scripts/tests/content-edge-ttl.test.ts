import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// The edge caches a content page on its own clock and never reads content_cache_version. That
// makes this number a trade, and the trade is written down here rather than left to drift:
//
//   - Normally the edge must re-read quickly, because a publish otherwise stays invisible for hours
//     after the Worker has retired its own copy. Two minutes was the answer from 20 December.
//   - From 21 December until 6 January the Supabase organisation is over its free-plan quota and its
//     APIs answer 402 to every request. Every edge revalidation is an origin render, and every
//     origin render that reads the database is refused. The long TTL is up to 180x fewer origin
//     renders, and a deploy still reaches readers immediately because deploy-cloudflare bumps
//     content_cache_version after every deploy.
//
// So the assertion pins the long TTL for the restriction and pins it back afterwards, and the date
// in it is the point: this is the one place that says when the long value stops being correct.
const config = readFileSync(new URL("../../next.config.ts", import.meta.url), "utf8");

// Both languages get the rule. A content route listed only in its Arabic form is a page the edge
// never stores, and on 2026-12-21 that was /en/library/<slug> answering private, no-store while
// /library/<slug> answered public, s-maxage=21600. The rule is generated from CONTENT_ROUTES, so
// the assertion is that the generator covers both prefixes rather than that a literal path exists.
assert.match(
  config,
  /\.\.\.CONTENT_ROUTES\.flatMap\(\(route\) => \[route, `\/en\$\{route\}`\]\)/,
  "the content-route header rule must cover the English counterpart of every route, not only the Arabic one",
);
const match = config.match(/value: 'public, s-maxage=(\d+), max-age=(\d+), stale-while-revalidate=(\d+)'/);
assert.ok(match, "the content-route cache header must exist");
const [, sMaxAge, maxAge, swr] = match.map(Number);

const RESTRICTION_ENDS = Date.parse("2027-01-06T00:00:00Z");
const inRestriction = Date.now() < RESTRICTION_ENDS;

if (inRestriction) {
  // 21 December to 6 January: hold the edge, spend fewer origin renders.
  assert.equal(sMaxAge, 21600, `during the Supabase restriction the edge must hold for six hours, got ${sMaxAge}`);
  assert.ok(swr >= 3600, `and stale-while-revalidate must be long too, got ${swr}`);
} else {
  // After the restriction: a publish has to appear within minutes.
  assert.ok(sMaxAge <= 300, `edge s-maxage must stay at or under five minutes, got ${sMaxAge}`);
  assert.ok(swr <= 300, `stale-while-revalidate must not outlive a publish by more than five minutes, got ${swr}`);
}
assert.ok(maxAge <= 120, `browser max-age must stay short, got ${maxAge}`);

console.log(`Content edge TTL passed: s-maxage=${sMaxAge}s, max-age=${maxAge}s, swr=${swr}s (${inRestriction ? "restriction window" : "normal"}).`);
