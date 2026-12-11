/**
 * Published YouTube descriptions printed the site link twice, on two separate
 * lines: the queue body already ends with the canonical link and the publisher
 * appended it again. These bodies are verbatim copies of published queue rows.
 */
import assert from "node:assert/strict";
import { withPublicUrl } from "../../src/features/social/services/publish-link";

const SITE = "https://zikrmediaofficial.dpdns.org";

const quranBody = "خَتَمَ ٱللَّهُ عَلَىٰ قُلُوبِهِمْ وَعَلَىٰ…\n\nإذا عاند الإنسان بعدما تبيّن له الحق لم يوفقه الله للهدى؛ فالسلامة في الانقياد للحق.\n\nسورة البقرة — الآية 7\n\nتلاوة: مشاري راشد العفاسي · النص من quran.com\n\n#القرآن_الكريم #تدبر\n\nhttps://zikrmediaofficial.dpdns.org/quran/2/7";
const adhkarBody = "إمتى بتحتاج تفتكر الدعاء ده؟\n\nدعاء الجمعة — دعاء الجمعة بالقبول والتوفيق\n\nدعاء موثق مرتبط بيوم الجمعة من مكتبة ذِكر.\n\nاحفظ الدعاء وارجع إليه وقت الحاجة.\n\n#دعاء #أدعية\n\nالمصدر: https://zikrmediaofficial.dpdns.org/adhkar";

function legacyDescription(body: string, url: string): string {
  return [body ?? "", url].filter(Boolean).join("\n\n");
}

const quranUrl = `${SITE}/quran/2/7`;
const adhkarUrl = `${SITE}/adhkar`;

function countLink(text: string, url: string): number {
  return text.split(url).length - 1;
}

// 1. The defect, on the real body: the link was printed twice.
assert.equal(countLink(legacyDescription(quranBody, quranUrl), quranUrl), 2, "the old composition printed the site link twice");
assert.equal(countLink(legacyDescription(adhkarBody, adhkarUrl), adhkarUrl), 2, "the old composition printed the site link twice for the source line too");

// 2. After the fix: once, and the rest of the description is untouched.
const quranFixed = withPublicUrl(quranBody, quranUrl);
const adhkarFixed = withPublicUrl(adhkarBody, adhkarUrl);
assert.equal(countLink(quranFixed, quranUrl), 1, "the link must print once");
assert.equal(countLink(adhkarFixed, adhkarUrl), 1, "the link must print once");
assert.equal(quranFixed, quranBody.trim(), "an existing link line must not be rewritten");
assert.equal(adhkarFixed, adhkarBody.trim(), "an existing source link must not be rewritten");

// 3. A body without the link still gets it, and a body that only carries a longer
// path (/quran/2/70) is not mistaken for the same page.
assert.equal(withPublicUrl("نص بلا رابط", quranUrl), "نص بلا رابط\n\n" + quranUrl);
// Both directions, because a link on a different path must never count as this
// item's link: 2/70 in the body does not carry 2/7, and 2/7 in the body does not
// carry 2/70.
assert.equal(withPublicUrl(`${SITE}/quran/2/70`, quranUrl), `${SITE}/quran/2/70\n\n${quranUrl}`, "a body holding 2/70 still needs the 2/7 link");
assert.equal(withPublicUrl(`${SITE}/quran/2/7`, `${SITE}/quran/2/70`), `${SITE}/quran/2/7\n\n${SITE}/quran/2/70`, "a body holding 2/7 still needs the 2/70 link");
assert.equal(withPublicUrl("", quranUrl), quranUrl);
assert.equal(withPublicUrl(null, quranUrl), quranUrl);

console.log("--- 2:7 description BEFORE (as published) ---");
console.log(legacyDescription(quranBody, quranUrl));
console.log("--- 2:7 description AFTER (test generation) ---");
console.log(quranFixed);
console.log("--- adhkar description BEFORE ---");
console.log(legacyDescription(adhkarBody, adhkarUrl));
console.log("--- adhkar description AFTER ---");
console.log(adhkarFixed);
console.log("youtube-description-public-link: ok");
