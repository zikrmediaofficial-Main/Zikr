import assert from "node:assert/strict";
import { hadithTextCarriesMatn } from "../../src/features/videos/services/video-sources";

/**
 * The picker must not offer a card a hadith whose text is a cross-reference.
 *
 * 293dd491 rendered from 23acf44d and produced a card carrying nothing but an isnad: the row's
 * matn is the hadith before it. The picker's filters were text non-empty, at most 360 characters,
 * and graded - none of which asks whether the text says anything.
 */
const CHAIN_ONLY = [
  "وَحَدَّثَنَاهُ أَبُو كُرَيْبٍ، حَدَّثَنَا ابْنُ نُمَيْرٍ، حَدَّثَنَا هِشَامٌ، بِهَذَا الإِسْنَادِ ‏.‏",
  "حدثناه أبو كريب، حدثنا ابن نمير، حدثنا هشام، بهذا الإسناد",
  "بِمِثْلِهِ",
  "نَحْوَهُ",
  "وَبِإِسْنَادِهِ نَحْوَهُ",
];

const WITH_MATN = [
  "مَنْ صَلَّى عَلَيَّ صَلَاةً صَلَّى اللَّهُ عَلَيْهِ بِهَا عَشْرًا",
  "بُنِيَ الإِسْلَامُ عَلَى خَمْسٍ: شَهَادَةِ أَنْ لَا إِلَهَ إِلَّا اللَّهُ، وَإِقَامِ الصَّلَاةِ، وَإِيتَاءِ الزَّكَاةِ، وَصَوْمِ رَمَضَانَ، وَحَجِّ الْبَيْتِ",
  "الْمُسْلِمُ مَنْ سَلِمَ الْمُسْلِمُونَ مِنْ لِسَانِهِ وَيَدِهِ",
];

async function main() {
  for (const text of CHAIN_ONLY) {
    assert.equal(hadithTextCarriesMatn(text), false, `cross-reference must be refused: ${text.slice(0, 40)}`);
  }
  for (const text of WITH_MATN) {
    assert.equal(hadithTextCarriesMatn(text), true, `a hadith with a matn must be offered: ${text.slice(0, 40)}`);
  }
  assert.equal(hadithTextCarriesMatn(""), false, "empty text carries no matn");
  assert.equal(hadithTextCarriesMatn("   "), false, "whitespace carries no matn");
  console.log("Hadith picker matn contract passed.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
