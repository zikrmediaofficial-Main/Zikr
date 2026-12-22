/**
 * The audioRights gate, scoped to the rule the register actually enforces.
 *
 * The rule is "a film must not play a recording whose rights we cannot show". It is not "every film must
 * name a recitation source". On 2026-12-20 the publish-side gate enforced the second and refused three
 * films whose audio our own voice step produced - 57c0230e, 1de536df, 78921677 - with "the film names no
 * recitation source, so its rights cannot be checked", on films that play no recitation at all. The
 * build-side gate had already learned this; the publish side had not.
 *
 * So the cases below are, in order: a narration film passes on the provenance the voice step wrote; the
 * same film with nobody having recorded that provenance is refused; a recitation film is unchanged; a
 * recitation played without a declaration is refused; and a row that claims narration while playing our
 * bundled recording is refused, because the scope test reads what the film plays, not what it says about
 * itself.
 */
import assert from "node:assert/strict";

import {
  TTS_NARRATION_SOURCE_ID,
  audioProvenanceFromRecord,
  assertFilmAudioRights,
  filmAudioScope,
} from "../../src/features/media/services/video-audio-source";
import { evaluateAutoApproval, type AutoApprovalInput } from "../../src/features/videos/services/video-auto-approval";
import { factsFromRenderContent } from "../../src/features/videos/services/video-auto-approval-wiring";

/** The audio block row 57c0230e carries today, copied from the request's own content.audio. */
const TTS_PROVENANCE = { kind: "arabic_tts_narration", sourceKind: "arabic_tts" };

const BASE: AutoApprovalInput = {
  verses: { state: "match", detail: "no verse is claimed; the row carries its body in textAr" },
  audio: { sourceId: undefined, urls: [null], provenance: TTS_PROVENANCE },
  copy: {
    title: "قبل أن تنشر",
    description: "قبل أن تنشر عبارة منسوبة إلى حديث أو آية، اسأل عن مصدرها.",
    credit: "محتوى تحريري أصلي من منصة ذِكر",
    platforms: [{ platform: "youtube", limit: 5000 }],
  },
  media: { seconds: 28, firstFrameLuma: 41, motionShare: 0.85 },
};

function gateOf(input: AutoApprovalInput, id: "verses" | "audioRights" | "copy" | "media") {
  const decision = evaluateAutoApproval(input);
  const gate = decision.record.gates.find((candidate) => candidate.id === id);
  assert.ok(gate, `${id} gate missing from the record`);
  return gate;
}

// 1. A narration film passes, and the record says why rather than naming a register entry it never used.
const narration = gateOf(BASE, "audioRights");
assert.equal(narration.ok, true, narration.measured);
assert.match(narration.measured, /narration our voice step produced/);
assert.equal(evaluateAutoApproval(BASE).approved, true);

// 2. The same film with nobody having recorded what produced the audio is refused. Unknown does not pass:
//    "probably fine" is the case that would put an unlicensed recording on the channel.
const unrecorded = gateOf({ ...BASE, audio: { sourceId: undefined, urls: [null] } }, "audioRights");
assert.equal(unrecorded.ok, false);
assert.match(unrecorded.measured, /records no audio provenance/);
const emptyProvenance = gateOf(
  { ...BASE, audio: { sourceId: undefined, urls: [null], provenance: {} } },
  "audioRights",
);
assert.equal(emptyProvenance.ok, false, "an empty provenance block is not a declaration of narration");

// 3. A recitation film is unchanged: a declared register source, played on its own host.
const recitation = gateOf(
  { ...BASE, audio: { sourceId: "aqib-azeez-cc0", urls: ["bundled-quran://surah/105"] } },
  "audioRights",
);
assert.equal(recitation.ok, true, recitation.measured);
assert.match(recitation.measured, /aqib-azeez-cc0/);

// 4. A recording played with no declaration is still refused, and refused by the right name.
const undeclared = gateOf(
  { ...BASE, audio: { sourceId: null, urls: ["bundled-quran://surah/105"] } },
  "audioRights",
);
assert.equal(undeclared.ok, false);
assert.match(undeclared.measured, /names no recitation source/);

// 5. A row cannot excuse a recording by declaring narration: the scope test reads what the film plays.
const disguised = gateOf(
  {
    ...BASE,
    audio: { sourceId: undefined, urls: ["bundled-quran://surah/105"], provenance: TTS_PROVENANCE },
  },
  "audioRights",
);
assert.equal(disguised.ok, false, "a TTS declaration must not excuse a bundled recording");

// 6. And a declared source is checked even when the row also claims narration.
const declaredUnregistered = gateOf(
  { ...BASE, audio: { sourceId: "alafasy", urls: [null], provenance: TTS_PROVENANCE } },
  "audioRights",
);
assert.equal(declaredUnregistered.ok, false);
assert.match(declaredUnregistered.measured, /not in the rights register/);

// 7. The scope itself, without a decision wrapped around it.
assert.deepEqual(
  filmAudioScope({ sourceId: undefined, urls: [null], provenance: TTS_PROVENANCE }),
  { kind: "narration" },
);
assert.deepEqual(filmAudioScope({ sourceId: undefined, urls: [null] }), { kind: "unknown" });
assert.deepEqual(
  filmAudioScope({ sourceId: "aqib-azeez-cc0", urls: [null] }),
  { kind: "recitation", sourceId: "aqib-azeez-cc0" },
);
assert.equal(assertFilmAudioRights({ sourceId: undefined, urls: [null], provenance: TTS_PROVENANCE }).ok, true);
assert.equal(
  (assertFilmAudioRights({ sourceId: undefined, urls: [null], provenance: TTS_PROVENANCE }) as { sourceId: string })
    .sourceId,
  TTS_NARRATION_SOURCE_ID,
);

// 8. The wiring: the provenance the voice step wrote onto content.audio is the provenance the gate reads.
//    This is the row shape 57c0230e actually carries - audioUrl null, content.audio carrying kind and
//    sourceKind - and it must reach the gate as narration rather than as a film that named nothing.
const fromRow = factsFromRenderContent({
  title: "قبل أن تنشر",
  description: "قبل أن تنشر عبارة منسوبة إلى حديث أو آية، اسأل عن مصدرها.",
  renderDurationMs: 113793,
  content: {
    audioUrl: null,
    sourceLabel: "محتوى تحريري أصلي من منصة ذِكر",
    audio: { ...TTS_PROVENANCE, voice: "ar-EG-ShakirNeural", generatedAt: "2026-12-20T16:22:37.274Z", sourceUrl: null },
  },
});
assert.deepEqual(fromRow.audio.provenance, { kind: "arabic_tts_narration", sourceKind: "arabic_tts" });
assert.equal(gateOf({ ...BASE, audio: fromRow.audio }, "audioRights").ok, true);

// A row with no content.audio at all is unknown, not narration.
const fromBareRow = factsFromRenderContent({
  title: "t",
  description: "d",
  renderDurationMs: 30000,
  content: { audioUrl: null, sourceLabel: "x" },
});
assert.equal(fromBareRow.audio.provenance, null);
assert.equal(gateOf({ ...BASE, audio: fromBareRow.audio }, "audioRights").ok, false);

// 9. The provenance reader ignores anything that is not a string, so a hand-written object cannot pass.
assert.equal(audioProvenanceFromRecord(null), null);
assert.equal(audioProvenanceFromRecord({ kind: 1, sourceKind: true }), null);
assert.equal(audioProvenanceFromRecord("arabic_tts"), null);

console.log("audio-rights-scope: ok");
