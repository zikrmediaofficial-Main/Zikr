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

assert.equal(evaluateAutoApproval(caseOf({ media: { seconds: 24 } })).approved, false);
assert.equal(evaluateAutoApproval(caseOf({ media: { seconds: 49 } })).approved, false);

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

// A narration is not a recitation, so the register does not govern it.
//
// Three films rendered on 2026-12-20 with Arabic TTS narration - no audioUrl, no reciter - and this gate
// refused all three for "naming no recitation source". The render path had already learned the same lesson
// and computed playsRecitation before asking the register; the approval path never got the test, and the
// half that failed is the half that decides whether a film lives.
const narration = evaluateAutoApproval(
  caseOf({ audio: { sourceId: undefined, urls: [], sourceKind: "arabic_tts" } }),
);
assert.equal(narration.approved, true, "a TTS-narrated film is not refused for having no reciter");
assert.match(
  narration.record.gates.find((gate) => gate.id === "audioRights")?.measured ?? "",
  /does not apply/,
  "and the record says why the register did not apply rather than leaving it unmeasured",
);

// The other two directions stay refusals: a recitation with no declared source, and a recitation naming a
// source the register does not hold. Widening the skip to "audio we cannot identify" would pass both.
const unnamedRecitation = evaluateAutoApproval(
  caseOf({ audio: { sourceId: undefined, urls: ["https://download.quranicaudio.com/x/105.mp3"], sourceKind: "quran_ayah_cdn" } }),
);
assert.equal(unnamedRecitation.approved, false);
assert.equal(!unnamedRecitation.approved && unnamedRecitation.gate, "audioRights");
assert.match(!unnamedRecitation.approved ? unnamedRecitation.reason : "", /names no recitation source/);

const unknownSource = evaluateAutoApproval(
  caseOf({ audio: { sourceId: "someone-else-recitation", urls: ["https://download.quranicaudio.com/x/105.mp3"], sourceKind: "human_recording" } }),
);
assert.equal(unknownSource.approved, false);
assert.equal(!unknownSource.approved && unknownSource.gate, "audioRights");
assert.match(!unknownSource.approved ? unknownSource.reason : "", /is not in the rights register/);

// An unstated kind is not a narration: an older row faces the register exactly as before.
const unstated = evaluateAutoApproval(caseOf({ audio: { sourceId: undefined, urls: [] } }));
assert.equal(unstated.approved, false);
assert.equal(!unstated.approved && unstated.gate, "audioRights");

console.log("video-auto-approval: eleven refusals named, one film approved, and a narration told apart from a recitation");
