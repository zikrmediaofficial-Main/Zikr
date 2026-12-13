/**
 * The credit for a row with no recorded audio URL, and the invariant it rests on.
 *
 * A Quran row that records no audio URL still has audio: the resolver only accepts a URL that
 * is canonical for the pipeline's per-ayah CDN base, so the reciter on that recording is the
 * one the base names. The credit may rely on that - but only while both sides read the same
 * catalogue entry. These cases hold that: widen the base and the credit must follow it, and a
 * base that is not a verified reciter must fail rather than name the last one it knew.
 */
import assert from "node:assert/strict";
import {
  QURAN_PIPELINE_AUDIO_BASE_URL_DEFAULT,
  quranPipelineAudioBaseUrl,
  quranPipelineAudioReciter,
  quranPipelineReciterNameAr,
} from "../../src/features/videos/services/quran-reciter";

const original = process.env.QURAN_AYAH_AUDIO_BASE_URL;
function withBase(value: string | undefined, run: () => void) {
  if (value === undefined) delete process.env.QURAN_AYAH_AUDIO_BASE_URL;
  else process.env.QURAN_AYAH_AUDIO_BASE_URL = value;
  try { run(); } finally {
    if (original === undefined) delete process.env.QURAN_AYAH_AUDIO_BASE_URL;
    else process.env.QURAN_AYAH_AUDIO_BASE_URL = original;
  }
}

// The default base is the one the catalogue lists, and the credit names that reciter.
withBase(undefined, () => {
  assert.equal(quranPipelineAudioBaseUrl(), QURAN_PIPELINE_AUDIO_BASE_URL_DEFAULT);
  assert.equal(quranPipelineAudioReciter()?.code, "Alafasy");
  assert.equal(quranPipelineReciterNameAr(), "مشاري راشد العفاسي");
});

// Widen the resolver to another catalogue reciter: the credit must follow it, not stay Alafasy.
withBase("https://verses.quran.com/AbdulBaset/Murattal/mp3", () => {
  assert.equal(quranPipelineAudioReciter()?.code, "AbdulBasetMurattal");
  assert.equal(quranPipelineReciterNameAr(), "عبد الباسط عبد الصمد (مرتل)");
  assert.notEqual(quranPipelineReciterNameAr(), "مشاري راشد العفاسي");
});

// A base outside the verified catalogue must fail loudly: naming nobody is a missing credit,
// naming the wrong man is a false one.
withBase("https://example.invalid/SomeOtherReciter/mp3", () => {
  assert.equal(quranPipelineAudioReciter(), null);
  assert.throws(() => quranPipelineReciterNameAr(), /not a verified catalogue reciter/);
});

// Trailing slashes are the same base, not a different reciter.
withBase("https://verses.quran.com/Alafasy/mp3/", () => {
  assert.equal(quranPipelineAudioReciter()?.code, "Alafasy");
});

console.log("quran-credit-invariant: all cases pass");
