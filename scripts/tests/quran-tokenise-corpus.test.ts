import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  normalise,
  tokenise,
} from "../../src/features/quran/utils/quran-tokenise.mjs";

// The rule the whole pipeline depends on: the words we count are the words a recitation is
// measured against. Everything below holds quran-tokenise.mjs to that over the whole mushaf.

// Rule: a pause mark is not a word. 2:2 carries two standalone marks and has seven words.
const BAQARAH_2 = "ذَٰلِكَ ٱلْكِتَٰبُ لَا رَيْبَ ۛ فِيهِ ۛ هُدًى لِّلْمُتَّقِينَ";
assert.equal(
  BAQARAH_2.split(/\s+/u).length,
  9,
  "the fixture must still contain its two marks"
);
assert.equal(
  tokenise(BAQARAH_2).length,
  7,
  "pause marks must not count as words"
);

// Rule: the superscript alef is a letter, so the book and the books stay different words. A
// count cannot see this difference, which is why it is asserted on the words themselves.
assert.equal(normalise("ٱلْكِتَٰبُ"), "الكتاب");
assert.equal(normalise("ٱلْكُتُبُ"), "الكتب");
assert.notEqual(normalise("ٱلْكِتَٰبُ"), normalise("ٱلْكُتُبُ"));

// Rule: after alef maqsura no alef is written, so the skeleton ends in a ya and not in an alef.
// It looks wrong for the word on the page and it is right for matching; see the comment in
// quran-tokenise.mjs before changing it.
assert.equal(normalise("مُوسَىٰ"), "موسي");

// Rule: every ayah's word count agrees with the timing data, except two named ayahs where the
// timing data itself splits a muqata'at opening into its letters. Those two are printed on every
// run, so they are read as known rather than discovered as tolerated.
const MUQATAAT_SPLIT_BY_TIMING_DATA: Record<string, string> = {
  "12:1": "الٓر is one word in the text and two in the timing file",
  "15:1": "الٓر is one word in the text and two in the timing file",
};

const reference = JSON.parse(
  readFileSync(
    fileURLToPath(
      new URL("./fixtures/quran-align-husary-word-counts.json", import.meta.url)
    ),
    "utf8"
  )
) as { counts: Record<string, number[]> };

const pagesDir = fileURLToPath(
  new URL("../../public/mushaf/pages/", import.meta.url)
);

let checked = 0;
let agreed = 0;
const disagreements: string[] = [];

for (const file of readdirSync(pagesDir)) {
  if (!file.endsWith(".json")) continue;
  const page = JSON.parse(readFileSync(join(pagesDir, file), "utf8")) as {
    ayahs?: Array<{ s: number; a: number; t: string }>;
  };
  for (const ayah of page.ayahs ?? []) {
    const key = `${ayah.s}:${ayah.a}`;
    const expected = reference.counts[String(ayah.s)]?.[ayah.a - 1];
    assert.equal(
      typeof expected,
      "number",
      `the reference counts have no entry for ${key}`
    );
    checked += 1;
    const counted = tokenise(ayah.t).length;
    if (counted === expected) {
      agreed += 1;
      continue;
    }
    if (key in MUQATAAT_SPLIT_BY_TIMING_DATA) continue;
    disagreements.push(
      `${key} counted ${counted}, timing data says ${expected}`
    );
  }
}

assert.equal(checked, 6236, "every ayah in the mushaf must be checked");
assert.deepEqual(
  disagreements,
  [],
  "the word count must agree with the timing data on every ayah but the named two:\n" +
    disagreements.join("\n")
);

const known = Object.entries(MUQATAAT_SPLIT_BY_TIMING_DATA)
  .map(([ayah, why]) => `${ayah} (${why})`)
  .join(", ");
console.log(
  `quran tokenise: ${checked} ayahs checked, ${agreed} agree with the timing data, ` +
    `${Object.keys(MUQATAAT_SPLIT_BY_TIMING_DATA).length} known exceptions: ${known}`
);
