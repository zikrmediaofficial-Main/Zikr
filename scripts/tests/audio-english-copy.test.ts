import assert from "node:assert/strict";
import { CURATED_AUDIO_LIBRARY, curatedAudioText } from "../../src/lib/audio/curated-library";
import { EID_TAKBEERAT, FAJR_ADHAN } from "../../src/lib/audio/bundled-library";

/**
 * The English page is the same assets, so every asset carries English copy, and the copy is
 * written rather than the Arabic reused. Same contract as the seerah records and the radio
 * stations: a required field, a test that fails on missing or still-Arabic English, and no
 * count that a placeholder can satisfy.
 */
const ARABIC_TEXT = /[\u0600-\u06FF]/;

assert.ok(CURATED_AUDIO_LIBRARY.length >= 20, "the curated library must keep its real assets");

const englishTitles = new Set<string>();
for (const asset of CURATED_AUDIO_LIBRARY) {
  const text = curatedAudioText(asset, "en");
  assert.ok(text.title.trim().length > 3, `${asset.key} needs an English title`);
  assert.ok(!ARABIC_TEXT.test(text.title), `${asset.key} English title still carries Arabic`);
  assert.ok(text.description.trim().length > 20, `${asset.key} needs a real English description`);
  assert.ok(!ARABIC_TEXT.test(text.description), `${asset.key} English description still carries Arabic`);
  if (asset.licenseEn) {
    assert.ok(!ARABIC_TEXT.test(asset.licenseEn), `${asset.key} English licence still carries Arabic`);
  }
  // The Arabic side must still be there: this is a second copy, not a replacement.
  const arabic = curatedAudioText(asset, "ar");
  assert.ok(arabic.title.trim().length > 3, `${asset.key} lost its Arabic title`);
  englishTitles.add(text.title);
}
assert.equal(
  englishTitles.size,
  CURATED_AUDIO_LIBRARY.length,
  "two assets share one English title, so it is filler rather than a title",
);

for (const asset of [FAJR_ADHAN, EID_TAKBEERAT]) {
  assert.ok(asset.titleEn.trim().length > 3, `${asset.key} needs an English title`);
  assert.ok(!ARABIC_TEXT.test(asset.titleEn), `${asset.key} English title still carries Arabic`);
  assert.ok(asset.descriptionEn.trim().length > 20, `${asset.key} needs a real English description`);
  assert.ok(!ARABIC_TEXT.test(asset.descriptionEn), `${asset.key} English description still carries Arabic`);
}

console.log("audio English copy: ok");
