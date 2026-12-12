#!/usr/bin/env node
// derive-variant-table.mjs - derive the Uthmani/conventional spelling table from data.
//
//   node derive-variant-table.mjs --uthmani u.txt --simple s.txt [--out variant-table.json]
//
// Tanzil publishes the same Quran twice: uthmani (mushaf spelling) and simple
// (conventional spelling). Same ayah order, one ayah per line, so the two can be
// aligned word by word. Every position where they differ is a spelling variant,
// and its frequency is how often that difference occurs in the whole Quran.
//
// A FREQUENCY THRESHOLD DOES NOT WORK ON THIS DATA, and this script prints the
// distribution so that is visible rather than asserted: the counts decay
// smoothly (77, 62, 59, 58, 41, 26, 18, 15, 15, 14 ... 2, 1) with no gap, so any
// frequency cut is a matter of taste dressed up as data.
//
// The rule used instead is structural, and each half is checkable:
//   1. vowel-only: the two forms are identical once the vowel letters alef, waw
//      and alef maqsura are removed. A difference of that shape is spelling.
//   2. systematic: the pair occurs at least five times, occurs more often than
//      the same word aligning to itself, and has exactly one counterpart. This
//      catches the lam-doubling family (اليل -> الليل) that rule 1 rejects.
// Everything else is dropped and stays a hard failure in the gate. That is what
// keeps a misalignment artefact out of the table: الذين -> اللذين is dropped,
// because it is a vowel-letter difference that also fails the systematic test.

import { readFileSync, writeFileSync } from 'node:fs';
import { tokenise } from '../../src/features/quran/utils/quran-tokenise.mjs';

// Ayah counts per surah (Hafs, the standard 6,236). Used only to name a line as
// surah:ayah in the reports, so an unaligned ayah is a place someone can look at
// rather than a line number nobody can act on.
const AYAHS = [7,286,200,176,120,165,206,75,129,109,123,111,43,52,99,128,111,110,98,135,112,78,118,64,77,227,93,88,69,60,34,30,73,54,45,83,182,88,75,85,54,53,89,59,37,35,38,29,18,45,60,49,62,55,78,96,29,22,24,13,14,11,11,18,12,12,30,52,52,44,28,28,20,56,40,31,50,40,46,42,29,19,36,25,22,17,19,26,30,20,15,21,11,8,8,19,5,8,8,11,11,8,3,9,5,4,7,3,6,3,5,4,5,6];

function refsFor(lines) {
  const map = new Map();
  let s = 1, a = 1;
  for (let l = 0; l < lines.length; l++) {
    if (!lines[l] || !lines[l].trim()) continue;
    map.set(l, s + ':' + a);
    a++;
    if (a > AYAHS[s - 1]) { s++; a = 1; }
  }
  return map;
}

const args = process.argv.slice(2);
const get = (n) => { const i = args.indexOf('--' + n); return i === -1 ? null : args[i + 1]; };
const uthPath = get('uthmani');
const simPath = get('simple');
if (!uthPath || !simPath) {
  console.error('usage: derive-variant-table.mjs --uthmani <file> --simple <file> [--out table.json]');
  process.exit(2);
}

const uth = readFileSync(uthPath, 'utf8').split('\n');
const sim = readFileSync(simPath, 'utf8').split('\n');
if (uth.length !== sim.length) {
  console.error('files have different line counts: ' + uth.length + ' vs ' + sim.length);
  process.exit(1);
}

const refs = refsFor(uth);
const lexicon = new Set();
for (const line of sim) for (const w of tokenise(line)) lexicon.add(w);
const pair = new Map();
const identity = new Map();
let aligned = 0;
let unaligned = 0;
const unalignedLines = [];

for (let l = 0; l < uth.length; l++) {
  const a = splitVocative(tokenise(uth[l]), lexicon);
  const b = tokenise(sim[l]);
  if (!a.length && !b.length) continue;
  if (a.length !== b.length) {
    unaligned++;
    unalignedLines.push({ line: l + 1, ref: refs.get(l) || 'unknown', uthmaniWords: a.length, simpleWords: b.length });
    continue;
  }
  aligned++;
  for (let i = 0; i < a.length; i++) {
    if (a[i] === b[i]) { identity.set(a[i], (identity.get(a[i]) || 0) + 1); continue; }
    if (!pair.has(a[i])) pair.set(a[i], new Map());
    const m = pair.get(a[i]);
    m.set(b[i], (m.get(b[i]) || 0) + 1);
  }
}

