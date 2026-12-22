import assert from "node:assert/strict";
import {
  APPROVED_RECITATION_SOURCE_IDS,
  APPROVED_BUNDLED_RECITATION_SOURCE_ID,
} from "../../src/features/videos/services/recitation-approval";
import { repairDeclarationForRow } from "../../src/features/videos/services/recitation-declaration-repair";

// The repair exists so the publish gate can refuse an undeclared row without stalling the rows that are
// live today. What it must never do is write a declaration the row's own audio does not support: a repair
// that guesses is the boundary guessing, one layer earlier and harder to see.
const now = "2026-12-22T13:00:00.000Z";

// A row that already states its recitation is left alone, and the census can say which source it named.
const declared = repairDeclarationForRow({
  content: { recitationSourceId: "aqib-azeez-cc0", recitationChapters: [1] },
  now,
});
assert.equal(declared.kind, "already-declared");

// A row that says it carries no recitation is not a row to repair.
const noRecitation = repairDeclarationForRow({ content: { hasRecitation: false }, now });
assert.equal(noRecitation.kind, "declares-no-recitation");

// A row with no audio at all has no recording to license, and that is a fact it can state.
const silent = repairDeclarationForRow({ content: {}, now });
assert.equal(silent.kind, "write");
assert.equal(silent.kind === "write" ? silent.declaration.hasRecitation : null, false);
assert.equal(silent.kind === "write" ? silent.declaration.recitationDeclarationDerivedFrom : null, "no-audio");

// Our own bundled copy names its source and its chapter in the URL, so the declaration is a read, not a guess.
const bundled = repairDeclarationForRow({ content: { audioUrl: "bundled-quran://surah/105" }, now });
assert.equal(bundled.kind, "write");
if (bundled.kind === "write") {
  assert.equal(bundled.declaration.recitationSourceId, APPROVED_BUNDLED_RECITATION_SOURCE_ID);
  assert.deepEqual(bundled.declaration.recitationChapters, [105]);
  assert.equal(bundled.declaration.recitationDeclarationDerivedFrom, "audio-url");
  assert.equal(bundled.declaration.recitationDeclarationDerivedAt, now);
}

// Narration our own voice step produced plays audio and names no registered recitation source. It belongs in
// "audio that plays and is not a recitation", written as carrying none - not in the unresolved set, which is
// the set the tightened gate will refuse.
const narration = repairDeclarationForRow({
  content: {
    audio: { kind: "arabic_tts_narration" },
    audioUrl: "https://storage.example/videos/narration.mp3",
  },
  now,
});
assert.equal(narration.kind, "write");
if (narration.kind === "write") {
  assert.equal(narration.declaration.hasRecitation, false);
  assert.equal(narration.declaration.recitationDeclarationDerivedFrom, "narration-provenance");
}

// A URL on a host the register records resolves to that source - and a source is only half a declaration.
// The register names two hosts for the Commons source, so the host answers "whose recording is this"; the
// chapter has to come from the row, because a Wikimedia filename ("105.ogg") is not a chapter address the
// register can read. This fixture carries the row's own surah, which is what a quran row does.
const recorded = repairDeclarationForRow({
  content: { audioUrl: "https://upload.wikimedia.org/wikipedia/commons/1/1f/105.ogg", surah: 105 },
  now,
});
assert.equal(recorded.kind, "write");
if (recorded.kind === "write") {
  assert.ok(APPROVED_RECITATION_SOURCE_IDS.has(String(recorded.declaration.recitationSourceId)));
  assert.deepEqual(recorded.declaration.recitationChapters, [105]);
  assert.equal(recorded.declaration.recitationDeclarationDerivedFrom, "audio-url");
}

// The same URL with no chapter anywhere is NOT written, and this is the case the first version of this
// file got wrong: the host resolves the source, the chapter does not exist, and inventing one would be the
// repair guessing at exactly the thing the rule says it must not guess. The census reports it as
// no-chapter so the residue is visible rather than absorbed.
const recordedNoChapter = repairDeclarationForRow({
  content: { audioUrl: "https://upload.wikimedia.org/wikipedia/commons/1/1f/105.ogg" },
  now,
});
assert.equal(recordedNoChapter.kind, "unresolved");
assert.equal(recordedNoChapter.kind === "unresolved" ? recordedNoChapter.code : null, "no-chapter");

// A host the register does not record is not a declaration waiting to be written.
const unknownHost = repairDeclarationForRow({
  content: { audioUrl: "https://cdn.example.com/recitation/105.mp3" },
  now,
});
assert.equal(unknownHost.kind, "unresolved");

// The audio and the row disagree about the chapter: neither value can be written as a declaration.
const disagreeing = repairDeclarationForRow({
  content: { audioUrl: "bundled-quran://surah/105", surah: 21 },
  now,
});
assert.equal(disagreeing.kind, "unresolved");
assert.match(disagreeing.kind === "unresolved" ? disagreeing.reason : "", /names chapter 105 .* names chapter 21/u);

// A repair that writes nothing must say why, not stay silent: the census reports these ids.
const nothingPlayed = repairDeclarationForRow({ content: { audioUrl: "   " }, now });
assert.equal(nothingPlayed.kind, "write");

console.log("recitation declaration repair: " + "ok");
