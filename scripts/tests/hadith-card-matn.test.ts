import assert from "node:assert/strict";
import { stripIsnadFromHadithText, hadithTextOpensWithChain } from "../../src/features/videos/services/hadith-matn";
import { preferMatnHadithRows } from "../../src/features/videos/services/video-sources";

/**
 * The matn stripper, against the six texts that actually shipped.
 *
 * These are the card texts of the six completed hadith requests in production on 2026-12-17, not
 * invented examples. Three can be shortened with confidence and three cannot, and the three that
 * cannot are asserted as declines: the function must leave a chain alone rather than guess at a
 * boundary, because a card that draws half a chain, or loses the opening of the story, is worse than
 * a card with an isnad on it.
 */

const SHIPPED: Array<{ id: string; text: string }> = [
  { id: "2dc14bf0-6329-4567-8108-51ca95cfcc1b", text: "حدثنا  حسن بن موسى  وحسين بن محمد  قالا حدثنا  شيبان  عن  يحيى  عن  أبي سلمة  عن  أبي هريرة  أن  عمر بن الخطاب  رضي الله عنه  بينا هو يخطب يوم الجمعة إذ جاء  رجل  فقال  عمر  لم تحتبسون عن الصلاة فقال الرجل ما هو إلا أن سمعت النداء فتوضأت فقال أيضا أولم تسمعوا أن رسول الله  صلى الله عليه وسلم  يقول  إذا  راح  أحدكم إلى الجمعة فليغتسل" },
  { id: "4d00df34-3677-4091-9fde-a1c63c519205", text: "‏ ‏وَقَالَ ‏ ‏عَلِيٌّ ‏ ‏حَدِّثُوا النَّاسَ بِمَا يَعْرِفُونَ أَتُحِبُّونَ أَنْ يُكَذَّبَ اللَّهُ وَرَسُولُهُ ‏ ‏حَدَّثَنَا ‏ ‏عُبَيْدُ اللَّهِ بْنُ مُوسَى ‏ ‏عَنْ ‏ ‏مَعْرُوفِ بْنِ خَرَّبُوذٍ ‏ ‏عَنْ ‏ ‏أَبِي الطُّفَيْلِ ‏ ‏عَنْ ‏ ‏عَلِيٍّ ‏ ‏بِذَلِكَ ‏" },
  { id: "7f1ac35e-09af-4149-87b1-885313cd68b2", text: "‏ ‏حَدَّثَنَا ‏ ‏أَبُو بَكْرِ بْنُ أَبِي شَيْبَةَ ‏ ‏حَدَّثَنَا ‏ ‏عَبْدُ اللَّهِ بْنُ نُمَيْرٍ ‏ ‏وَأَبُو أُسَامَةَ ‏ ‏عَنْ ‏ ‏إِسْمَعِيلَ بْنِ أَبِي خَالِدٍ ‏ ‏عَنْ ‏ ‏قَيْسٍ ‏ ‏عَنْ ‏ ‏جَرِيرٍ ‏ ‏قَالَ ‏ ‏بَايَعْتُ رَسُولَ اللَّهِ ‏ ‏صَلَّى اللَّهُ عَلَيْهِ وَسَلَّمَ ‏ ‏عَلَى إِقَامِ الصَّلَاةِ وَإِيتَاءِ الزَّكَاةِ وَالنُّصْحِ لِكُلِّ مُسْلِمٍ ‏" },
  { id: "5b34a90e-86b4-4ff1-97f6-ccfa99268055", text: "‏ ‏و حَدَّثَنَا ‏ ‏أَبُو بَكْرِ بْنُ أَبِي شَيْبَةَ ‏ ‏حَدَّثَنَا ‏ ‏أَبُو دَاوُدَ الطَّيَالِسِيُّ ‏ ‏عَنْ ‏ ‏شُعْبَةَ ‏ ‏عَنْ ‏ ‏سِمَاكٍ ‏ ‏عَنْ ‏ ‏جَابِرِ بْنِ سَمُرَةَ ‏ ‏أَنَّ النَّبِيَّ ‏ ‏صَلَّى اللَّهُ عَلَيْهِ وَسَلَّمَ ‏ ‏كَانَ ‏ ‏يَقْرَأُ فِي الظُّهْرِ ‏ ‏بِسَبِّحِ اسْمَ رَبِّكَ الْأَعْلَى ‏ ‏وَفِي الصُّبْحِ بِأَطْوَلَ مِنْ ذَلِكَ ‏" },
  { id: "293dd491-b0f2-425e-819b-7f3f11d14d60", text: "وَحَدَّثَنَاهُ أَبُو كُرَيْبٍ، حَدَّثَنَا ابْنُ نُمَيْرٍ، حَدَّثَنَا هِشَامٌ، بِهَذَا الإِسْنَادِ ‏.‏" },
  { id: "393e3278-084b-40b2-a05b-82f5a12a24c0", text: "‏ ‏حَدَّثَنَا ‏ ‏إِبْرَاهِيمُ بْنُ مُوسَى ‏ ‏حَدَّثَنَا ‏ ‏وَكِيعٌ ‏ ‏حَدَّثَنَا ‏ ‏ابْنُ أَبِي ذِئْبٍ ‏ ‏عَنْ ‏ ‏قَارِظٍ ‏ ‏عَنْ ‏ ‏أَبِي غَطَفَانَ ‏ ‏عَنْ ‏ ‏ابْنِ عَبَّاسٍ ‏ ‏قَالَ ‏ ‏قَالَ رَسُولُ اللَّهِ ‏ ‏صَلَّى اللَّهُ عَلَيْهِ وَسَلَّمَ ‏ ‏اسْتَنْثِرُوا ‏ ‏مَرَّتَيْنِ ‏ ‏بَالِغَتَيْنِ ‏ ‏أَوْ ثَلَاثًا ‏" },
  { id: "c0cc028d-4fe3-483b-8ea7-bbaf20525a5f", text: "حدثنا  حسن بن موسى  وحسين بن محمد  قالا حدثنا  شيبان  عن  يحيى  عن  أبي سلمة  عن  أبي هريرة  أن  عمر بن الخطاب  رضي الله عنه  بينا هو يخطب يوم الجمعة إذ جاء  رجل  فقال  عمر  لم تحتبسون عن الصلاة فقال الرجل ما هو إلا أن سمعت النداء فتوضأت فقال أيضا أولم تسمعوا أن رسول الله  صلى الله عليه وسلم  يقول  إذا  راح  أحدكم إلى الجمعة فليغتسل" },
];

