import assert from "node:assert/strict";
import { guardVerseReferences, parseVerseReferences } from "../../src/features/social/services/verse-reference-guard";

const names = new Map<string, number>([
  ["الفاتحة", 1],
  ["البقرة", 2],
  ["آل عمران", 3],
  ["الأنفال", 8],
  ["يونس", 10],
  ["الأنبياء", 21],
  ["الصافات", 37],
]);

// The badr list as it actually shipped: three verses the film never contained.
const badrShipped = {
  title: "الغزوات — الحلقة ١: بدر الكبرى (٢هـ)",
  description: [
    "«وَلَقَدْ نَصَرَكُمُ اللَّهُ بِبَدْرٍ» — آل عمران ١٢٣",
    "",
    "الآيات في الحلقة:",
    "الأنفال ٧، الأنفال ٩، الأنفال ١١، الأنفال ١٧، الأنفال ٤١، آل عمران ١٣، آل عمران ١٢٣.",
  ].join("\n"),
};
const badrSource = [
  { surah: 8, from: 7, to: 7 },
  { surah: 8, from: 9, to: 9 },
  { surah: 8, from: 11, to: 11 },
  { surah: 3, from: 123, to: 123 },
];
const badr = guardVerseReferences({ ...badrShipped, sourceVerses: badrSource, surahNames: names, sourceLabel: "the request's verse groups" });
assert.equal(badr.ok, false);
if (!badr.ok) {
  assert.deepEqual(
    badr.missing.map((range) => `${range.surah}:${range.from}`).sort(),
    ["3:13", "8:17", "8:41"],
  );
  // The message must name the offending verses and the source they are missing from.
  assert.match(badr.message, /8:17/);
  assert.match(badr.message, /8:41/);
  assert.match(badr.message, /3:13/);
  assert.match(badr.message, /the request's verse groups/);
  // And it must say the film itself is fine.
  assert.match(badr.message, /correct the description/);
}

// The corrected list passes.
const badrFixed = { ...badrShipped, description: badrShipped.description.replace("الأنفال ١٧، الأنفال ٤١، آل عمران ١٣، ", "") };
assert.deepEqual(guardVerseReferences({ ...badrFixed, sourceVerses: badrSource, surahNames: names }), { ok: true, checked: 4 });

// A source that covers a range satisfies a reference inside it.
const ranged = guardVerseReferences({
  title: "أنبياء الله — الحلقة ١: يونس عليه السلام",
  description: "الآيات في الحلقة:\nالصافات ١٤١-١٤٢، الأنبياء ٨٧-٨٨.",
  sourceVerses: [
    { surah: 37, from: 141, to: 142 },
    { surah: 21, from: 87, to: 88 },
  ],
  surahNames: names,
});
assert.equal(ranged.ok, true);

// A reference wider than the source range is a mismatch, not a pass.
const wider = guardVerseReferences({
  description: "الآيات في الحلقة:\nالصافات ١٤١-١٤٤.",
  sourceVerses: [{ surah: 37, from: 141, to: 142 }],
  surahNames: names,
});
assert.equal(wider.ok, false);

// An unknown source is not a failure: a hand-built film with no recorded verse
// groups must still be publishable.
assert.deepEqual(
  guardVerseReferences({ ...badrShipped, sourceVerses: [], surahNames: names }),
  { ok: true, checked: 7 },
);

// A caption that claims nothing is not checked.
assert.deepEqual(
  guardVerseReferences({ title: "أذكار الصباح", description: "أذكار الصباح والمساء", sourceVerses: badrSource, surahNames: names }),
  { ok: true, checked: 0 },
);

// Parsing: epigraph line, list line and the "surah S:A" form all count.
const parsed = parseVerseReferences(
  {
    title: "آية اليوم — البقرة 2:7 | خَتَمَ ٱللَّهُ",
    description: "«وَإِنَّ يُونُسَ لَمِنَ الْمُرْسَلِينَ» — الصافات ١٣٩\n\nالآيات في الحلقة:\nالأنبياء ٨٧-٨٨، ويونس ٩٨.",
  },
  names,
);
assert.deepEqual(
  parsed.map((range) => `${range.surah}:${range.from}-${range.to}`).sort(),
  ["10:98-98", "21:87-88", "2:7-7", "37:139-139"],
);

console.log("verse-reference-guard: ok");
