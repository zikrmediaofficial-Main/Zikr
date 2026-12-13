// quran-tokenise.test.mjs - tests for the one word counter.
//
//   node --test quran-tokenise.test.mjs
//
// Every case here is a defect that was found the hard way tonight, so the tests
// exist to stop a lane "simplifying" the counter back into a whitespace split.

import { test } from 'node:test';
import assert from 'node:assert';
import { tokenise, normalise } from './../lib/quran-tokenise.mjs';

test('standalone pause marks are not words', () => {
  // 2:2 with both of its pause marks written as separate tokens
  const line = 'ذَٰلِكَ ٱلْكِتَٰبُ لَا رَيْبَ ۛ فِيهِ ۛ هُدًى لِّلْمُتَّقِينَ';
  assert.strictEqual(tokenise(line).length, 7);
});

test('the dagger alef is a letter, so al-kitab keeps its alef', () => {
  assert.deepStrictEqual(tokenise('ٱلْكِتَٰبُ'), ['الكتاب']);
});

test('after alef maqsura the dagger alef is not a letter', () => {
  // musa is موسى, never موسيا
  assert.deepStrictEqual(tokenise('مُوسَىٰ'), ['موسي']);
});

test('the vocative is one token: this is an index for timing files', () => {
  // وَيَٰقَوْمِ is one token in Uthmani. Splitting it here cost 490 ayahs against
  // the Husary timing package. The split belongs to the derivation comparison.
  assert.strictEqual(tokenise('وَيَٰقَوْمِ').length, 1);
  assert.strictEqual(tokenise('يَـٰٓأَيُّهَا ٱلَّذِينَ').length, 2);
});

test('muqataat is one word however the source spaces it', () => {
  assert.deepStrictEqual(tokenise('الٓمٓ'), ['الم']);
  assert.deepStrictEqual(tokenise('ا ل م'), ['الم']);
  assert.deepStrictEqual(tokenise('كهيعص'), ['كهيعص']);
  assert.deepStrictEqual(tokenise('ك ه ي ع ص'), ['كهيعص']);
  assert.deepStrictEqual(tokenise('الٓمٓصٓ'), ['المص']);
});

test('a run of single letters that is not a muqataat stays separate', () => {
  assert.deepStrictEqual(tokenise('ا ب ج'), ['ا', 'ب', 'ج']);
});

test('the basmala is four words, with or without the shadda', () => {
  const plain = 'بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ';
  const shadda = 'بِّسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ'; // the spelling in surahs 95 and 97
  assert.strictEqual(tokenise(plain).length, 4);
  assert.strictEqual(tokenise(shadda).length, 4);
  assert.deepStrictEqual(tokenise(shadda), tokenise(plain));
});

test('normalise keeps the letters and drops the marks', () => {
  assert.strictEqual(normalise('بِّسْمِ'), normalise('بِسْمِ'));
});

test('real ayahs that the pipeline depends on', () => {
  assert.strictEqual(tokenise('الٓمٓ').length, 1);            // 2:1
  assert.strictEqual(tokenise('يسٓ').length, 1);              // 36:1
  assert.strictEqual(tokenise('بَرَاءَةٌ مِّنَ ٱللَّهِ وَرَسُولِهِ').length, 4); // 9:1 opening, four words
});
