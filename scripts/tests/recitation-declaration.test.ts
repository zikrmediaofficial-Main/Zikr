import assert from "node:assert/strict";
import {
  TTS_NO_RECITATION_NOTE,
  ttsRecitationDeclaration,
} from "../../src/features/videos/services/recitation-declaration";

const now = new Date("2026-12-20T08:34:19.830Z");

// The film the renderer actually makes: TTS narration, nothing declared, a category that claims no
// scripture. It must declare itself, or the publish gate refuses it for staying silent.
assert.deepEqual(
  ttsRecitationDeclaration({
    audioKind: "arabic_tts_narration",
    type: "other",
    verseCheckState: "match",
    now,
  }),
  {
    hasRecitation: false,
    // The declaration names what the audio is instead, so the false is a statement about something
    // rather than a blank. Added on 2026-12-23 with the hadith exception; see the module header.
    audioKind: "arabic_tts_narration",
    recitationDeclarationAt: "2026-12-20T08:34:19.830Z",
    recitationDeclarationNote: TTS_NO_RECITATION_NOTE,
  },
  "a TTS film that declares nothing declares no recitation",
);

// A film that already says something about recitation is not ours to overwrite - neither an
// explicit source, nor a chapter list, nor an existing boolean.
assert.equal(
  ttsRecitationDeclaration({
    audioKind: "arabic_tts_narration",
    type: "other",
    recitationSourceId: "quran-foundation-abdulbaset-murattal",
    verseCheckState: "match",
    now,
  }),
  null,
  "a declared source is left alone",
);
assert.equal(
  ttsRecitationDeclaration({
    audioKind: "arabic_tts_narration",
    type: "other",
    recitationChapters: [1, 2],
    verseCheckState: "match",
    now,
  }),
  null,
  "declared chapters are left alone",
);
assert.equal(
  ttsRecitationDeclaration({
    audioKind: "arabic_tts_narration",
    type: "other",
    hasRecitation: true,
    verseCheckState: "match",
    now,
  }),
  null,
  "an existing declaration, true or false, is left alone",
);

// A Quran film is never given a no-recitation declaration by this path: judgeRecitationSource
// accepts a complete declaration as the answer, so a Quran row declaring none would publish with its
// audio tied to no source and no chapter. That is the row the register exists to stop.
assert.equal(
  ttsRecitationDeclaration({
    audioKind: "arabic_tts_narration",
    type: "quran",
    verseCheckState: "match",
    now,
  }),
  null,
  "a Quran film is not declared to carry no recitation",
);

// A hadith film IS declared, since 2026-12-23, and the declaration names what its audio is instead.
// Arabic TTS narration of a hadith text is not a recording of a reciter, so hasRecitation false is
// the true statement about the row, and refusing it on the strength of the category was a guard
// rejecting a correct declaration on the basis of a label rather than a property.
assert.deepEqual(
  ttsRecitationDeclaration({
    audioKind: "arabic_tts_narration",
    type: "hadith",
    verseCheckState: "match",
    now,
  }),
  {
    hasRecitation: false,
    audioKind: "arabic_tts_narration",
    recitationDeclarationAt: "2026-12-20T08:34:19.830Z",
    recitationDeclarationNote: TTS_NO_RECITATION_NOTE,
  },
  "a hadith film narrated by TTS declares no recitation, with the audio kind stated",
);

// Audio that is a file rather than TTS has a URL, so the register can derive a source from it; the
// declaration is not this path's business.
assert.equal(
  ttsRecitationDeclaration({
    audioKind: "narration_file",
    type: "other",
    verseCheckState: "match",
    now,
  }),
  null,
  "only TTS narration is declared here",
);

// A gate that could not run has measured nothing, and a declaration is a measurement, not a hope.
assert.equal(
  ttsRecitationDeclaration({
    audioKind: "arabic_tts_narration",
    type: "other",
    verseCheckState: "not_measured",
    now,
  }),
  null,
  "an unmeasured verse check declares nothing",
);
