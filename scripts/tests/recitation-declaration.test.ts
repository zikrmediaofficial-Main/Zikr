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

// A Quran or hadith film is never given a no-recitation declaration by this path.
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
assert.equal(
  ttsRecitationDeclaration({
    audioKind: "arabic_tts_narration",
    type: "hadith",
    verseCheckState: "match",
    now,
  }),
  null,
  "a hadith film is not declared to carry no recitation",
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
