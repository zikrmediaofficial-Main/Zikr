// quran-tokenise.mjs - the one word-counting rule for Quran text.
//
// Both the recitation gate and the video pipeline must count words the same way,
// so this file is the single source of the rule. Import it, do not re-implement it.
//
// The rule, in order:
//   1. strip diacritics, Quranic pause marks, sajdah and small signs, tatweel
//   2. unify alef forms, alef maqsura, ta marbuta, hamza carriers
//   3. drop everything that is not an Arabic letter or whitespace
//   4. split on whitespace - so a token that was only a pause mark has already
//      vanished and never counts as a word
//   5. join a run of single letters that spells a muqata'at opening into one
//      word, because that is how it is recited (الٓمٓ is one word, not three)
//
// What this does NOT do: it does not split the vocative. وَيَٰقَوْمِ is one token in
// Uthmani, and this index has to agree with the timing files, which were built
// from Uthmani; splitting it here cost 490 ayahs against that data. The split
// belongs to the derivation comparison, where the other side is a conventional
// edition transcript.
//
// Tested against 2:2, which carries two standalone pause marks:
//   "ذَٰلِكَ ٱلْكِتَٰبُ لَا رَيْبَ ۛ فِيهِ ۛ هُدًى لِّلْمُتَّقِينَ" -> 7 words.

const MARKS = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640\u06DD\u08D3-\u08FF]/g;

const MUQATTAAT = new Set([
  'الم', 'المص', 'المر', 'كهيعص', 'طه', 'طس', 'طسم', 'يس', 'ص', 'حم', 'عسق', 'حمعسق', 'ق', 'ن',
]);

// spelled-out letter names, used only inside a candidate run
const LETTER_NAME = {
  'الف': 'ا', 'لام': 'ل', 'ميم': 'م', 'صاد': 'ص', 'سين': 'س', 'حاء': 'ح',
  'عين': 'ع', 'كاف': 'ك', 'قاف': 'ق', 'نون': 'ن', 'ياء': 'ي', 'ها': 'ه',
  'طا': 'ط', 'دال': 'د', 'را': 'ر', 'تاء': 'ت', 'ثاء': 'ث', 'جيم': 'ج',
};

export function normalise(s) {
  return s
    // The dagger alef (U+0670) is the letter alef written in superscript: it
    // carries the long a. Map it to a real alef, so al-kitab keeps its alef and
    // al-kutub, which never had one, stays a different word. The one exception
    // is after alef maqsura, where modern orthography writes no alef at all:
    // musa is موسى, not موسيا.
    // without a tatweel (يَـٰٓأَيُّهَا / يَٰٓأَيُّهَا), while the conventional text
    // شَيۡـًٔا where the ya is not a vocative.
    .replace(/\u0649\u0670/g, '\u0649')
    .replace(/\u0670/g, '\u0627')
    .replace(MARKS, '')
    .replace(/[\u0622\u0623\u0625\u0627\u0671]/g, '\u0627')
    .replace(/\u0649/g, '\u064A')
    .replace(/\u0629/g, '\u0647')
    .replace(/\u0624/g, '\u0648')
    .replace(/\u0626/g, '\u064A')
    .replace(/\u0621/g, '')
    .replace(/[^\u0621-\u064A\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function tokenise(text) {
  const raw = normalise(text).split(' ').filter(Boolean);
  const out = [];
  let run = [];

  const flush = () => {
    if (run.length === 0) return;
    const letters = run.map((t) => (t.length === 1 ? t : LETTER_NAME[t] || null));
    const joined = letters.every(Boolean) ? letters.join('') : null;
    if (joined && MUQATTAAT.has(joined) && run.length > 1) out.push(joined);
    else out.push(...run);
    run = [];
  };

  for (const t of raw) {
    const single = t.length === 1 || LETTER_NAME[t];
    if (single) run.push(t);
    else { flush(); out.push(t); }
  }
  flush();
  return out;
}
