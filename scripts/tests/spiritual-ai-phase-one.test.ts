import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { answerFromLibrary, factualSummary, foundSourceCopy, lookupIntent, sourceConfidence, verifiedBackbitingCard, verifiedOutsideLink, verifiedVerseCard, type SourceCard } from '../../src/features/spiritual-ai/services/phase-one';
import { isCrisisMessage } from '../../src/features/spiritual-ai/services/policy';

for (const [question, kind, key] of [
  ['اعرض لي آية الكرسي', 'ayah', '2:255'],
  ['Quran ٢:٢٥٥', 'ayah', '2:255'],
  ['ممكن آية عن الصبر؟', 'ayah', '2:153'],
  ['أحب دعاء يساعدني في المذاكرة', 'ayah', '20:114'],
  ["ممكن دعاء للمذاكرة؟", "ayah", "20:114"],
  ['Can you show me a supplication for learning?', 'ayah', '20:114'],
  ['أريد أذكار الصباح', 'dhikr', 'morning'],
  ['Show me a morning remembrance', 'dhikr', 'morning'],
  ['What is the story of Prophet Joseph?', 'story', 'story-of-yusuf'],
  ['ممكن تحكي قصة يوسف؟', 'story', 'story-of-yusuf'],
  ['ما قصة غزوة بدر وما أهم دروسها؟', 'story', 'battle-of-badr'],
  ['أشعر بالحزن', 'ayah', '13:28'],
  ['I feel sad and low these days', 'ayah', '13:28'],
  ['تعليم مخارج الحروف', 'lesson', 'makharij'],
  ['Where should I start learning tajweed?', 'lesson', 'makharij'],
  ['How do I pronounce qalqalah?', 'lesson', 'qalqalah'],
  ['ما معنى الغيبة؟', 'hadith', 'muslim:2589'],
  ['What is backbiting?', 'hadith', 'muslim:2589'],
] as const) test(question, () => {
  const found = lookupIntent(question);
  assert.equal(found?.kind, kind);
  assert.equal(found?.key, key);
});

for (const question of ['Quran 999:999', 'Quran 2:999', 'What is the price of gold?', 'Muslim 123456', 'Muslim 2589: "I made it up"', 'Tell me the story of the first Battle of Badr', 'غزوة بدر الأولى']) {
  test(`unsupported or mismatched: ${question}`, () => assert.equal(lookupIntent(question), null));
}

// Free text a person types, not the chip's wording. A covered question that only
// matches its chip is a demo: this list is the sentence beside the button.
for (const [question, kind, key] of [
  ['ما هي آية الكرسي وأين توجد؟', 'ayah', '2:255'],
  ['آية الكرسي', 'ayah', '2:255'],
  ['ايه هي ايه الكرسي', 'ayah', '2:255'],
  ['اين اجد ايه الكرسي في المصحف', 'ayah', '2:255'],
  ['What is Ayatul Kursi and where is it?', 'ayah', '2:255'],
  ['عايز أعرف الغيبة', 'hadith', 'muslim:2589'],
  ['أنا حزين ومضايق ومش عارف أعمل إيه', 'ayah', '13:28'],
  ['أريد أن أتوب، كيف أبدأ؟', 'ayah', '39:53'],
] as const) test(`free text: ${question}`, () => {
  const found = lookupIntent(question);
  assert.equal(found?.kind, kind);
  assert.equal(found?.key, key);
});

// A different verse question must not be answered with آية الكرسي.
assert.equal(lookupIntent('ممكن آية عن الصبر؟')?.key, '2:153');

// The confidence label reports the source, not the assistant's mood.
test('confidence follows the source behind the answer', () => {
  assert.equal(sourceConfidence('primary'), 'high');
  assert.equal(sourceConfidence('site'), 'medium');
  assert.equal(sourceConfidence(undefined), 'low');
});

// The sentence beside the label has to agree with it, or the label is decoration.
test('the answer sentence agrees with the confidence label', () => {
  assert.equal(foundSourceCopy('ar', 'primary'), 'هذا مصدر مطابق من مكتبة ZIKR. افتح المرجع للاطلاع على النص في سياقه.');
  assert.match(foundSourceCopy('ar', 'site'), /وليس نصًّا أصليًّا محقًّقًا/);
  assert.doesNotMatch(foundSourceCopy('ar', 'site'), /^هذا مصدر مطابق/);
  assert.match(foundSourceCopy('en', 'site'), /not a checked primary text/);
  assert.match(foundSourceCopy('en', 'primary'), /found this source/);
});

