// Every /quran/{surah} link lands on the Mushaf page that opens that surah. The Worker used to
// emit that redirect, one billed invocation per request, 13,430 a day. The asset layer answers
// it from public/_redirects for nothing, measured on 2026-12-12: 100 requests to a page route
// moved the Worker invocation counter by 101, 100 requests to a path this file answers moved it
// by 0.
//
// The file is generated from the mushaf index, because 114 hand-typed pairs is 114 chances at
// sending a reader to the wrong page. This test is the drift guard: it rebuilds the mapping
// from the bundle independently of the generator and compares.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const { index } = JSON.parse(readFileSync("content/mushaf/bundle.json", "utf8"));
const file = readFileSync("public/_redirects", "utf8");
const rules = file
  .split("\n")
  .map((line) => line.trim())
  .filter((line) => line && !line.startsWith("#"));

assert.equal(index.surahs.length, 114, "the mushaf index carries 114 surahs");

// Built here from the bundle, not by calling the generator, so a generator bug cannot agree
// with itself.
const expected = [];
for (const surah of index.surahs) {
  for (const prefix of ["", "/en"]) {
    expected.push(`${prefix}/quran/${surah.id} ${prefix}/mushaf/${surah.page} 307`);
    expected.push(`${prefix}/quran/${surah.slug} ${prefix}/mushaf/${surah.page} 307`);
  }
}

// The paths that moved and have nothing to render. Declared here as well, independently of the
// generator, for the same reason the surah mapping is rebuilt rather than called: a generator
// bug cannot agree with itself. Each one is a route that was a page, was prerendered, and
// therefore answered 200 with an error document instead of a redirect - measured on production
// 19 December 2026. A redirect at the edge cannot become a 200 because no page renders.
const ALIASES = [
  "/youtube /videos 307",
  "/en/youtube /en/videos 307",
  "/duas /dua 307",
  "/en/duas /en/dua 307",
];

assert.deepEqual(
  [...rules].sort(),
  [...expected, ...ALIASES].sort(),
  "public/_redirects must be exactly what the mushaf index maps plus the declared aliases, with nothing added and nothing missing",
);

// The probe did its job on 2026-12-12 and does not belong in production.
assert.ok(
  !rules.some((rule) => rule.includes("__redirect-probe")),
  "the redirect probe is not a production path and must not be shipped",
);

// /quran/{surah}/{ayah} is a real page in both trees. A rule with a splat or a placeholder
// would swallow it, and the reader would lose the verse they asked for.
for (const rule of rules) {
  const [from] = rule.split(" ");
  assert.ok(!from.includes("*"), `no rule may carry a splat: ${rule}`);
  assert.ok(!from.includes(":"), `no rule may carry a placeholder: ${rule}`);
  // An alias is an exact path with nothing under it: /youtube, not /youtube/*. A splat here
  // would swallow a future real page, which is the same hazard as the ayah path below.
  if (ALIASES.some((alias) => alias.split(" ")[0] === from)) {
    assert.ok(!from.endsWith("/"), `an alias rule is a bare path, not a prefix: ${rule}`);
    continue;
  }
  const segments = from.split("/").filter(Boolean);
  const shape = segments[0] === "en" ? ["en", "quran", "surah"] : ["quran", "surah"];
  assert.equal(
    segments.length,
    shape.length,
    `a surah rule is exactly /quran/<surah> or /en/quran/<surah>: ${rule}`,
  );
}

// A reader who asks for a verse must not be sent to the top of the page.
assert.ok(
  !rules.some((rule) => /^\/quran\/\d+\/\d+ /.test(rule) || /^\/en\/quran\/\d+\/\d+ /.test(rule)),
  "no rule may claim an ayah path",
);

console.log(
  `surah-redirects-contract: ${rules.length} pairs (${expected.length} from the index, ${ALIASES.length} aliases), none of them an ayah path`,
);
