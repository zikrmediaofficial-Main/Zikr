import assert from 'node:assert/strict';
import { test } from 'node:test';
import { stripArabicMarks } from '../../src/lib/search/arabic-marks';
import { normalizeArabicForMatch } from '../../src/features/spiritual-ai/services/relevance';
import { detectComfortState } from '../../src/features/spiritual-ai/services/comfort';
import { parseVerseReferences } from '../../src/features/spiritual-ai/services/verse-references';
import { writtenTextOverlap } from '../../src/features/social/services/written-content';

// The three strings from the audit. Two of them are about marks; the third carries a
// standalone hamza, which is the folding fix in the companion PR, so here it asserts
// only that the marks come off and the hamza is left alone.
test('the Quranic block comes off: مَرۡيَمَ is مريم', () => {
  assert.equal(stripArabicMarks('مَرۡيَمَ'), 'مريم');
  assert.equal(normalizeArabicForMatch('مَرۡيَمَ'), 'مريم');
});

test('the dagger alef and the wasla come off: ٱلْأَسْمَٰٓاءَ is الأسماء', () => {
  assert.equal(stripArabicMarks('ٱلْأَسْمَٰٓاءَ'), 'ٱلأسماء');
  assert.equal(normalizeArabicForMatch('ٱلْأَسْمَٰٓاءَ'), normalizeArabicForMatch('الأسماء'));
});

test('ءَادَمَ loses its marks and keeps its hamza', () => {
  assert.equal(stripArabicMarks('ءَادَمَ'), 'ءادم');
  assert.equal(normalizeArabicForMatch('ءَادَمَ'), 'ءادم');
});

test('a diacritised surah name resolves to its surah', () => {
  assert.deepEqual(parseVerseReferences('سُورَةُ مَرۡيَمَ ٢٥'), [{ surah: 19, ayah: 25 }]);
  assert.deepEqual(parseVerseReferences('سُورَةُ ٱلۡكَهۡفِ ١٠'), [{ surah: 18, ayah: 10 }]);
  assert.deepEqual(parseVerseReferences('سورة مريم 25'), [{ surah: 19, ayah: 25 }]);
});

test('a diacritised question still reaches its comfort state', () => {
  assert.equal(detectComfortState('أَنَا حَزِينٌ جِدًّا')?.id, 'sadness');
  assert.equal(detectComfortState('أنا حزين جدا')?.id, 'sadness');
});

test('the duplicate check reads the same words with or without marks', () => {
  const plain = 'الحمد لله رب العالمين الرحمن الرحيم مالك يوم الدين إياك نعبد وإياك نستعين';
  const marked = 'ٱلۡحَمۡدُ لِلَّهِ رَبِّ ٱلۡعَٰلَمِينَ ٱلرَّحۡمَٰنِ ٱلرَّحِيمِ مَٰلِكِ يَوۡمِ ٱلدِّينِ إِيَّاكَ نَعۡبُدُ وَإِيَّاكَ نَسۡتَعِينُ';
  // Zero before the range fix: every Uthmani word kept its marks and matched nothing.
  // The rest of the difference is the wasla alef, which this detector does not fold.
  assert.ok(writtenTextOverlap(plain, marked, 3) > 0);
  assert.equal(stripArabicMarks('ٱلۡحَمۡدُ'), 'ٱلحمد');
});
