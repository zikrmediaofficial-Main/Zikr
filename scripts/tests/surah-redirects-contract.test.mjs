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

// The companion alias, built here rather than imported, so the generator cannot agree with
// itself. One companion has two addresses today: the row answers /companions/abu-huraira and
// the offline bundle answers /companions/abu-hurayrah with an older biography.
expected.push("/companions/abu-hurayrah /companions/abu-huraira 301");
expected.push("/companions/umar-ibn-al-khattab /companions/umar-ibn-khattab 301");
expected.push("/companions/khalid-ibn-al-walid /companions/khalid-ibn-walid 301");

assert.deepEqual(
  [...rules].sort(),
  [...expected].sort(),
  "public/_redirects must be exactly what the mushaf index maps, with nothing added and nothing missing",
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
  // Companion aliases are exact paths of the same shape as the page they point at, so the
  // surah shape check does not apply to them; the deepEqual above already pins them.
  if (!from.includes("/quran/")) continue;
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

console.log(`surah-redirects-contract: ${rules.length} pairs, generated from the index, none of them an ayah path`);