/** The matn each strippable row must draw, and a phrase it must contain. */
const STRIPPED: Array<{ id: string; matn: string; phrase: string }> = [
  { id: "393e3278-084b-40b2-a05b-82f5a12a24c0", matn: "قَالَ رَسُولُ اللَّهِ ‏ ‏صَلَّى اللَّهُ عَلَيْهِ وَسَلَّمَ ‏ ‏اسْتَنْثِرُوا ‏ ‏مَرَّتَيْنِ ‏ ‏بَالِغَتَيْنِ ‏ ‏أَوْ ثَلَاثًا ‏", phrase: "استنثروا" },
  { id: "5b34a90e-86b4-4ff1-97f6-ccfa99268055", matn: "‏ ‏أَنَّ النَّبِيَّ ‏ ‏صَلَّى اللَّهُ عَلَيْهِ وَسَلَّمَ ‏ ‏كَانَ ‏ ‏يَقْرَأُ فِي الظُّهْرِ ‏ ‏بِسَبِّحِ اسْمَ رَبِّكَ الْأَعْلَى ‏ ‏وَفِي الصُّبْحِ بِأَطْوَلَ مِنْ ذَلِكَ ‏", phrase: "يقرأ في الظهر" },
  { id: "7f1ac35e-09af-4149-87b1-885313cd68b2", matn: "‏ ‏قَالَ ‏ ‏بَايَعْتُ رَسُولَ اللَّهِ ‏ ‏صَلَّى اللَّهُ عَلَيْهِ وَسَلَّمَ ‏ ‏عَلَى إِقَامِ الصَّلَاةِ وَإِيتَاءِ الزَّكَاةِ وَالنُّصْحِ لِكُلِّ مُسْلِمٍ ‏", phrase: "بايعت رسول" },
];

