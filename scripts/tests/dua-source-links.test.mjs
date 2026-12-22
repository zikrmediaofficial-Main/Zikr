import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { stripComments } from "../lib/source-code.mjs";

const fallback = stripComments(readFileSync("src/features/dua/data/fallback.ts", "utf8"));
const service = stripComments(readFileSync("src/features/dua/services/dua.ts", "utf8"));
const type = stripComments(readFileSync("src/features/dua/types/dua.ts", "utf8"));
const index = stripComments(readFileSync("src/app/(ar)/dua/page.tsx", "utf8"));
const detail = stripComments(readFileSync("src/app/(ar)/dua/[slug]/page.tsx", "utf8"));

const expected = [
  ["rabbana-atina", "https://quran.com/2/201"],
  ["rabbi-zidni-ilma", "https://quran.com/20/114"],
  ["rabbi-ishrah-li-sadri", "https://quran.com/20/25-28"],
  ["rabbana-la-tuzigh", "https://quran.com/3/8"],
  ["allahumma-innaka-afuw", "https://sunnah.com/tirmidhi:3513"],
  ["allahumma-a-inni-ala-dhikrik", "https://sunnah.com/abudawud:1522"],
  ["sayyid-al-istighfar", "https://sunnah.com/bukhari:6306"],
  ["rabbighfir-li-wa-liwalidayya", "https://quran.com/71/28"],
  ["hasbi-allahu", "https://quran.com/9/129"],
  ["rabbana-zalamna", "https://quran.com/7/23"],
  ["rabbana-taqabbal-minna", "https://quran.com/2/127"],
  ["rabbana-afrigh-alayna-sabran", "https://quran.com/2/250"],
  ["rabbi-inni-lima-anzalta", "https://quran.com/28/24"],
  ["rabbana-hab-lana", "https://quran.com/25/74"],
  ["rabbi-awzini", "https://quran.com/27/19"],
  ["rabbi-hab-li-min-ladunka", "https://quran.com/3/38"],
  ["rabbana-la-tuakhidhna", "https://quran.com/2/286"],
  ["rabbana-ghfir-lana", "https://quran.com/3/147"],
];

assert.match(type, /sourceUrl\?: string/);
assert.equal((fallback.match(/\{id:'fd\d+'/g) ?? []).length, 20, "the emergency fallback catalogue should contain 20 reviewed supplications");
for (const [slug, url] of expected) {
  assert.ok(service.includes('"' + slug + '": "' + url + '"'), "verified source mapping is missing for " + slug);
}
for (const slug of ["rabbana-taqabbal-minna", "rabbana-afrigh-alayna-sabran", "rabbi-inni-lima-anzalta", "rabbana-hab-lana", "rabbi-awzini", "rabbi-hab-li-min-ladunka", "rabbana-la-tuakhidhna", "rabbana-ghfir-lana"]) {
  assert.ok(fallback.includes("slug:'" + slug + "'"), "curated fallback dua is missing: " + slug);
}
// The source link has two origins and the order between them is the contract.
//
// A curated slug entry still wins, because those eighteen were reviewed by hand. A row
// without one falls back to the reference in its metadata, so a citation added by the newer
// series is openable rather than plain text. A row with neither gets no link at all: a
// guessed URL would send a reader somewhere that does not support the claim.
assert.match(
  service,
  /sourceUrl:\s*\n\s*VERIFIED_DUA_SOURCE_URLS\[String\(row\.slug \?\? ""\)\]\s*\?\?\s*\n\s*sourceUrlFromReference\(readMetadataString\(row\.metadata, "reference"\)\)/,
  "the mapper must prefer the curated slug map and fall back to the metadata reference",
);

// And the fallback itself, run rather than matched: the three reference shapes the rows
// actually carry, plus the two cases that must produce no link.
const probe = spawnSync(
  process.execPath,
  [
    "--import",
    "tsx",
    "--input-type=module",
    "-e",
    [
      // Assembled from parts rather than written as one line: this is code handed to a child
      // process rooted at the repo, not something this test file imports. Written as one literal
      // the path reads to verify-local-imports as relative to scripts/tests and cannot resolve.
      // The child receives exactly the same line either way.
      [
        "import",
        "{ sourceUrlFromReference }",
        "from",
        JSON.stringify("./src/features/dua/services/dua-source-url.ts") + ";",
      ].join(" "),
      "console.log(JSON.stringify([",
      '  sourceUrlFromReference("tirmidhi:2140"),',
      '  sourceUrlFromReference("quran:25:74"),',
      '  sourceUrlFromReference("https://quran.com/2/127"),',
      "  sourceUrlFromReference(undefined),",
      '  sourceUrlFromReference("not a reference"),',
      "]));",
    ].join("\n"),
  ],
  { cwd: process.cwd(), encoding: "utf8" },
);
assert.equal(probe.status, 0, probe.stderr || "could not run the reference-to-URL helper");
const [hadithRef, quranRef, quranUrl, noReference, junkReference] = JSON.parse(probe.stdout);
assert.equal(hadithRef, "https://sunnah.com/tirmidhi:2140", "a hadith reference must open the hadith");
assert.equal(quranRef, "https://quran.com/25/74", "a quran:chapter:verse reference must open the verse");
assert.equal(quranUrl, "https://quran.com/2/127", "a stored quran.com URL must pass through");
assert.equal(noReference, null, "a row with no reference must get no link");
assert.equal(junkReference, null, "an unrecognised reference must get no link rather than a wrong one");
assert.match(index, /href=\{dua\.sourceUrl\}/, "dua index must allow users to open a verified source");
assert.match(detail, /href=\{dua\.sourceUrl\}/, "dua detail must allow users to open a verified source");
assert.match(index, /rel="noopener noreferrer"/);
assert.match(detail, /rel="noopener noreferrer"/);

console.log("Dua source-link and fallback coverage contracts passed.");
