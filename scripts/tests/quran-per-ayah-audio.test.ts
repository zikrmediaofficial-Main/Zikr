/**
 * The per-ayah audio decision, tested on the case that produced it.
 *
 * On 2026-12-20 the al-Baqarah 2:13 film was refused with «هذه السورة بلا تلاوة محفوظة بعد» - true,
 * and pointing at the wrong layer: the verse was filmable, the licence covered it, and the bundled
 * set is the short surahs. The decision below is what replaced that refusal, and these are the four
 * things it has to get right: an approved per-ayah file is usable, a bundled recording still wins
 * where one exists, a host the register never named is refused, and no url is no url.
 */
import assert from "node:assert/strict";

import { perAyahAudioDecision } from "../../src/features/videos/services/video-sources";

const alafasy = "https://verses.quran.com/Alafasy/mp3/002013.mp3";

// The case that started it: a long surah, no bundled recording, an approved per-ayah file.
const usable = perAyahAudioDecision({ surahId: 2, audioUrl: alafasy, hasBundledRecording: false });
assert.equal(usable.ok, true, "an approved per-ayah file is usable where no bundled recording exists");
assert.equal(usable.ok === true && usable.sourceId, "quran-foundation-abdulbaset-murattal");
assert.equal(
  usable.ok === true && usable.reciterNameAr,
  "مشاري راشد العفاسي",
  "the credit names the reciter the URL actually plays, not the entry's first reciter",
);

const abdulbaset = perAyahAudioDecision({
  surahId: 2,
  audioUrl: "https://verses.quran.com/AbdulBaset/Murattal/mp3/002013.mp3",
  hasBundledRecording: false,
});
assert.equal(abdulbaset.ok === true && abdulbaset.reciterNameAr, "عبد الباسط عبد الصمد");

// A bundled recording still wins: this is a widening for the chapters that have none, not a new
// default that reaches around the files we hold.
const bundledWins = perAyahAudioDecision({ surahId: 1, audioUrl: alafasy, hasBundledRecording: true });
assert.equal(bundledWins.ok, false);
assert.equal(bundledWins.ok === false && bundledWins.reason, "bundled-recording-exists");

// The provider check is the register's, so a host it never named is refused - including a host that
// serves the right path. A path is not a licence.
const stranger = perAyahAudioDecision({
  surahId: 2,
  audioUrl: "https://example.invalid/Alafasy/mp3/002013.mp3",
  hasBundledRecording: false,
});
assert.equal(stranger.ok, false);
assert.equal(stranger.ok === false && stranger.reason, "not-an-approved-source");

// A reciter no register entry records is refused at the path, on the provider's own host.
const unknownReciter = perAyahAudioDecision({
  surahId: 2,
  audioUrl: "https://verses.quran.com/Ghamdi/mp3/002013.mp3",
  hasBundledRecording: false,
});
assert.equal(unknownReciter.ok, false, "a reciter the register never recorded is not filmable");

const none = perAyahAudioDecision({ surahId: 2, audioUrl: null, hasBundledRecording: false });
assert.equal(none.ok, false);
assert.equal(none.ok === false && none.reason, "no-url");

// Every refusal says what would unblock it, not only what is wrong - the rule main set today for
// terminal refusals. The two that are content gaps name the missing thing; the two that are rights
// refusals name the register.
for (const decision of [bundledWins, stranger, none]) {
  assert.ok(
    decision.ok === false && decision.message.length > 20,
    "a refusal carries a sentence a person can act on",
  );
}

console.log("quran-per-ayah-audio: approved file usable, bundled wins, unknown host and unknown reciter refused");
