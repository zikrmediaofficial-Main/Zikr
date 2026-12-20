import assert from "node:assert/strict";
import {
  APP_DOWNLOAD_PATH,
  APP_DOWNLOAD_SENTENCE_AR,
  AFFILIATE_URL,
  descriptionRewriteRefusal,
  ensureAppSentence,
  rewritePublishedDescription,
  stripAffiliateBlock,
} from "../../src/features/social/services/published-description-rewrite";

/**
 * The fixtures are the descriptions as they were read live from the channel on 2026-12-20, not
 * paraphrases of them, so the test fails if the rule stops matching the text that actually shipped.
 */

// 5pob7O7rLnU, published 2026-11-09: the full affiliate block at the end of the body.
const WITH_AFFILIATE_BLOCK = [
  "لا تمرّ على الذكر بسرعة.",
  "",
  "الذكر الصحيح بلا مبالغات",
  "",
  "فيديو آلي لذكر مأثور مع المصدر والدرجة المسجلة في مكتبة ذِكر.",
  "",
  "اجعل الذكر جزءًا ثابتًا من يومك.",
  "",
  "#أذكار #ذكر",
  "",
  "المصدر: https://sunnah.com/riyadussalihin/15",
  "",
  "https://zikrmediaofficial.dpdns.org/adhkar",
  "",
  "رابط إعلاني خارجي — قد يفتح عروضًا أو صفحات لدى جهات أخرى:",
  "#رابط_إعلاني #عروض_خارجية",
  AFFILIATE_URL,
  "",
].join("\n");

// NfFwAfFVSNI, published 2026-12-19: no block, no app line.
const WITHOUT_BLOCK = [
  "اختار وقت ثابت وخلّي الذكر عادة.",
  "",
  "بسم الله الذي لا يضر مع اسمه شيء",
  "",
  "فيديو آلي لذكر مأثور مع المصدر والدرجة المسجلة في مكتبة ذِكر.",
  "",
  "اجعل الذكر جزءًا ثابتًا من يومك.",
  "",
  "#أذكار #ذكر",
  "",
  "المصدر: https://sunnah.com/hisn:86",
  "",
  "https://zikrmediaofficial.dpdns.org/adhkar",
  "",
].join("\n");

// MXdt6RoKm20, published 2026-12-19: already carries the app line in the published wording.
const WITH_APP_LINE = [
  "تقدر تلاقي دقيقة هدوء وسط اليوم؟",
  "",
  "دقيقة هدوء وسط يومك",
  "",
  APP_DOWNLOAD_SENTENCE_AR,
  "",
  "#قرآن",
  "",
].join("\n");

const stripped = stripAffiliateBlock(WITH_AFFILIATE_BLOCK);
assert.equal(stripped.removed, true, "the block must be recognised");
assert.ok(!stripped.text.includes(AFFILIATE_URL), "the shortener URL must be gone");
assert.ok(!stripped.text.includes("رابط إعلاني"), "the disclosure line must be gone");
assert.ok(!stripped.text.includes("#رابط_إعلاني") && !stripped.text.includes("#عروض_خارجية"), "the block hashtags must be gone");
assert.ok(stripped.text.endsWith("https://zikrmediaofficial.dpdns.org/adhkar"), "the body must end at its own last line");
assert.ok(stripped.text.includes("المصدر: https://sunnah.com/riyadussalihin/15"), "the source line must survive");
assert.ok(!stripped.text.endsWith("\n"), "the cut must not leave a trailing newline");

const rewritten = rewritePublishedDescription(WITH_AFFILIATE_BLOCK);
assert.equal(rewritten.removedAffiliate, true);
assert.equal(rewritten.addedApp, true);
assert.ok(rewritten.next.includes(APP_DOWNLOAD_SENTENCE_AR), "the app line must be appended");
assert.ok(rewritten.next.indexOf(APP_DOWNLOAD_SENTENCE_AR) > rewritten.next.indexOf("zikrmediaofficial.dpdns.org/adhkar"),
  "the app line goes at the end, after the body's own link");
assert.equal(descriptionRewriteRefusal(rewritten.next), null, "the rewritten body must be writable");

// Idempotent: running the rule on its own output changes nothing. This is what makes a second
// run of the job safe, and what stops a body collecting two app lines.
const twice = rewritePublishedDescription(rewritten.next);
assert.equal(twice.next, rewritten.next, "a second pass must be a no-op");
assert.equal(twice.removedAffiliate, false);
assert.equal(twice.addedApp, false);

// A body with no block keeps every word and gains only the app line.
const plain = rewritePublishedDescription(WITHOUT_BLOCK);
assert.equal(plain.removedAffiliate, false);
assert.equal(plain.addedApp, true);
assert.ok(plain.next.startsWith("اختار وقت ثابت"), "the first line must be unchanged");
assert.ok(plain.next.includes("فيديو آلي لذكر مأثور"), "the rest of the body must be untouched");
assert.equal(plain.next.replace(APP_DOWNLOAD_SENTENCE_AR, "").trim(), WITHOUT_BLOCK.trim(),
  "the only difference must be the app line");

// A body that already carries the app line is left exactly as it stands.
const already = rewritePublishedDescription(WITH_APP_LINE);
assert.equal(already.next, WITH_APP_LINE);
assert.equal(already.addedApp, false);
assert.equal(ensureAppSentence(WITH_APP_LINE), WITH_APP_LINE, "the app line must never be added twice");

// A block followed by real text loses the block and keeps the text: the cut is the contiguous
// run, not everything after the label.
const midDocument = ["المقدمة", "", "رابط إعلاني خارجي — قد يفتح عروضًا أو صفحات لدى جهات أخرى:", "#رابط_إعلاني #عروض_خارجية", AFFILIATE_URL, "", "خاتمة"].join("\n");
const cut = stripAffiliateBlock(midDocument);
assert.equal(cut.text, ["المقدمة", "", "خاتمة"].join("\n"), "text after the block must survive the cut");

// A label with no URL is still a block, and removing it must not throw.
const labelOnly = ["المقدمة", "", "رابط إعلاني خارجي — قد يفتح عروضًا أو صفحات لدى جهات أخرى:"].join("\n");
assert.equal(stripAffiliateBlock(labelOnly).text, "المقدمة");

// A body with neither the block nor the app line, and nothing else, still gets a writable result.
assert.equal(ensureAppSentence(""), APP_DOWNLOAD_SENTENCE_AR);
assert.ok(APP_DOWNLOAD_SENTENCE_AR.includes(APP_DOWNLOAD_PATH), "the app line must carry the app route");

// The refusals exist so a damaged rewrite is never written.
assert.equal(descriptionRewriteRefusal(""), "the rewrite would leave the description empty");
assert.ok(descriptionRewriteRefusal("x".repeat(5001)), "a body over the platform limit must be refused");
assert.equal(descriptionRewriteRefusal("x".repeat(5000)), null, "exactly at the limit is allowed");

console.log("published-description-rewrite: ok");
