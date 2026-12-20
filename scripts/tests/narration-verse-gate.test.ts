/**
 * The narration gate, tested on the film it exists to refuse and on the three that replaced it.
 *
 * The two cases the gate is worth having for are at the bottom and they are the whole test: a
 * narration that reproduces 103:3 has to be refused, and one that names سورة العصر and says what it
 * is about without quoting it has to pass. Everything between them is there because the allowlist
 * and the span reader are the two places this gate could quietly become a rubber stamp.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  buildMushafCorpus,
  MUSHAF_PUBLIC_PATH,
  type MushafAyahRow,
} from "../../src/features/videos/services/verse-gate";
import {
  checkNarrationSpeaksVerse,
  narrationVerseRejectionMessage,
  NARRATION_ALLOWED_PHRASES,
} from "../../src/features/videos/services/narration-verse-gate";
import { classifyRequestRejection } from "../../src/features/videos/services/video-request-rejection";

const corpus = buildMushafCorpus(
  JSON.parse(readFileSync(MUSHAF_PUBLIC_PATH, "utf8")) as MushafAyahRow[],
);

/** 103:1-3, the span the asr reflection was written against. */
const ASR_SPAN = { sourceId: "quran:103:1", surahId: 103, fromAyah: 1, toAyah: 3 } as Record<string, unknown>;
const asr3 = corpus.ayah(103, 3);
assert.ok(asr3, "the corpus carries 103:3");

// ---- The two cases the gate exists for -------------------------------------------------------

const reproduced = checkNarrationSpeaksVerse({ text: asr3!, content: ASR_SPAN, corpus });
assert.equal(reproduced.state, "mismatch", "a narration that says 103:3 is refused");
assert.equal(reproduced.state === "mismatch" && reproduced.surahId, 103);
assert.equal(reproduced.state === "mismatch" && reproduced.ayahNumber, 3, "the refusal names the ayah");

const refers = checkNarrationSpeaksVerse({
  text: "سورة العصر قصيرة وحكمها واسع: قسم بالزمن، ثم حكم على الإنسان بالخسارة، ثم استثنى الذين آمنوا وعملوا الصالحات. الفكرة التي تبقى أن الإيمان وحده ليس كافياً.",
  content: ASR_SPAN,
  corpus,
});
assert.equal(
  refers.state,
  "match",
  "a narration that names the surah and describes the passage without quoting it passes",
);

// ---- The allowlist, in both directions -------------------------------------------------------

const basmalaOnly = checkNarrationSpeaksVerse({
  text: "بسم الله الرحمن الرحيم. سورة العصر تعلمنا أن الوقت رأس المال، وأن الخسارة اختيار قبل أن تكون قدراً.",
  content: ASR_SPAN,
  corpus,
});
assert.equal(basmalaOnly.state, "match", "the basmala in the opening is allowed: it is not the span's text");

const hamd = checkNarrationSpeaksVerse({
  text: "الحمد لله، سورة العصر تعلمنا أن الوقت رأس المال وأن الخسارة اختيار قبل أن تكون قدراً.",
  content: ASR_SPAN,
  corpus,
});
assert.equal(hamd.state, "match", "الحمد لله inside ordinary narration is allowed");

const basmalaThenVerse = checkNarrationSpeaksVerse({
  text: `بسم الله الرحمن الرحيم. ${asr3!}`,
  content: ASR_SPAN,
  corpus,
});
assert.equal(
  basmalaThenVerse.state,
  "mismatch",
  "the basmala does not buy a reproduction of the span: opening with it and then saying 103:3 is still refused",
);

// The allowance is withdrawn when the span itself is the allowed phrase: a film whose verse IS
// «الحمد لله» may not say it, because saying it is reciting that verse.
const basmalaSpan = checkNarrationSpeaksVerse({
  text: "بسم الله الرحمن الرحيم",
  content: { sourceId: "quran:1:1", surahId: 1, fromAyah: 1, toAyah: 1 } as Record<string, unknown>,
  corpus,
});
assert.equal(
  basmalaSpan.state,
  "mismatch",
  "when the verse IS the allowed phrase, the allowance is withdrawn: a film of 1:1 may not have the basmala spoken",
);

// Every allowlisted phrase is short. A long entry here would be a hole rather than a courtesy.
for (const phrase of NARRATION_ALLOWED_PHRASES) {
  assert.ok(
    phrase.split(/\s+/).length <= 4,
    `the allowlist entry «${phrase}» is a phrase, not a passage`,
  );
}

// ---- Keyed on what the film carries, not on a label -------------------------------------------

// The row that shipped the defect said category "other" and carried no recitation at all. Nothing
// here reads a category, so the same content is judged the same way whatever the row calls itself.
const labelledOther = checkNarrationSpeaksVerse({
  text: asr3!,
  content: { ...ASR_SPAN, category: "other" } as Record<string, unknown>,
  corpus,
});
assert.equal(labelledOther.state, "mismatch", "category does not enter the decision");

// A quranAyahs array is a span too: the seven khatmah rows carried one and no sourceId.
const fromAyahs = checkNarrationSpeaksVerse({
  text: asr3!,
  content: { quranAyahs: [{ surahId: 103, ayahNumber: 1 }, { surahId: 103, ayahNumber: 3 }] } as unknown as Record<string, unknown>,
  corpus,
});
assert.equal(
  fromAyahs.state,
  "mismatch",
  "a row that names its verses in quranAyahs is measured, not skipped",
);

// ---- What it declines to measure, said plainly -----------------------------------------------

const noSpan = checkNarrationSpeaksVerse({
  text: "الحمد لله، سورة العصر تعلمنا أن الوقت رأس المال.",
  content: { category: "other" } as Record<string, unknown>,
  corpus,
});
assert.equal(noSpan.state, "not_measured", "a row with no span says so rather than passing quietly");

const noText = checkNarrationSpeaksVerse({ text: "   ", content: ASR_SPAN, corpus });
assert.equal(noText.state, "not_measured", "an empty narration is not measured");

// ---- The refusal is terminal, not a retry -----------------------------------------------------

const rejected = checkNarrationSpeaksVerse({ text: asr3!, content: ASR_SPAN, corpus });
assert.equal(rejected.state, "mismatch");
if (rejected.state === "mismatch") {
  const verdict = classifyRequestRejection(narrationVerseRejectionMessage(rejected), { title: "x" });
  assert.equal(verdict.terminal, true, "speaking a verse cannot be fixed by trying again");
  assert.equal(verdict.status, "needs_source", "it gets its own state rather than failed");
  assert.match(verdict.summary ?? "", /بحاجة إلى مصدر/, "and the panel says it in the operator's words");
}

console.log("narration-verse-gate: refuses the spoken verse, passes the reference, and both allowlist directions hold");
