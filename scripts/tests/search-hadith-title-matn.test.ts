import assert from "node:assert/strict";
import { hadithSearchTitle, mapPublicSearchRows } from "../../src/features/search/public-search-results";

/**
 * A hadith search result must show the hadith, not its chain of narrators.
 *
 * The RPC's title is the first characters of the row's text, and for most of the corpus that is the
 * isnad: measured on production 2026-12-17, every one of twenty queries returned hadith titles
 * beginning «حَدَّثَنَا …» or «أَخْبَرَنَا …». Same rule as the video card: strip when the boundary is
 * visible, leave the text alone when it is not.
 */

const WITH_ISNAD =
  "‏ ‏حَدَّثَنَا ‏ ‏إِبْرَاهِيمُ بْنُ مُوسَى ‏ ‏حَدَّثَنَا ‏ ‏وَكِيعٌ ‏ ‏حَدَّثَنَا ‏ ‏ابْنُ أَبِي ذِئْبٍ ‏ ‏عَنْ ‏ ‏قَارِظٍ ‏ ‏عَنْ ‏ ‏أَبِي غَطَفَانَ ‏ ‏عَنْ ‏ ‏ابْنِ عَبَّاسٍ ‏ ‏قَالَ ‏ ‏قَالَ رَسُولُ اللَّهِ ‏ ‏صَلَّى اللَّهُ عَلَيْهِ وَسَلَّمَ ‏ ‏اسْتَنْثِرُوا ‏ ‏مَرَّتَيْنِ ‏ ‏بَالِغَتَيْنِ ‏ ‏أَوْ ثَلَاثًا ‏";
/** A chain the stripper cannot cut with confidence: the matn opens with a Companion's name. */
const CHAIN_ONLY_PREFIX =
  "حدثنا  حسن بن موسى  وحسين بن محمد  قالا حدثنا  شيبان  عن  يحيى  عن  أبي سلمة  عن  أبي هريرة  أن  عمر بن الخطاب";

function row(type: string, title: string) {
  return { id: "x", type, label_ar: "حديث", title, subtitle: "s", href: "/hadith/muslim/1" };
}

async function main() {
  const stripped = hadithSearchTitle(WITH_ISNAD);
  assert.ok(!/حَدَّثَنَا|أَخْبَرَنَا/u.test(stripped), "the chain is gone from the title");
  assert.ok(stripped.includes("اسْتَنْثِرُوا"), "the hadith itself is in the title");

  // A chain the stripper declines is shown as it is, not cut.
  const declined = hadithSearchTitle(CHAIN_ONLY_PREFIX);
  assert.equal(declined, CHAIN_ONLY_PREFIX, "a decline leaves the text alone");

  // The title stays a preview.
  const long = hadithSearchTitle("قال رسول الله صلى الله عليه وسلم " + "كلمة ".repeat(80));
  assert.ok(long.length <= 121, "a long matn is cut to the preview length");
  assert.ok(long.endsWith("…"), "and says so");

  // Non-hadith rows are untouched.
  const mapped = mapPublicSearchRows([
    row("hadith", WITH_ISNAD),
    row("article", "حَدَّثَنَا محمود بن غيلان — مقال"),
  ]);
  assert.equal(mapped.length, 2);
  assert.ok(!/حَدَّثَنَا/u.test(mapped[0].title), "the hadith row is stripped");
  assert.ok(mapped[1].title.startsWith("حَدَّثَنَا"), "an article title is not a hadith and is left alone");

  console.log("Search hadith title contract passed.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
