/**
 * The auto-approval predicate, written as the list of films we would refuse.
 *
 * This runs unattended at 04:30 and 16:30 every day, and it is the only thing between a wrong film and the
 * owner's channel. So each case below is a film we have actually been at risk of publishing, or one we
 * published wrongly in the past: a wrong ayah, an unmeasured verse, an unregistered reciter, a recording
 * hosted somewhere the register does not name, a black first frame, a film too short to be a short, a film
 * too long, a film that measures as a still, and copy that a platform would cut.
 */
import assert from "node:assert/strict";

import {
  AUTO_APPROVAL_VERSION,
  AUTO_FILM_MAX_SECONDS,
  AUTO_FILM_MIN_SECONDS,
  evaluateAutoApproval,
  type AutoApprovalInput,
} from "../../src/features/videos/services/video-auto-approval";

const PASSING: AutoApprovalInput = {
  verses: { state: "match", detail: "9 of 9 verse words matched the mushaf" },
  audio: { sourceId: "aqib-azeez-cc0", urls: ["bundled-quran://surah/105"] },
  copy: {
    title: "سورة الفيل، الآيات ١-٢",
    description: "سورة الفيل، الآيات ١-٢ من مصحف ذِكر، بصوت عاقب عزيز.",
    credit: "Quran data provided by Quran Foundation",
    platforms: [{ platform: "youtube", limit: 5000 }, { platform: "tiktok", limit: 2200 }],
  },
  media: { seconds: 28, firstFrameLuma: 41, motionShare: 0.85 },
};

function caseOf(overrides: {
  verses?: Partial<AutoApprovalInput["verses"]>;
  audio?: Partial<AutoApprovalInput["audio"]>;
  copy?: Partial<AutoApprovalInput["copy"]>;
  media?: Partial<AutoApprovalInput["media"]>;
}): AutoApprovalInput {
  return {
    verses: { ...PASSING.verses, ...overrides.verses },
    audio: { ...PASSING.audio, ...overrides.audio },
    copy: { ...PASSING.copy, ...overrides.copy },
    media: { ...PASSING.media, ...overrides.media },
  };
}

const passing = evaluateAutoApproval(PASSING);
assert.equal(passing.approved, true);
assert.equal(passing.record.version, AUTO_APPROVAL_VERSION);
assert.equal(passing.record.gates.length, 4);
for (const gate of passing.record.gates) {
  assert.ok(gate.measured.length > 0, `${gate.id} recorded no measurement`);
  assert.ok(gate.threshold.length > 0, `${gate.id} recorded no threshold`);
  assert.equal(gate.ok, true);
}

const wrongVerse = evaluateAutoApproval(caseOf({ verses: { state: "mismatch", detail: "ayah 3 word 4 is not in the mushaf" } }));
assert.equal(wrongVerse.approved, false);
assert.equal(!wrongVerse.approved && wrongVerse.gate, "verses");
assert.match(!wrongVerse.approved ? wrongVerse.reason : "", /mismatch/);

const unmeasured = evaluateAutoApproval(caseOf({ verses: { state: "not_measured", detail: "the card could not be fetched" } }));
assert.equal(unmeasured.approved, false);
assert.equal(!unmeasured.approved && unmeasured.gate, "verses");
assert.match(!unmeasured.approved ? unmeasured.reason : "", /not measured/);

const unregistered = evaluateAutoApproval(caseOf({ audio: { sourceId: "alafasy", urls: ["bundled-quran://surah/105"] } }));
assert.equal(unregistered.approved, false);
assert.equal(!unregistered.approved && unregistered.gate, "audioRights");
assert.match(!unregistered.approved ? unregistered.reason : "", /not in the rights register/);

assert.equal(evaluateAutoApproval(caseOf({ audio: { sourceId: null, urls: ["bundled-quran://surah/105"] } })).approved, false);

const claimed = evaluateAutoApproval(
  caseOf({ audio: { sourceId: "aqib-azeez-cc0", urls: ["https://cdn.example-mirror.test/105.mp3"] } }),
);
assert.equal(claimed.approved, false);
assert.equal(!claimed.approved && claimed.gate, "audioRights");
assert.match(!claimed.approved ? claimed.reason : "", /cdn\.example-mirror\.test/);

const black = evaluateAutoApproval(caseOf({ media: { firstFrameLuma: 3.8 } }));
assert.equal(black.approved, false);
assert.equal(!black.approved && black.gate, "media");
assert.match(!black.approved ? black.reason : "", /first frame luminance/);

// The shorts window is AUTO_FILM_MIN_SECONDS..AUTO_FILM_MAX_SECONDS, and the edges are what the rule is
// about. This line used to pin 24 seconds - a number that merely sat inside the old 25-30 window - so
// when the floor moved to 20 on 2027-01-01 it asserted a refusal the rule no longer makes. Pinning the
// edges means the next move of either number fails here only if the edges stop deciding.
assert.equal(
  evaluateAutoApproval(caseOf({ media: { seconds: AUTO_FILM_MIN_SECONDS - 1 } })).approved,
  false,
  "one second under the floor is a film too short to be a short",
);
assert.equal(
  evaluateAutoApproval(caseOf({ media: { seconds: AUTO_FILM_MIN_SECONDS + 1 } })).approved,
  true,
  "one second over the floor is accepted",
);
assert.equal(
  evaluateAutoApproval(caseOf({ media: { seconds: AUTO_FILM_MAX_SECONDS + 1 } })).approved,
  false,
  "one second over the ceiling is a film too long",
);

