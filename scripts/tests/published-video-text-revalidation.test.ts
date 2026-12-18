import assert from "node:assert/strict";
import { ADHKAR_EDITORIAL_BRIEFS } from "../../src/features/videos/data/adhkar-editorial-briefs";
import {
  classifyPublishedText,
  summarisePublishedTextReport,
  type PublishedTextVerdict,
} from "../../src/features/videos/services/published-video-text-revalidation";

// The re-validation pass exists because a generation-time check cannot see what was generated
// before it. These assertions pin the classification, not the wording of the summary: a row is
// judged against the source it names, and tashkeel does not make it wrong.

const DHIKR = "لَا إِلَهَ إِلَّا اللَّهُ وَحْدَهُ لَا شَرِيكَ لَهُ، لَهُ الْمُلْكُ وَلَهُ الْحَمْدُ وَهُوَ عَلَى كُلِّ شَيْءٍ قَدِيرٌ";
const source = { id: "curated-adhkar-tawhid-100", text: "", corpus: { category: "morning", includes: "وَحْدَهُ لَا شَرِيكَ لَهُ" } };
const resolve = (id: string) => (id === "curated-adhkar-tawhid-100" ? source : null);
const row = (content: Record<string, unknown>) => ({ id: "row-1", createdAt: "2026-12-14T00:00:00Z", content });

const verdict = (content: Record<string, unknown>): PublishedTextVerdict =>
  classifyPublishedText(row(content), resolve).verdict;

// 1. The dhikr itself, vocalised or not, is right. Both read as matching, because a mark is not a word.
assert.equal(verdict({ curatedSourceId: "curated-adhkar-tawhid-100", textAr: DHIKR }), "matches");
assert.equal(
  verdict({ curatedSourceId: "curated-adhkar-tawhid-100", textAr: "لا إله إلا الله وحده لا شريك له، له الملك وله الحمد وهو على كل شيء قدير" }),
  "diacritics_only",
);

// 2. An editorial brief is the case that reached production 11 times.
assert.equal(
  verdict({ curatedSourceId: "curated-adhkar-tawhid-100", textAr: ADHKAR_EDITORIAL_BRIEFS[0].text }),
  "editorial_brief",
);

// 3. A sentence that wraps the dhikr is not the dhikr, and is reported as its own verdict.
assert.equal(
  verdict({ curatedSourceId: "curated-adhkar-tawhid-100", textAr: "من أذكار التوحيد التي وردت في السنة قول: لا إله إلا الله وحده لا شريك له." }),
  "other_wording",
);

// 4. Empty card text, and a row naming a source that no longer exists, are reported separately.
assert.equal(verdict({ curatedSourceId: "curated-adhkar-tawhid-100", textAr: "" }), "empty");
assert.equal(verdict({ curatedSourceId: "curated-gone", textAr: DHIKR }), "unknown_source");
assert.equal(verdict({ textAr: DHIKR }), "unknown_source");

// 5. The source id is read from either field, because writers have used both.
assert.equal(verdict({ sourceId: "curated-adhkar-tawhid-100", textAr: DHIKR }), "matches");

// 6. The summary reports rather than acts, and it counts what it checked.
const summary = summarisePublishedTextReport({
  checked: 22,
  counts: { matches: 0, diacritics_only: 1, editorial_brief: 11, other_wording: 10, empty: 0, unknown_source: 0 },
  findings: [],
});
assert.match(summary, /checked: 22/);
assert.match(summary, /not matching: 21/);
assert.match(summary, /Report only/);

console.log("published-video-text-revalidation: ok");
