import assert from "node:assert/strict";
import { extractQuotes, isHadithAttribution, isQuoteVerificationEnabled, normalizeArabicForMatch, quoteInCorpusWindow, quoteProbeWords, quoteVerificationProblem } from "../../src/features/editorial/quote-verification";

const ayah2 = "ٱلْحَمْدُ لِلَّهِ رَبِّ ٱلْعَٰلَمِينَ";
const text = "قال تعالى ﴿الحمد لله رب العالمين﴾ وقال النبي «إنما الأعمال بالنيات» والله أعلم ﴿كلمة﴾";
const quotes = extractQuotes(text);
assert.equal(quotes.length, 2, "single-word spans are ignored");
assert.equal(quotes[0].kind, "quran");
assert.equal(quotes[1].kind, "hadith");
assert.equal(normalizeArabicForMatch("إِنَّمَا ٱلأَعْمَالُ"), normalizeArabicForMatch("انما الاعمال"));
assert.deepEqual(quoteProbeWords(quotes[0]), ["لله", "رب"]);
assert.equal(quoteInCorpusWindow(quotes[0], [ayah2]), true, "standard spelling matches Uthmani spelling");
assert.equal(quoteInCorpusWindow({ ...quotes[0], normalized: normalizeArabicForMatch("الحمد لله رب") }, [ayah2]), true);
assert.equal(quoteInCorpusWindow({ ...quotes[0], normalized: normalizeArabicForMatch("الحمد لله رب الناس") }, [ayah2]), false, "altered word is rejected");
assert.equal(quoteVerificationProblem([], 0), null);
assert.match(quoteVerificationProblem([{ quote: quotes[1], verified: false }], 2) ?? "", /حديثي/);
assert.match(quoteVerificationProblem([], 99) ?? "", /كبير/);
assert.equal(isQuoteVerificationEnabled({}), false);
assert.equal(isQuoteVerificationEnabled({ SOURCE_TEXT_CHECK_ENABLED: "true" }), true);
/**
 * 2026-12-10: a guillemet span is a citation only when the text presents it as one. The gate
 * must still catch a misquoted hadith, and must not block an honest degree line.
 */
const degreeLine = "ثم قرأ تحته: «الدرجة والمخرّج: ضعيف جدًا — الألباني · ضعيف — شعيب الأرناؤوط». قال سِراج: يعني لا نبني عليه عملًا؟";
assert.equal(extractQuotes(degreeLine).length, 0, "a degree line in guillemets is not a citation");

const commentator = "وقال أبو داود عقبه: «العتيرة منسوخة، هذا خبر منسوخ». ثم أتم الحديث";
assert.equal(extractQuotes(commentator).length, 0, "the collector's own comment is not a hadith quote");

const bookTitle = "وأفرد ابن حجر في «تبيين العجب بما ورد في فضل رجب» بجمع ما ورد";
assert.equal(extractQuotes(bookTitle).length, 0, "a book title in guillemets is not a citation");

const citedHadith = "كما في حديث أبي بكرة رضي الله عنه عند أبي داود (١٩٤٧): «السنة اثنا عشر شهرًا، منها أربعة حرم»، ثم سمّاها";
const cited = extractQuotes(citedHadith);
assert.equal(cited.length, 1, "a hadith named with its collection is a citation");
assert.equal(cited[0].kind, "hadith");

const prophetic = "روى أبو داود عن مخنف بن سليم أنه كان واقفًا مع النبي ﷺ بعرفات فسمعه يقول: «يا أيها الناس، إن على كل أهل بيت في كل عام أضحية وعتيرة»";
assert.equal(extractQuotes(prophetic).length, 1, "the Prophet's own words are a citation");

const misquote = "قال رسول الله ﷺ: «إنما الأعمال بالنية الصالحة والقصد»";
const wrong = extractQuotes(misquote);
assert.equal(wrong.length, 1, "a misquote is still extracted so the gate can reject it");
assert.equal(quoteInCorpusWindow(wrong[0], ["إنما الأعمال بالنيات وإنما لكل امرئ ما نوى"]), false, "the gate still rejects altered words");

assert.equal(isHadithAttribution("قال النبي ﷺ:"), true);
assert.equal(isHadithAttribution("قال النب\u08E3ي:"), true, "Extended-A marks do not hide attribution");
assert.equal(isHadithAttribution("ثم قرأ تحته:"), false);

console.log("quote-verification tests passed");
