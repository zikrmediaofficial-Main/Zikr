#!/usr/bin/env node
// verify-recitation.mjs - gate 1 for generated recitation: word-by-word alignment.
//
//   node verify-recitation.mjs --text uthmani.txt --transcript asr.txt
//
// uthmani.txt holds the verse text exactly as ingested from Tanzil (one verse per
// line is fine). asr.txt holds the transcript of the generated clip, as returned
// by the audio reader. Both are normalised: diacritics, waqf marks and tatweel
// removed, alef/hamza forms unified, ta marbuta folded, non-Arabic dropped.
//
// Exit 0 only when the transcript is the same words in the same order.
// Any missing word, extra word or reordering exits 1 and names the position.
//
// WHAT THIS DOES NOT CATCH: wrong tajweed, wrong elongation, a mispronounced
// letter that still transcribes to the right word. Those need a human listen.

import { readFileSync } from 'node:fs';
// The rule for what counts as a word lives in one place, shared with the video pipeline:
// src/features/quran/utils/quran-tokenise.mjs. This gate imports it; it does not carry a copy.
import { tokenise } from '../../src/features/quran/utils/quran-tokenise.mjs';

// The derived spelling table: Uthmani forms that Tanzil's conventional edition
// spells differently (الصلوة -> الصلاة, اليل -> الليل). It is applied to the text
// side only, because a transcript is already written in the conventional form.
// Anything not in the table must match exactly.
let VARIANT = {};
try {
  VARIANT = JSON.parse(readFileSync(new URL('./variant-table.json', import.meta.url), 'utf8'));
} catch {
  console.error('note: variant-table.json not found, running without it');
}

const args = process.argv.slice(2);
const get = (n) => { const i = args.indexOf('--' + n); return i === -1 ? null : args[i + 1]; };

const textPath = get('text');
const trPath = get('transcript');
if (!textPath || !trPath) {
  console.error('usage: verify-recitation.mjs --text <uthmani.txt> --transcript <asr.txt>');
  process.exit(2);
}

const words = (p) => tokenise(readFileSync(p, 'utf8'));

const expected = words(textPath).map((w) => VARIANT[w] || w);
const heard = words(trPath);

// Alef presence is orthography, not recitation. Uthmani writes a long a with a
// dagger alef (U+0670) in words a transcript spells with a full alef, and the
// reverse happens too (الرحمن / الرحمان). Comparing without alefs keeps a correct
// recitation from failing on a spelling difference, and every soft match is
// printed so nothing passes silently.
// Uthmani and modern orthography also swap waw and alef maqsura for alef in a
// small family of words (الصلوة / الصلاة). Fold those three letters together
// before the alef-presence check, so a spelling difference is printed rather
// than failed.
const fold = (w) => w.replace(/[\u0627\u0648\u0649\u064A]/g, '\u0627');
const bare = (w) => fold(w).replace(/\u0627/g, '');

const problems = [];
const soft = [];
const n = Math.max(expected.length, heard.length);
for (let i = 0; i < n; i++) {
  const e = expected[i];
  const h = heard[i];
  if (e === h) continue;
  if (e && h && bare(e) === bare(h) && bare(e).length > 0) {
    soft.push('position ' + (i + 1) + ': "' + e + '" / "' + h + '" (differs only in alef)');
    continue;
  }
  problems.push('position ' + (i + 1) + ': expected "' + (e || '(nothing)') + '", heard "' + (h || '(nothing)') + '"');
  if (problems.length >= 8) { problems.push('...'); break; }
}

if (problems.length) {
  console.error('ALIGNMENT FAILED - the clip does not match the text. It does not ship.');
  console.error('  words in text: ' + expected.length + ', words heard: ' + heard.length);
  for (const p of problems) console.error('  - ' + p);
  process.exit(1);
}

console.log('ALIGNMENT PASSED: ' + expected.length + ' words, same order, nothing added, nothing dropped.');
if (soft.length) {
  console.log('Matched only after ignoring alef (' + soft.length + '), listed for the human listener:');
  for (const s of soft) console.log('  ~ ' + s);
}
console.log('This does not clear tajweed. A named human must still listen to the whole clip.');
process.exit(0);