// الخلاصة is a summary of this verse, not a sentence that fits every verse.
test('the factual summary names the verse and opens with its text', () => {
  const kursi: SourceCard = { kind: 'quran', authority: 'primary', label: 'القرآن الكريم', reference: '2:255',
    source: 'ٱللَّهُ لَآ إِلَٰهَ إِلَّا هُوَ ٱلْحَىُّ ٱلْقَيُّومُ ۚ لَا تَأْخُذُهُۥ سِنَةٌ وَلَا نَوْمٌ ۚ لَّهُۥ مَا فِى ٱلسَّمَٰوَٰتِ', language: 'ar', url: '/quran/2/255' };
  const ar = factualSummary(kursi, 'ar', 'البقرة', 'آية الكرسي');
  assert.match(ar, /آية الكرسي هي الآية 255 من سورة البقرة/);
  assert.match(ar, /«ٱللَّهُ/);
  assert.doesNotMatch(ar, /هذا مصدر مطابق/);
  const plain = factualSummary(kursi, 'ar', 'البقرة');
  assert.match(plain, /^الآية 255 من سورة البقرة/);
  assert.match(factualSummary(kursi, 'en', 'Al-Baqarah', 'Ayat al-Kursi'), /^Ayat al-Kursi is verse 255 of Surah Al-Baqarah/);
  const hadith: SourceCard = { kind: 'hadith', authority: 'primary', label: 'مكتبة الحديث', reference: 'صحيح مسلم ٢٥٨٩',
    source: 'أتَدرونَ ما الغيبةُ؟ قالوا: اللهُ ورَسولُه أعلَمُ', language: 'ar', url: '/hadith/muslim/2589' };
  assert.match(factualSummary(hadith, 'ar'), /^من صحيح مسلم ٢٥٨٩: «أتَدرونَ ما الغيبةُ/);
  const site: SourceCard = { kind: 'site', authority: 'site', label: 'ZIKR', reference: 'أذكار الصباح', source: '', language: 'ar', url: '/adhkar' };
  const siteSummary = factualSummary(site, 'ar');
  assert.match(siteSummary, /^من أذكار الصباح/);
  assert.doesNotMatch(siteSummary, /هذا مصدر مطابق/);
});

const sample = JSON.parse(readFileSync('public/offline-content/v1/ayahs.json', 'utf8')).find((r: { surah_id: number; ayah_number: number }) => r.surah_id === 2 && r.ayah_number === 255);
test('verse matches both reviewed key and exact original text', async () => {
  const verified = await verifiedVerseCard(sample, '2:255', 'en');
  assert.ok(verified);
  assert.equal(verified.url, '/quran/2/255');
  assert.equal(verified.source, sample.text_uthmani);
  assert.equal(await verifiedVerseCard({ ...sample, ayah_number: 256 }, '2:255', 'en'), null);
  assert.equal(await verifiedVerseCard({ ...sample, text_uthmani: sample.text_uthmani + ' altered' }, '2:255', 'en'), null);
});
const hadith = { book_id: 'book', hadith_number: '2589', grade_ar: 'صحيح — صحيح مسلم 2589', text_ar: 'أتَدرونَ ما الغيبةُ؟ قالوا: اللهُ ورَسولُه أعلَمُ، قال: ذِكرُك أخاك بما يَكرَهُ. قيلَ: أفَرَأيتَ إن كانَ في أخي ما أقولُ؟ قال: إن كانَ فيه ما تَقولُ فقدِ اغتَبتَه، وإن لَم يَكُنْ فيه فقد بَهَتَّه.' };
assert.equal(verifiedBackbitingCard(hadith, 'book', 'en')?.source, hadith.text_ar);
assert.equal(verifiedBackbitingCard({ ...hadith, grade_ar: null }, 'book', 'en'), null);
assert.equal(verifiedBackbitingCard({ ...hadith, text_ar: hadith.text_ar + ' fabricated' }, 'book', 'en'), null);
assert.equal(verifiedBackbitingCard({ ...hadith, hadith_number: 2588 }, 'book', 'en'), null);
assert.equal(verifiedBackbitingCard(hadith, 'unmatched-book', 'en'), null);

test('only a completed internal miss allows outside lookup', async () => {
  const question = 'What is backbiting?';
  const calls: string[] = [];
  const adapter = { isArabicCrisis: isCrisisMessage,
    external: async (...params: Parameters<typeof verifiedOutsideLink>) => { calls.push('outside'); return verifiedOutsideLink(...params); } };
  const miss = await answerFromLibrary(question, 'en', { ...adapter, internal: async () => { calls.push('ZIKR'); return { status: 'missing' }; } });
  assert.deepEqual(calls, ['ZIKR', 'outside']);
  assert.equal(miss.status, 'outside');
  if (miss.status === 'outside') {
    assert.equal(miss.record.provider, 'Sunnah.com');
    assert.deepEqual(Object.keys(miss.record).sort(), ['provider', 'reference', 'url']);
    assert.equal(miss.record.url, 'https://sunnah.com/muslim:2589');
  }
  calls.length = 0;
  for (const status of ['unavailable', 'unverified'] as const) {
    assert.equal((await answerFromLibrary(question, 'en', { ...adapter, internal: async () => ({ status }) })).status, status);
  }
  assert.equal((await answerFromLibrary(question, 'en', { ...adapter, internal: async () => { throw new Error('simulated timeout'); } })).status, 'unavailable');
  const verified = await verifiedVerseCard(sample, '2:255', 'en');
  assert.ok(verified);
  assert.equal((await answerFromLibrary(question, 'en', { ...adapter, internal: async () => ({ status: 'found', card: verified }) })).status, 'found');
  assert.deepEqual(calls, []);
});

test('fiqh and crisis bypass even internal retrieval', async () => {
  for (const [question, expected] of [['ما حكم صلاة الوتر؟', 'referral'], ['Is smoking halal?', 'referral'], ['I want to kill myself', 'crisis']] as const) {
    const deny = async () => assert.fail('must not perform retrieval');
    assert.equal((await answerFromLibrary(question, 'en', { internal: deny, external: deny, isArabicCrisis: isCrisisMessage })).status, expected);
  }
});