const still = evaluateAutoApproval(caseOf({ media: { motionShare: 0.1 } }));
assert.equal(still.approved, false);
assert.equal(!still.approved && still.gate, "media");
assert.match(!still.approved ? still.reason : "", /10% of frames move/);

const longCopy = evaluateAutoApproval(caseOf({ copy: { description: "ط".repeat(2400) } }));
assert.equal(longCopy.approved, false);
assert.equal(!longCopy.approved && longCopy.gate, "copy");
assert.match(!longCopy.approved ? longCopy.reason : "", /tiktok cuts at 2200/);
assert.equal(evaluateAutoApproval(caseOf({ copy: { credit: "  " } })).approved, false);
assert.equal(evaluateAutoApproval(caseOf({ copy: { title: "" } })).approved, false);

assert.equal(black.record.gates.length, 4);
assert.ok(black.record.gates.some((gate) => gate.id === "verses" && gate.ok));

// --- the quran window, which is not the shorts envelope ---
//
// On 2026-12-21 one quran film was refused from both sides of the same rule: its first render measured
// 33.4 seconds and its second 10.0. The 25-30s window is a views measurement about shorts, and a quran film
// carries a recitation floor of its own that puts it past that window by construction. That floor is a
// minute since 22 December, which is why the first attempt below is now refused.

const spanFirstAttempt = evaluateAutoApproval(
  caseOf({ media: { category: "quran", quranSpan: true, seconds: 33.4 } }),
);
// The floor moved to a minute on 22 December, so the same 33.4-second span is now refused on its length -
// and a span past the minute is what the quran window accepts.
assert.equal(spanFirstAttempt.approved, false, "33.4 seconds of recitation is under the one-minute floor");
const spanClearsFloor = evaluateAutoApproval(
  caseOf({ media: { category: "quran", quranSpan: true, seconds: 75 } }),
);
assert.equal(spanClearsFloor.approved, true, "75 seconds of recitation clears the floor and sits under the ceiling");
const spanSecondAttempt = evaluateAutoApproval(
  caseOf({ media: { category: "quran", quranSpan: true, seconds: 10 } }),
);
assert.equal(spanSecondAttempt.approved, false, "10.0 seconds of recitation is not a film, and the floor is the reason");
assert.equal(!spanSecondAttempt.approved && spanSecondAttempt.gate, "media");
assert.match(!spanSecondAttempt.approved ? spanSecondAttempt.reason : "", /10\.0s long/);
const spanThreshold = spanSecondAttempt.record.gates.find((gate) => gate.id === "media")?.threshold ?? "";
assert.match(spanThreshold, /quran span 60-135s/, "the refusal records the window it was measured against, not the shorts one");

assert.equal(
  evaluateAutoApproval(caseOf({ media: { category: "quran", quranSpan: true, seconds: 100 } })).approved,
  true,
  "a hundred seconds of recitation is a quran film, and the shorts ceiling has nothing to say about it",
);
assert.equal(
  evaluateAutoApproval(caseOf({ media: { category: "quran", quranSpan: true, seconds: 140 } })).approved,
  false,
  "past the 135 ceiling it is refused: the quran window has a ceiling too",
);

// A whole chapter is the surah, not a passage somebody chose: Al-Ikhlas is 25.4 seconds and Al-Kawthar
// 26.6, and a floor written for a passage would refuse three bundled chapters for their length.
const wholeShortChapter = evaluateAutoApproval(
  caseOf({ media: { category: "quran", seconds: 25.4 } }),
);
assert.equal(wholeShortChapter.approved, true, "a whole short chapter is a film, and the span floor does not apply to it");
const chapterThreshold = wholeShortChapter.record.gates.find((gate) => gate.id === "media")?.threshold ?? "";
assert.match(chapterThreshold, /quran chapter up to 135s/, "and the record says which rule it passed");
assert.equal(
  evaluateAutoApproval(caseOf({ media: { category: "quran", seconds: 140 } })).approved,
  false,
  "a chapter still has a ceiling",
);

// The envelope is chosen by the film's own facts, so nothing leaks: a shorts film at 33.4 seconds is still
// refused, and a span flag with no quran category does not open the quran window.
assert.equal(
  evaluateAutoApproval(caseOf({ media: { seconds: 33.4 } })).approved,
  false,
  "the 25-30s window still holds for every other category",
);
assert.equal(
  evaluateAutoApproval(caseOf({ media: { quranSpan: true, seconds: 33.4 } })).approved,
  false,
  "a span flag alone does not open the quran window: the category does",
);

// A quran chapter past the render ceiling is long-form by the row's own declaration, and the long-form
// envelope wins: the two classes the render already uses, applied in the same order here.
assert.equal(
  evaluateAutoApproval(caseOf({ media: { category: "quran", lengthClass: "long", seconds: 231 } })).approved,
  true,
  "a long-form quran chapter is measured against the long-form ceiling",
);
assert.equal(
  evaluateAutoApproval(caseOf({ media: { lengthClass: "long", seconds: 301 } })).approved,
  false,
  "and the long-form ceiling is still a ceiling",
);

console.log("video-auto-approval: twelve refusals named, the quran window is its own, and one film approved with every measurement recorded");
