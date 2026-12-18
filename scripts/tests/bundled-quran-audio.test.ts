import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import {
  BUNDLED_QURAN_AUDIO,
  BUNDLED_QURAN_EXCLUDED_SURAHS,
  BUNDLED_QURAN_RECITER,
  BUNDLED_QURAN_SURAH_IDS,
  bundledQuranAudioUrl,
  bundledQuranAyahCount,
  bundledQuranCaptionCredit,
  bundledQuranCardText,
  bundledQuranDurationSeconds,
  bundledQuranLocalPath,
  bundledQuranSurahIdFromAudioUrl,
  PROMO_ONLY_QURAN_AUDIO,
  promoOnlyQuranFile,
} from "../../src/features/videos/services/bundled-quran-audio";
import { QURAN_MAX_VIDEO_SECONDS, resolveRenderDuration } from "../../src/features/videos/services/render-duration";

// Every bundled surah must be a file that is actually in the checkout: the worker reads it
// from disk, and a missing file would fail a render after the request was already queued.
for (const surah of BUNDLED_QURAN_AUDIO) {
  const path = bundledQuranLocalPath(surah.surahId);
  assert.ok(path, `surah ${surah.surahId} has no local path`);
  assert.ok(existsSync(path), `bundled file is missing from the checkout: ${path}`);
  assert.ok(surah.durationSeconds > 0, `surah ${surah.surahId} has no measured duration`);
}

// A whole surah becomes the film, so its length has to survive the renderer's ceiling.
// resolveRenderDuration throws over MAX_AUTO_VIDEO_SECONDS, which would fail every render
// of that surah rather than shorten it.
for (const surah of BUNDLED_QURAN_AUDIO) {
  assert.doesNotThrow(
    () => resolveRenderDuration(surah.durationSeconds, 18, QURAN_MAX_VIDEO_SECONDS),
    `surah ${surah.surahId} is longer than the quran video ceiling`,
  );
}
for (const surahId of BUNDLED_QURAN_EXCLUDED_SURAHS) {
  assert.ok(!BUNDLED_QURAN_SURAH_IDS.includes(surahId), `surah ${surahId} is excluded and must not be filmable`);
}

// No surah can be listed twice, and the list is what the queue walks.
assert.equal(new Set(BUNDLED_QURAN_SURAH_IDS).size, BUNDLED_QURAN_SURAH_IDS.length);

// The audio identity round-trips, and nothing else can claim to be a bundled file.
for (const surahId of BUNDLED_QURAN_SURAH_IDS) {
  const url = bundledQuranAudioUrl(surahId);
  assert.ok(url, `surah ${surahId} has no audio url`);
  assert.equal(bundledQuranSurahIdFromAudioUrl(url), surahId);
  assert.match(url, /^bundled-quran:\/\/surah\/\d{3}$/);
}
assert.equal(bundledQuranAudioUrl(2), null, "an unbundled surah must have no audio url");
// 104 is filmable since the quran ceiling went to 90 seconds; the exclusion list is empty and the
// ceiling check above is what guards it now.
assert.equal(bundledQuranAudioUrl(104), "bundled-quran://surah/104", "104 fits the 90-second ceiling and is filmable");
assert.equal(bundledQuranAudioUrl(96), null, "a chapter nobody bundled must have no audio url");
assert.equal(bundledQuranSurahIdFromAudioUrl("https://verses.quran.com/Alafasy/mp3/002017.mp3"), null);
assert.equal(bundledQuranSurahIdFromAudioUrl(null), null);
assert.equal(bundledQuranDurationSeconds(112), 25.4433);
assert.equal(bundledQuranAyahCount(112), 4);

// The card carries the surah's name and ayah range and no body text. It used to show the text
// whenever it fit 300 characters, which answered a layout question; the caption gate asks
// whether the renderer places every diacritic, and it refused multi-ayah Arabic on 2026-12-15.
const ikhlas = bundledQuranCardText({ surahNameAr: "الإخلاص", ayahCount: 4 });
assert.equal(ikhlas, "سورة الإخلاص، الآيات ١-٤");
assert.doesNotMatch(ikhlas, /قل هو الله أحد/, "the card must not carry the verse body");
const fatiha = bundledQuranCardText({ surahNameAr: "الفاتحة", ayahCount: 7 });
assert.equal(fatiha, "سورة الفاتحة، الآيات ١-٧");

// The credit names the reciter and the licence the audio actually carries, and never the
// source the rights record rejected.
const credit = bundledQuranCaptionCredit();
assert.match(credit, /عاقب عزيز/);
assert.match(credit, /CC0 1\.0/);
assert.doesNotMatch(credit, /Quran Foundation/);
// The text is Tanzil's under CC BY 3.0, which requires attribution; the recitation line alone left
// the text unattributed, and a monetised film rendering it uncredited is a quiet licence breach.
assert.match(credit, /Tanzil/, "the caption must credit Tanzil for the text");
assert.match(credit, /CC BY 3\.0/, "and name the licence the text is used under");
assert.match(credit, /tanzil\.net/, "and where it came from");
assert.equal(BUNDLED_QURAN_RECITER.code, "AaqibAzeez");

// Promo-only FILES are in the store but must never be filmable: a film recites the whole chapter
// and every one of these runs past the automated ceiling, so a filmable entry pointing at one of
// them would be a render that refuses. The rule is per file, which is why Al-Qadr 97 can be
// filmable from its Murattal recording while its Mujawwad take stays here.
const promoOnlyFiles = new Set(PROMO_ONLY_QURAN_AUDIO.map((entry) => entry.file));
for (const entry of PROMO_ONLY_QURAN_AUDIO) {
  const path = `public/${entry.file}`;
  assert.ok(existsSync(path), `promo-only file is missing from the checkout: ${path}`);
}
for (const surah of BUNDLED_QURAN_AUDIO) {
  assert.ok(
    !promoOnlyFiles.has(surah.file),
    `surah ${surah.surahId} is bundled from a promo-only file: ${surah.file}`,
  );
}
// 96 is not filmable yet - its Murattal recording is 126 seconds and not bundled - so the only
// file of it in the store is the promo take, and the chapter must have no audio url. 97 has a
// Murattal recording that fits the ceiling, so the chapter is filmable while its promo take stays
// where it was.
assert.equal(
  bundledQuranAudioUrl(96),
  null,
  "a chapter with only a promo-only file must not be filmable",
);
assert.equal(bundledQuranAudioUrl(97), "bundled-quran://surah/097");
assert.equal(
  promoOnlyQuranFile(97),
  "audio/quran/097-mujawwad.mp3",
  "the promo take stays where it was",
);

console.log("bundled-quran-audio: ok");