/** Rows the stripper must leave exactly as they are, and say why. */
const DECLINED = [
  "2dc14bf0-6329-4567-8108-51ca95cfcc1b", // the matn is Umar's own narration; a boundary would cut its opening
  "c0cc028d-4fe3-483b-8ea7-bbaf20525a5f", // the same report, from the second request
  "4d00df34-3677-4091-9fde-a1c63c519205", // the matn comes first and the chain follows it
  "293dd491-b0f2-425e-819b-7f3f11d14d60", // a cross-reference: there is no matn to keep
];

function textOf(id: string): string {
  const row = SHIPPED.find((entry) => entry.id === id);
  assert.ok(row, `missing shipped text for ${id}`);
  return row.text;
}

function main() {
  for (const { id, matn, phrase } of STRIPPED) {
    const result = stripIsnadFromHadithText(textOf(id));
    assert.equal(result.stripped, true, `${id} must be stripped`);
    assert.equal(result.text, matn, `${id} must draw exactly its matn`);
    const bare = (value: string) => value.replace(/[\u064B-\u0652]/gu, "");
    assert.ok(bare(result.text).includes(bare(phrase)), `${id} must still carry the hadith itself`);
    assert.ok(!/حَدَّثَنَا|أَخْبَرَنَا|حَدَّثَنِي/u.test(result.text), `${id} still carries chain verbs`);
    assert.ok(result.text.length >= 25, `${id} must not be cut to a fragment`);
  }

  for (const id of DECLINED) {
    const original = textOf(id);
    const result = stripIsnadFromHadithText(original);
    assert.equal(result.stripped, false, `${id} must decline`);
    assert.equal(result.text, original, `${id} must come back unchanged`);
    assert.ok(result.reason.length > 0, `${id} must say why it declined`);
  }

  assert.equal(hadithTextOpensWithChain(textOf("393e3278-084b-40b2-a05b-82f5a12a24c0")), true);
  assert.equal(hadithTextOpensWithChain(textOf("5b34a90e-86b4-4ff1-97f6-ccfa99268055")), true);
  assert.equal(hadithTextOpensWithChain(textOf("4d00df34-3677-4091-9fde-a1c63c519205")), false, "its matn comes first");
  assert.equal(hadithTextOpensWithChain("مَنْ صَلَّى عَلَيَّ صَلَاةً صَلَّى اللَّهُ عَلَيْهِ بِهَا عَشْرًا"), false);

  // The picker's ordering: matn rows first, strippable chain rows second, and a chain row that
  // cannot be stripped is dropped rather than offered with its chain on the card.
  const candidates = SHIPPED.map((row) => ({ text_ar: row.text, id: row.id }));
  const { preferred, strippable, dropped } = preferMatnHadithRows(candidates);
  assert.equal(preferred.length, 1, "the row whose matn comes first is preferred");
  assert.equal(preferred[0].id, "4d00df34-3677-4091-9fde-a1c63c519205");
  assert.equal(strippable.length, 3, "three chain rows can be shortened");
  assert.deepEqual(strippable.map((row) => row.id).sort(), STRIPPED.map((row) => row.id).sort());
  assert.equal(dropped, 3, "three chain rows are dropped, none shipped with a chain");

  console.log("Hadith card matn contract passed.");
}

main();