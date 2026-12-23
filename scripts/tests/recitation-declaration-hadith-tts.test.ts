/**
 * A hadith film may say it carries no recitation, and a Quran film still may not.
 *
 * The factory writes its own rows instead of going through createVideoGenerationRequest, and until
 * 2026-12-23 only its Quran branch declared anything. Installing the database's before-insert guard
 * in that state would have refused every hadith, dua, adhkar, story and `other` seed, which is most
 * of a batch. The writer now declares at each site, and this file is the proof that the declaration
 * it writes is the true one for each kind of film.
 *
 * The hadith case is a statement about the audio: Arabic TTS narration of a hadith text is not a
 * recording of a reciter, so hasRecitation false is true - and it is written WITH the audio kind, so
 * the false is never a blank. The Quran case is refused because judgeRecitationSource treats any
 * complete declaration as the answer, so a Quran row declaring no recitation would publish with its
 * audio tied to no source and no chapter. One row per outcome, so a failure names the outcome.
 */
import assert from "node:assert/strict";
import { ttsRecitationDeclaration } from "../../src/features/videos/services/recitation-declaration";
import { recitationDeclarationForWrite, statesItsRecitation } from "../../src/features/videos/services/recitation-approval";

const NOW = new Date("2026-12-23T07:00:00.000Z");

const outcomes: Array<{
  what: string;
  input: Parameters<typeof ttsRecitationDeclaration>[0];
  expected: "declares" | "refuses";
}> = [
  {
    what: "a hadith film narrated by Arabic TTS, verse check matched",
    input: { audioKind: "arabic_tts_narration", type: "hadith", verseCheckState: "match", now: NOW },
    expected: "declares",
  },
  {
    what: "a Quran film narrated by Arabic TTS: the register would be bypassed, so it is refused",
    input: { audioKind: "arabic_tts_narration", type: "quran", verseCheckState: "match", now: NOW },
    expected: "refuses",
  },
  {
    what: "a hadith film whose card does not match its verse claim",
    input: { audioKind: "arabic_tts_narration", type: "hadith", verseCheckState: "mismatch", now: NOW },
    expected: "refuses",
  },
  {
    what: "a hadith film whose audio is not TTS narration",
    input: { audioKind: "recorded", type: "hadith", verseCheckState: "match", now: NOW },
    expected: "refuses",
  },
  {
    what: "a hadith film that already names its source",
    input: {
      audioKind: "arabic_tts_narration",
      type: "hadith",
      verseCheckState: "match",
      recitationSourceId: "aqib-azeez-cc0",
      now: NOW,
    },
    expected: "refuses",
  },
  {
    what: "a hadith film that carries recorded recitation in recitationAudioUrls",
    input: {
      audioKind: "arabic_tts_narration",
      type: "hadith",
      verseCheckState: "match",
      recitationAudioUrls: ["https://cdn.example/reciter/001.mp3"],
      now: NOW,
    },
    expected: "refuses",
  },
  {
    what: "a hadith film that carries a recorded audioUrl",
    input: { audioKind: "arabic_tts_narration", type: "hadith", verseCheckState: "match", audioUrl: "https://cdn.example/reciter/001.mp3", now: NOW },
    expected: "refuses",
  },
  {
    what: "a hadith film that already declares",
    input: { audioKind: "arabic_tts_narration", type: "hadith", verseCheckState: "match", hasRecitation: false, now: NOW },
    expected: "refuses",
  },
];

const failures: string[] = [];
for (const outcome of outcomes) {
  const declaration = ttsRecitationDeclaration(outcome.input);
  const actual = declaration ? "declares" : "refuses";
  if (actual !== outcome.expected) {
    failures.push(`${outcome.what}: expected ${outcome.expected}, got ${actual}`);
    continue;
  }
  if (!declaration) continue;
  // The false is never a blank: it names what the audio is instead.
  if (declaration.audioKind !== "arabic_tts_narration") {
    failures.push(`${outcome.what}: declared without naming the audio kind`);
  }
  if (declaration.hasRecitation !== false) {
    failures.push(`${outcome.what}: declared something other than hasRecitation false`);
  }
  // And the declaration is complete by the rule the trigger and the publish gate both read.
  const verdict = statesItsRecitation({ ...declaration });
  if (!verdict.states || verdict.because !== "none") {
    failures.push(`${outcome.what}: the declaration it wrote does not state its recitation: ${JSON.stringify(verdict)}`);
  }
}
assert.deepEqual(failures, [], `the TTS declaration disagrees with its own outcomes:\n${failures.join("\n")}`);

/**
 * The two seeds the parent asked to be proved, through the function the factory now calls before
 * every insert: a hadith seed passes, and a Quran seed with no source still fails.
 */
const hadithSeed = recitationDeclarationForWrite({ renderer: "template", type: "hadith", hadithId: "h-1", bookId: "abudawud" });
assert.ok(!("refused" in hadithSeed), "a hadith seed must be writable: it carries TTS narration and no recitation");
assert.equal((hadithSeed as { content: Record<string, unknown> }).content.hasRecitation, false, "the hadith seed must declare that it carries no recitation");
assert.equal(statesItsRecitation((hadithSeed as { content: Record<string, unknown> }).content).states, true, "the declaration the writer adds must satisfy the trigger's rule");

const quranSeedWithAudio = recitationDeclarationForWrite({ renderer: "template", type: "quran", surahId: 1, audioUrl: "https://cdn.example/001.mp3" });
assert.ok("refused" in quranSeedWithAudio, "a Quran seed that declares audio and no source must still be refused");

// A Quran request with no audio chosen yet is not a request that has no recitation, it is a request
// that has not finished being specified. It must not reach the table by declaring itself either.
const quranSeedWithoutAudio = recitationDeclarationForWrite({ renderer: "template", type: "quran", surahId: 1, ayahStart: 1, ayahEnd: 7 });
assert.ok("refused" in quranSeedWithoutAudio, "a Quran request with no audio must not be declared as carrying no recitation");

// A Quran seed that declares the bundled source and its chapter passes untouched - that is the
// factory's own Quran branch, and it is what keeps the exception from being needed there.
const quranSeedWithSource = recitationDeclarationForWrite({
  renderer: "template",
  type: "quran",
  recitationSourceId: "aqib-azeez-cc0",
  recitationChapters: [1],
});
assert.ok(!("refused" in quranSeedWithSource), "a Quran seed naming its source and chapter must be writable");

console.log(`[recitation-declaration-hadith-tts] ${outcomes.length} outcomes checked, hadith seed writable, Quran seed without a source still refused`);