// The vocative is one token in Uthmani (وَيَٰقَوْمِ) and two in the conventional
// edition (ويا قوم). tokenise() must NOT split it: its job is to reproduce the
// index the timing files use, where that word is one token, and splitting it there
// cost 490 ayahs against that data. So the split lives here, on the comparison
// side only, keyed on the letters and checked against the conventional edition's
// own vocabulary so it cannot fire on a word that merely begins the same way
// (وياتي stays whole, because تي is not a word in the other edition).
function splitVocative(tokens, lexicon) {
  const out = [];
  for (const t of tokens) {
    const m = t.match(/^([\u0648\u0641]?\u064A\u0627)(.+)$/);
    if (m && lexicon.has(m[2]) && !lexicon.has(t)) { out.push(m[1], m[2]); continue; }
    out.push(t);
  }
  return out;
}

const skeleton = (w) => w.replace(/[\u0627\u0648\u0649]/g, '');

const kept = [];
const dropped = [];
for (const [from, m] of pair) {
  const best = [...m.entries()].sort((x, y) => y[1] - x[1])[0];
  const to = best[0];
  const count = best[1];
  const selfCount = identity.get(from) || 0;
  const vowelOnly = skeleton(from) === skeleton(to) && skeleton(from).length > 0;
  const systematic = count >= 5 && selfCount < count && m.size === 1;
  if (vowelOnly || systematic) kept.push({ from, to, count, selfCount, why: vowelOnly ? 'vowel-only' : 'systematic' });
  else dropped.push({ from, to, count, selfCount });
}
kept.sort((x, y) => y.count - x.count);

console.log('lines: ' + uth.length + ', aligned: ' + aligned + ', unaligned: ' + unaligned);
console.log('UNALIGNED AYAHS, named so that none is silently out of the test:');
for (const u of unalignedLines) console.log('  ' + u.ref + ' (line ' + u.line + '): ' + u.uthmaniWords + ' vs ' + u.simpleWords + ' words');

const unalignedOut = get('unaligned-out');
if (unalignedOut) {
  let previous = null;
  try { previous = JSON.parse(readFileSync(unalignedOut, 'utf8')); } catch { /* first run */ }
  writeFileSync(unalignedOut, JSON.stringify({ count: unaligned, ayahs: unalignedLines }, null, 1));
  if (previous) {
    if (previous.count !== unaligned) {
      console.log('UNALIGNED COUNT CHANGED: was ' + previous.count + ', now ' + unaligned + '. Diff ' + unalignedOut + ' against the previous run.');
    } else {
      const before = new Set((previous.ayahs || []).map((x) => x.ref));
      const now = new Set(unalignedLines.map((x) => x.ref));
      const added = [...now].filter((r) => !before.has(r));
      const gone = [...before].filter((r) => !now.has(r));
      if (added.length || gone.length) console.log('UNALIGNED SET CHANGED at the same count: added ' + JSON.stringify(added) + ', removed ' + JSON.stringify(gone));
      else console.log('unaligned set unchanged from the recorded run (' + unaligned + ' ayahs).');
    }
  }
}
console.log('distinct differing pairs: ' + pair.size + ', kept: ' + kept.length + ', dropped: ' + dropped.length);
console.log('kept by rule: vowel-only ' + kept.filter((k) => k.why === 'vowel-only').length +
            ', systematic ' + kept.filter((k) => k.why === 'systematic').length);

const dist = [...pair.entries()].map(([, m]) => [...m.values()].reduce((x, y) => x + y, 0)).sort((x, y) => y - x);
console.log('\nfrequency distribution (top 20): ' + dist.slice(0, 20).join(', '));
let gapAt = -1, gapRatio = 0;
for (let i = 0; i + 1 < dist.length; i++) {
  const r = dist[i] / dist[i + 1];
  if (r > gapRatio) { gapRatio = r; gapAt = i; }
}
console.log('largest ratio between neighbouring counts: ' + gapRatio.toFixed(2) + ' at rank ' + (gapAt + 1) +
            '. A clean gap would be a large ratio at a low rank; this is noise at the floor of the distribution.');

console.log('\nkept, top 20:'); for (const k of kept.slice(0, 20)) console.log('  ' + String(k.count).padStart(5) + '  ' + k.from + ' -> ' + k.to + '  (' + k.why + ')');
console.log('\ndropped, top 10:'); for (const d of dropped.slice(0, 10)) console.log('  ' + String(d.count).padStart(5) + '  ' + d.from + ' -> ' + d.to + '  (self ' + d.selfCount + ')');

const table = {};
for (const k of kept) table[k.from] = k.to;
const out = get('out');
if (out) { writeFileSync(out, JSON.stringify(table, null, 1)); console.log('\nwrote ' + out + ' with ' + kept.length + ' entries'); }
