import assert from "node:assert/strict";
import {
  CURATED_VIDEO_SOURCES,
  resolveAdhkarEntry,
  resolveCuratedVideoSource,
} from "../../src/features/videos/data/curated-content";
import { ADHKAR_EDITORIAL_BRIEFS } from "../../src/features/videos/data/adhkar-editorial-briefs";
import {
  comparableSourceText,
  narrationMatchesSourceText,
  resolveComparableSourceText,
} from "../../src/features/videos/services/video-source-text-gate";

// The render gate rejected correct work for a day because it compared the narration against a
// curated entry's `text` field, which the adhkar corpus conversion left empty. These assertions are
// the ones that would have caught it: an entry whose text is empty but whose corpus resolves to a
// known dhikr must compare against that dhikr, and tashkeel must not decide the comparison.

const TAWHID = "curated-adhkar-tawhid-100";
const DHIKR = "لَا إِلَهَ إِلَّا اللَّهُ وَحْدَهُ لَا شَرِيكَ لَهُ، لَهُ الْمُلْكُ وَلَهُ الْحَمْدُ وَهُوَ عَلَى كُلِّ شَيْءٍ قَدِيرٌ";
const UNVOCALISED = "لا إله إلا الله وحده لا شريك له، له الملك وله الحمد وهو على كل شيء قدير";

// 0. The defect in the data, asserted so it cannot silently come back: the curated entry carries no
//    text of its own, and only the corpus resolver produces the dhikr.
const raw = resolveCuratedVideoSource(TAWHID);
assert.ok(raw, "the curated tawhid entry must exist");
assert.equal(raw.text, "", "the curated entry's own text is empty: it points at the corpus");
const resolved = resolveAdhkarEntry(raw) as { text?: string };
assert.ok((resolved.text ?? "").length > 0, "the corpus resolves the dhikr text");

// 1. The comparison target is the corpus text, not the empty pointer.
assert.equal(comparableSourceText(resolveComparableSourceText(raw)), comparableSourceText(String(resolved.text)));

// 2. A narration that matches the corpus passes, vocalised or not. Tashkeel is optional.
assert.equal(narrationMatchesSourceText(DHIKR, resolveComparableSourceText(raw)), true);
assert.equal(narrationMatchesSourceText(UNVOCALISED, resolveComparableSourceText(raw)), true);

// 3. Different words still fail. The gate is about wording, not spelling style.
assert.equal(narrationMatchesSourceText("لا إله إلا الله وحده", resolveComparableSourceText(raw)), false);
assert.equal(narrationMatchesSourceText("", resolveComparableSourceText(raw)), false);

// 4. An editorial brief fails. That is the case the published videos got wrong, so the gate must
//    keep refusing it after being made tolerant of marks.
for (const brief of ADHKAR_EDITORIAL_BRIEFS) {
  assert.equal(
    narrationMatchesSourceText(brief.text, resolveComparableSourceText(raw)),
    false,
    `an editorial brief must not pass as the dhikr: ${brief.id}`,
  );
}

// 5. A source with its own text (no corpus pointer) is compared as before, so nothing else changes.
const plain = CURATED_VIDEO_SOURCES.find((entry) => !("corpus" in entry) && entry.text.length > 0 && entry.category === "adhkar");
if (plain) {
  assert.equal(comparableSourceText(resolveComparableSourceText(plain)), comparableSourceText(plain.text));
  assert.equal(narrationMatchesSourceText(plain.text, resolveComparableSourceText(plain)), true);
}

console.log("video-source-text-gate: ok");
