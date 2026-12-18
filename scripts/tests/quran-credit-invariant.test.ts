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

// The order of evidence in the caption: the row's own audio URL beats the pipeline default.
// 24 rows on production carry an audioUrl and no reciterAudioCode, and nothing was reading
// the URL for them.
{
  const { reciterCodeFromAudioUrl } = await import("../../src/features/social/services/quran-credit");
  withBase(undefined, () => {
    assert.equal(
      reciterCodeFromAudioUrl("https://verses.quran.com/AbdulBaset/Murattal/mp3/002012.mp3"),
      "AbdulBasetMurattal",
      "a row whose URL names another reciter must credit that reciter, not the pipeline default",
    );
    assert.equal(reciterCodeFromAudioUrl("https://verses.quran.com/Alafasy/mp3/002012.mp3"), "Alafasy");
    assert.equal(reciterCodeFromAudioUrl(null), null, "no URL falls through to the pipeline reciter");
  });
}

// The caption line itself, not just the name lookup: the credit must change when the reciter
// changes, or a perfectly formed credit would name the wrong man.
{
  const { verseCaptionCredit } = await import("../../src/features/social/services/verse-caption");
  const alafasy = verseCaptionCredit("مشاري راشد العفاسي");
  const abdulBaset = verseCaptionCredit("عبد الباسط عبد الصمد (مرتل)");
  assert.match(alafasy, /Quran Foundation/);
  assert.match(alafasy, /مشاري راشد العفاسي/);
  // The text credit travels with every reciter's line, because the text does not change with the audio.
  assert.match(alafasy, /Tanzil/);
  assert.match(abdulBaset, /Tanzil/);
  assert.match(abdulBaset, /عبد الباسط عبد الصمد/);
  assert.doesNotMatch(abdulBaset, /مشاري راشد العفاسي/);
  assert.notEqual(alafasy, abdulBaset);
  // No name at all still credits the organisation rather than dropping the line.
  assert.match(verseCaptionCredit(null), /Quran Foundation/);
}
