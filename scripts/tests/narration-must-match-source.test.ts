/**
 * The narration must be the content, not a note about it.
 *
 * On 2026-12-18 a prophet-story film published with our own production brief read aloud. Eleven rows
 * across the adhkar and story pools were seeded the same way, and the description was clean in each case,
 * so nothing downstream of the narration could have caught it.
 *
 * The rule is positive: the text has to overlap the source the row names. A blocklist of brief-like
 * phrases would have been defeated by the next phrasing; an overlap requirement is not.
 */
import assert from "node:assert/strict";

import {
  NARRATION_MIN_SOURCE_OVERLAP,
  sourceOverlap,
  verifyNarrationAgainstSources,
} from "../../src/features/videos/services/source-verification";

const kawthar = "إِنَّا أَعْطَيْنَاكَ الْكَوْثَرَ فَصَلِّ لِرَبِّكَ وَانْحَرْ إِنَّ شَانِئَكَ هُوَ الْأَبْتَرُ";

// The content itself, with or without its diacritics, is the content.
assert.equal(sourceOverlap(kawthar, kawthar), 1);
assert.equal(sourceOverlap("انما الاعمال بالنيات", "إنّما الأعمالُ بالنيّات"), 1, "normalisation applies to both sides");

// A brief is not, and the refusal says how far off it is rather than that it is wrong.
const brief = verifyNarrationAgainstSources(
  "يصلح أن سلوثيديو وثائقي يفرق بين ما ورد في القرآن وما يروى في القصص الشعبية",
  [{ label: "quran:108", text: kawthar }],
);
assert.equal(brief.ok, false);
assert.match(brief.ok === false ? brief.reason : "", /7% word overlap/, "the number is the diagnosis");
assert.match(brief.ok === false ? brief.reason : "", /quran:108/, "and the source it compared against");

// A film narrating part of a longer source passes, because part of it IS the source's words.
const part = "فَصَلِّ لِرَبِّكَ وَانْحَرْ إِنَّ شَانِئَكَ هُوَ الْأَبْتَرُ";
assert.equal(verifyNarrationAgainstSources(part, [{ label: "quran:108", text: kawthar }]).ok, true);

// A row naming no source with text cannot be shown to come from one, and says so.
const noSource = verifyNarrationAgainstSources(kawthar, [{ label: "empty", text: "  " }]);
assert.equal(noSource.ok, false);
assert.match(noSource.ok === false ? noSource.reason : "", /names no source with text/);

assert.ok(NARRATION_MIN_SOURCE_OVERLAP > 0.5 && NARRATION_MIN_SOURCE_OVERLAP < 0.9, "the floor is a majority, not a formality");

console.log("narration: a verse passes at 100%, a brief is refused at 7% with the source named, and a partial narration passes");
