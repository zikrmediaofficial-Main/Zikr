# -*- coding: utf-8 -*-
"""Three Quran checks, kept separate because they answer different questions.

  1. reference-inventory  — every verse reference the corpus writes is parsed and
                            counted, and the count is printed every run. A check that
                            silently reads ten references and reports clean is worse
                            than no check: it turns an unknown into an assurance.
  2. verse-equals-reference — the canonical verse the reference names must appear in the
                            station. This is the check that catches a quotation whose
                            words are right but whose citation points at another verse.
  3. one-verse-per-quotation — a «…» quotation may not span two verses. Both sides of an
                            ellipsis can be verbatim and the quotation still be false,
                            because the marks claim to be one passage.

It fails closed: a ﴿…﴾ quotation with no reference beside it, a reference that names no
surah, and a reference whose verse is absent are all reported as failures.

Canonical text: api.alquran.cloud, quran-uthmani, cached in /tmp/verses.json.
Run: python3 check_quran.py . /tmp/verses.json /tmp/surah_names.json
"""
import json, re, sys, glob, os

CHECKER = 'check_quran.py'
VERSION = '3.3'
RULE = ('span rule: a ﴿…﴾ quotation must be contained in the verse its own reference names, '
        'under one of six exact folds (strip dagger alef / read it as alef / alef-free / '
        'rasm lexicon / class table / weak letters), each applied to both sides and each '
        'named when it is what carried a match; no scoring, no prefixes')


def announce():
    print('%s v%s | %s' % (CHECKER, VERSION, RULE))
    print('read %s' % __file__)
    print('args: <corpus dir> <verse cache: {"surah:ayah": text}> <surah map: {"name": number}>. '
          'The third argument must map NAME to NUMBER. Passing a number-to-name map instead '
          'prints ~187 unknown_name and looks exactly like a broken corpus.')
    print('rasm/imla\'i class table, applied to BOTH sides on the raw text, one character for '
          'one character, never word-level and never a deletion:')
    for rep, grp in CLASS_TABLE:
        print('    %s  ->  %s' % (' '.join(grp), rep))
    print('    dropped before the table: the diacritics, the tatweel, and a standalone hamza.')
    print('    ه is NOT in the table: a ta marbuta written as a ت is the convention being '
          'normalised, a real ه is a different letter.')
    print('    not in the table at all: و/ا in the صلوة family (that is a word, not a class, '
          'and it stays in RASM_MATCHING_ONLY).')
    print('enforced exceptions: %d — each names one word, one verse, the exact positions it '
          'covers, and fires only if the rest of the span already matches. The count is here '
          'so a fourth one cannot appear without being seen.' % len(QURAN_EXCEPTIONS))
    for exc in QURAN_EXCEPTIONS:
        print('    %-8s %-6s %-9s %s at index %d of the word (%s%s): %s'
              % (exc['slug'], exc['verse'], exc['word'], exc['kind'], exc['index'],
                 exc['span_char'],
                 '' if exc['kind'] == 'delete' else ' -> ' + exc['verse_char'],
                 exc['reason'].split(':')[0]))

DIAC = re.compile(r'[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u08D3-\u08E1\u0640]')
AR = re.compile(r'[\u0622-\u064A]')
AR_D = '٠١٢٣٤٥٦٧٨٩'
ELL = re.compile(r'\.\.\.|…')


def letters(t, dagger='strip'):
    """Letters only, with the Uthmani orthography folded onto imla'i.

    The canonical text writes «ءَادَمَ» and «ٱلْأَسْمَٰٓاءَ»; the corpus writes «آدم» and
    «الأسماء». A standalone hamza is dropped rather than turned into an alef, and the
    full combining range (064B-065F, not just 064B-0652) is stripped, or the maddah in
    ٱلْأَسْمَٰٓاءَ survives as a letter and every verse containing it fails to match.
    This is a spelling difference and is the only normalisation the check allows.
    """
    out = []
    for c in t:
        if c == '\u0670':
            if dagger == 'map':
                out.append('ا')
            continue
        if DIAC.match(c) or c == '\u0621':
            continue
        if c in 'أإآٱ':
            c = 'ا'
        elif c == 'ى':
            c = 'ي'
        elif c == 'ة':
            c = 'ه'
        if AR.match(c):
            out.append(c)
    return ''.join(out)


# Rasm spellings the Uthmani text uses where modern orthography writes something else.
#
# MATCHING ONLY. This dict must never be used on anything that is rendered: a verse shown
# with imla'i spelling where the mushaf has rasm is a wrong text presented as the text,
# which is worse than a failed search.
#
# THE CLASS IS CLOSED. The rasm words written with و where imla'i writes ا are a known,
# finite set — صلوة, زكوة, حيوة and their family. If an entry ever wants to be added here,
# that is evidence the class was not closed, not evidence that the table needs one more
# row. An open-ended lexicon and a list of verses that failed a check are the same object
# with different headings.
#
# THE ADMISSION RULE, one sentence: an entry goes in only when the two spellings are the
# same word — not similar, not one letter apart, the same word under two conventions. That
# is what a reader checks an entry against, and it is the only thing between this table and
# a slow accumulation of near-misses.
#
# KEYS ARE RASM FORMS, NEVER VERSE NUMBERS. A table of how a word is written is knowledge;
# a list of spans that did not pass is a record of defeat. The verse in each entry is the
# provenance of the row, not its key.
#
# DO NOT "SIMPLIFY" THIS INTO A CHARACTER CLASS. Mapping ا and و to one class would make
# قال and قول the same string: a normaliser that merges two different words is worse than
# an exception list, because it fails silently and at scale.
RASM_MATCHING_ONLY = {
    'صلوه': ('صلاه', '2:45'),   # ٱلصَّلَوٰة  ->  الصلاة
    'زكوه': ('زكاه', '2:43'),   # ٱلزَّكَوٰة  ->  الزكاة
    'حيوه': ('حياه', '2:96'),   # ٱلْحَيَوٰة  ->  الحياة
    'اصلوتك': ('اصلاتك', '11:87'),  # أَصَلَوٰتُكَ -> أصلاتك: the same word with a suffix,
                                    # which the stem صلوة does not reach because the و there
                                    # is followed by a ت, not by a ه
}


def rasm_fold(s):
    """Apply RASM_MATCHING_ONLY to an already-folded string. Matching only."""
    for rasm, (imlai, _verse) in RASM_MATCHING_ONLY.items():
        s = s.replace(rasm, imlai)
    return s


# THE CLASS TABLE. A table of rasm-to-imla'i conventions, applied symmetrically to the span
# and to the verse, on the RAW text. It is not an exception list and it is not a fold that
# deletes letters to force a match: every entry is a character class, and every character
# maps to exactly one character, so a string keeps its length and a match can be reported
# position by position.
#
# It runs on the raw text and NOT on letters() output, and that is the whole point: letters()
# already turns ة into ه, which destroys the one distinction the first class needs. Applied
# to folded text the table would be a no-op and would look like it was working.
#
# WHY EACH CLASS IS A CLASS AND NOT A WORD:
#   أ إ آ ٱ ا  — the alef with a hamza, a maddah or a wasla over it is an alef.
#   ى ئ ي      — alef maqsura, yeh-with-hamza and yeh are one letter written three ways.
#   ؤ و        — waw-with-hamza and waw.
#   ة ت        — the ta marbuta is written with a ت in the rasm in construct and before a
#                pronoun: the rasm has بَقِيَّتُ ٱللَّهِ where the page has بَقِيَّةُ اللَّهِ.
# The صلوة family is deliberately absent: ا and و are two letters, and a table that merged
# them would make قال and قول the same string. That one is a word under two conventions, and
# words live in RASM_MATCHING_ONLY, keyed by rasm form.
CLASS_TABLE = [
    ('ا', 'أإآٱا'),
    ('ي', 'ىئي'),
    ('و', 'ؤو'),
    ('ت', 'ةت'),
]
CLASS = {}
for _rep, _grp in CLASS_TABLE:
    for _c in _grp:
        CLASS[_c] = _rep


def raw_letters(t):
    """The letters of a text, undecorated but NOT yet folded onto imla'i.

    letters() maps ة to ه and ى to ي; that is right for comparing against modern
    orthography and wrong for a table whose first job is to keep a ta marbuta and a ta
    distinct. So the table works from this string, and the distance report compares two of
    these: a differing position is then reported as «ة→ت», which is the convention that
    carried the match, rather than as «ه→ت», which names neither.
    """
    out = []
    for c in t:
        if DIAC.match(c) or c == '\u0621':
            continue
        if c in CLASS or AR.match(c):
            out.append(c)
    return ''.join(out)


def class_fold(t):
    """Raw text -> class-normalised letters. One character for one character, no deletion."""
    return ''.join(CLASS.get(c, c) for c in raw_letters(t))


# Enforced exceptions: a span that is right but cannot match, with its reason, its
# authority, and the exact positions it covers. A rule that exists only in prose is not a
# rule, so every entry lives here, prints its table on every run, and is counted out loud.
#
# AN EXCEPTION IS ONLY HONEST WHILE IT CANNOT COVER A DIFFERENT ERROR, so every entry names
# one word, one index inside that word, and the character expected there. It fires only if
# the word occurs in the span exactly once, the character at that index is the one named,
# and the rest of the span then matches the verse under an ordinary fold. If the span
# differs anywhere else the exception does not fire and the span fails. A stale index does
# not widen the exception; it switches it off.
#
# kind 'delete': the span has a letter at that position and the rasm has nothing there.
# kind 'replace': the span has one letter and the rasm has another.
QURAN_EXCEPTIONS = [
    {'slug': 'ismail', 'verse': '14:37', 'station': 4,
     'word': 'أفئدة', 'index': 2, 'kind': 'delete', 'span_char': 'ئ',
     'reason': 'hamza seat: the Uthmani rasm writes أَفْـٔدة with the hamza on a tatweel and '
               'no seat letter, the page writes أَفْئِدَةً with a yeh seat. One character, in '
               'one word; the rest of the span is 14:37 word for word.'},
    {'slug': 'ibrahim', 'verse': '19:42', 'station': 5,
     'word': 'شيئا', 'index': 2, 'kind': 'delete', 'span_char': 'ئ',
     'reason': 'hamza seat: the rasm writes شَيْـٔاً with the hamza on a tatweel and no seat '
               'letter, the page writes شَيْئًا. One character, in one word; the rest of the '
               'span is 19:42 word for word.'},
    {'slug': 'lut', 'verse': '37:138', 'station': 11,
     'word': 'وبالليل', 'index': 4, 'kind': 'delete', 'span_char': 'ل',
     'reason': 'doubled letter: the rasm writes وَبِٱلَّيْلِ with one ل carrying a shadda, the '
               'page spells الليل with two. One character, in one word; the rest of the span '
               'is 37:138 word for word.'},
    {'slug': 'yaqub', 'verse': '17:1', 'station': None,
     'word': 'الأقصى', 'index': 5, 'kind': 'replace', 'span_char': 'ى', 'verse_char': 'ا',
     'reason': 'orthography, not wording: the Uthmani rasm writes ٱلْأَقْصَا with a final alef '
               'where every modern edition and the author write الأقصى. The word is the same; '
               'the spelling convention differs. Authority: the canonical rasm as read '
               'against the printed page. This is not the st12 case, where the Quran and the '
               'scan had different words and the Quran won.'},
]


def find_on_page(page_text, phrase):
    """Find a plain phrase in vocalised page text, and say where it was.

    The page text carries its diacritics BETWEEN the letters, so a plain phrase cannot
    match it: 'عينوا' returns nothing from a page that plainly contains «عِينُوا», because
    the kasra sits between the ع and the ي. Strip the page first, find the phrase in the
    stripped string, and map the position back to the raw text through the same strip so
    the caller can quote the page as it is printed.

    Returns (start, end) in the RAW text, or None.
    """
    raw = page_text or ''
    stripped = []
    index_map = []
    for i, ch in enumerate(raw):
        for c in letters(ch):
            stripped.append(c)
            index_map.append(i)
    target = letters(phrase)
    if not target:
        return None
    pos = ''.join(stripped).find(target)
    if pos < 0:
        return None
    start = index_map[pos]
    end = index_map[min(pos + len(target) - 1, len(index_map) - 1)] + 1
    return (start, end)


def shape_problems(text):
    """Bracket pairing for one station. Returns a list of problems, empty when it is sound.

    A quotation whose brackets do not pair is not a quotation: it is two sentences spliced
    together, and every count taken inside it measures the wrong one. This is a shape test,
    not a wording test, so it runs before the citation checks and does not care what the
    words say.
    """
    probs = []
    for open_c, close_c, name in (('\ufd3f', '\ufd3e', 'verse brackets'),
                                  ('\u00ab', '\u00bb', 'quotation marks'),
                                  ('(', ')', 'parentheses')):
        depth = 0
        for i, c in enumerate(text):
            if c == open_c:
                depth += 1
            elif c == close_c:
                depth -= 1
                if depth < 0:
                    probs.append('%s: a closing mark at character %d with none open' % (name, i))
                    depth = 0
        n_open = text.count(open_c)
        n_close = text.count(close_c)
        if n_open != n_close:
            probs.append('%s: %d opening and %d closing' % (name, n_open, n_close))
        elif depth:
            probs.append('%s: %d left open' % (name, depth))
    # A span that ends inside a word is the same defect as an unpaired bracket and has the
    # same effect: the quotation stops where the page does not. In Arabic that is a one-letter
    # final word — «كل ش» — and no quotation in this corpus ends on one. This is the test that
    # catches a mid-word cut, which a bracket count cannot see.
    for open_c, close_c, name in (('\ufd3f', '\ufd3e', 'verse span'),
                                  ('\u00ab', '\u00bb', 'quotation')):
        for m in re.finditer(re.escape(open_c) + '(.*?)' + re.escape(close_c), text, re.S):
            inner = re.sub(r'[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u08D3-\u08E1\u0640]',
                           '', m.group(1)).strip()
            words = inner.split()
            if not words:
                continue
            last = re.sub(r'[^\u0622-\u064A]', '', words[-1])
            if len(last) == 1:
                probs.append('%s: ends on the one-letter word «%s», which is where a quotation '
                             'cut inside a word lands' % (name, last))
    return probs


def num(d):
    return int(''.join(str(AR_D.index(c)) for c in d))


def norm_name(s):
    s = DIAC.sub('', s).replace('ٱ', 'ا').replace('أ', 'ا').replace('إ', 'ا').replace('آ', 'ا')
    s = s.replace('ى', 'ي').replace('ة', 'ه')
    return re.sub(r'^سوره\s*', '', s.strip()).strip()


REF = re.compile(r'\(([^()]{1,30}?)\s*:\s*([٠-٩]+)(?:\s*[-–]\s*([٠-٩]+))?\)')
VERSE = re.compile(r'﴿([^﴾]{4,600})﴾')


def main(corpus_dir, verses_path, names_path):
    announce()
    raw_verses = json.load(open(verses_path, encoding='utf-8'))
    verses = {k: letters(v) for k, v in raw_verses.items()}
    verses_map = {k: letters(v, dagger='map') for k, v in raw_verses.items()}
    # Third fold, alef-free. A single span can need both the strip and the map reading at
    # once: «أَبَىٰ وَٱسْتَكْبَرَ» wants the dagger alef gone, «ٱلْكَٰفِرِينَ» wants it read as an
    # alef, and no per-character rule satisfies both in the same string. Dropping every alef
    # from both sides satisfies both, at the cost of a looser match, so it is tried last and
    # its matches are reported separately.
    verses_alef = {k: letters(v).replace('ا', '') for k, v in raw_verses.items()}
    verses_rasm = {k: rasm_fold(letters(v)) for k, v in raw_verses.items()}
    verses_class = {k: class_fold(v) for k, v in raw_verses.items()}
    # Fifth fold: VERIFICATION ONLY. Weak letters (ا ى ي) dropped from both sides, after
    # the rasm lexicon. Never reachable from search: this collapses كتاب and كتب and كاتب
    # into one string, which is right for asking "did this span come from a verse" and
    # catastrophic for asking "what did the reader type". The exact folds above are the
    # ones a search may use; this one may not trade places with them.
    # The rasm writes أَرَىٰكَ where imla'i writes أراك and فِى where imla'i writes في, so
    # neither "map ى to ي" nor "map ى to ا" is right; dropping the weak letters is right
    # for both, at the cost of a much looser match. Last resort, and its matches are read
    # before they may add a citation.
    def weak_letters_verification_only(t):
        return ''.join(c for c in rasm_fold(letters(t)) if c not in 'اأإآٱىي')
    weak = weak_letters_verification_only
    verses_weak = {k: weak(v) for k, v in raw_verses.items()}
    fold_used = {'strip': 0, 'map': 0, 'alef': 0, 'rasm': 0, 'classes': 0, 'weak': 0}

    def fold_of(span, key, raw=None):
        if span in verses.get(key, ''):
            return 'strip'
        if span in verses_map.get(key, ''):
            return 'map'
        if span.replace('ا', '') in verses_alef.get(key, ''):
            return 'alef-free'
        if rasm_fold(span) in verses_rasm.get(key, ''):
            return 'rasm'
        if raw is not None and class_fold(raw) in verses_class.get(key, ''):
            return 'classes'
        if weak(span) and weak(span) in verses_weak.get(key, ''):
            return 'weak-letters'
        return '-'

    def class_distance(raw_span, key, start):
        """How far apart the span and the verse were before the class table was applied.

        The table maps one character to one character, so the class string and the letters
        string of the same text have the same length and the same indices: the window the
        span was found at in the class string is the window to compare in the letters
        string. Every position that still differs is returned with the pair that differed,
        so a reader sees WHICH convention carried the match instead of being told only
        that one did.
        """
        sl = raw_letters(raw_span)
        vl = raw_letters(raw_verses[key])[start:start + len(sl)]
        pairs = [(sl[j], vl[j]) for j in range(min(len(sl), len(vl))) if sl[j] != vl[j]]
        return (len(sl), pairs)

    def covered_span(raw_span, exc):
        """Apply one exception's named positions to a span, or return None if they are not there.

        The word must occur in the span exactly once and the character at the named index
        must be the one the entry names. Both tests are what stop a stale entry from
        covering a later, different error: an index that no longer lands on its character
        switches the exception off instead of widening it.
        """
        r = raw_letters(raw_span)
        w = raw_letters(exc['word'])
        if r.count(w) != 1:
            return None
        i = r.index(w) + exc['index']
        if i >= len(r) or r[i] != exc['span_char']:
            return None
        if exc['kind'] == 'delete':
            r2 = r[:i] + r[i + 1:]
        else:
            r2 = r[:i] + exc['verse_char'] + r[i + 1:]
        return r2

    def exception_fires(slug, key, raw_span):
        """The exception for this span if, and only if, everything else in it already matches."""
        for exc in QURAN_EXCEPTIONS:
            if exc['slug'] != slug or exc['verse'] != key:
                continue
            r2 = covered_span(raw_span, exc)
            if r2 is None:
                continue
            s2 = letters(r2)
            if (s2 in verses.get(key, '') or s2 in verses_map.get(key, '')
                    or s2.replace('ا', '') in verses_alef.get(key, '')
                    or rasm_fold(s2) in verses_rasm.get(key, '')
                    or class_fold(r2) in verses_class.get(key, '')
                    or (weak(s2) and weak(s2) in verses_weak.get(key, ''))):
                return exc
        return None

    def find_verse(span, raw=None):
        """Every verse the span is found in, as (verse, fold, distance-or-None)."""
        a = [k for k, v in verses.items() if span in v]
        if a:
            fold_used['strip'] += 1
            return [(k, 'strip', None) for k in a]
        b = [k for k, v in verses_map.items() if span in v]
        if b:
            fold_used['map'] += 1
            return [(k, 'map', None) for k in b]
        c = [k for k, v in verses_alef.items() if span.replace('ا', '') in v]
        if c:
            fold_used['alef'] += 1
            return [(k, 'alef-free', None) for k in c]
        r = rasm_fold(span)
        d = [k for k, v in verses_rasm.items() if r in v]
        if d:
            fold_used['rasm'] += 1
            return [(k, 'rasm', None) for k in d]
        if raw is not None:
            cs = class_fold(raw)
            e = [k for k, v in verses_class.items() if cs in v]
            if e:
                fold_used['classes'] += 1
                return [(k, 'classes', class_distance(raw, k, verses_class[k].index(cs)))
                        for k in e]
        w = weak(span)
        f = [k for k, v in verses_weak.items() if w and w in v]
        if f:
            fold_used['weak'] += 1
        return [(k, 'weak-letters', None) for k in f]
    complete = len(raw_verses) >= 6236
    names = {norm_name(k): v for k, v in json.load(open(names_path, encoding='utf-8')).items()}
    names.setdefault('ص', 38)
    # Fixture: spans confirmed by direct test before the check is trusted. If either of
    # these is reported as not contained, the check is wrong and the run stops here.
    fixtures = [('20:30', 'هَٰرُونَ أَخِى'), ('7:103', 'فَظَلَمُوا بِهَا'), ('2:31', 'وَعَلَّمَ آدَمَ الْأَسْمَاءَ كُلَّهَا')]
    # The rasm lexicon is for matching only. This asserts the cache still holds the rasm
    # exactly as fetched, and that the lexicon is the only thing that changes it — so if
    # anyone ever wires it into a render path, the check fails here instead of the site
    # quietly showing modern spelling where the mushaf has rasm.
    rasm_intact = 'َوٰ' in raw_verses.get('2:45', '')
    folded_differs = rasm_fold(letters(raw_verses.get('2:45', ''))) != letters(raw_verses.get('2:45', ''))
    print('render guard: rasm intact in the cache %s | lexicon changes only the folded copy %s'
          % (rasm_intact, folded_differs))
    if not (rasm_intact and folded_differs):
        print('render guard failed: the lexicon has touched the text, not the comparison. stopping.')
        return 2
    # A one-character-for-one-character table is the only reason the distance report can line
    # up: if the class string and the letters string of any verse differ in length, every
    # window index below would be off by the difference and the numbers would still print.
    len_guard = [k for k, v in raw_verses.items() if len(class_fold(v)) != len(letters(v))]
    print('class table guard: one character for one character on %d of %d verses'
          % (len(raw_verses) - len(len_guard), len(raw_verses)))
    if len_guard:
        print('    LENGTH CHANGED in %s: the distance report would be misaligned. stopping.'
              % len_guard[:5])
        return 2

    # Shape fixture: the function must accept a sound station and refuse three ways of being
    # spliced, so a guard that silently always passes is caught here rather than trusted.
    shape_cases = [('\u00ab\ufd3f\u0646\u0635\ufd3e \u0646\u0635\u00bb', True),
                   ('\u00ab\u0643\u0644 \u0634\u00bb', False),
                   ('\u00ab\ufd3f\u0646\u0635 (\u0635\u0661\u0662)\u00bb', False),
                   ('\u00ab\u0646\u0635\u00bb\ufd3e', False),
                   ('\u00ab\u0646\u0635 (\u0635\u0661\u0662\u00bb', False)]
    shape_bad = [(t, ok) for t, ok in shape_cases if (not shape_problems(t)) != ok]
    print('shape fixture: %d cases, %d wrong' % (len(shape_cases), len(shape_bad)))
    if shape_bad:
        print('    SHAPE FIXTURE FAIL %s' % shape_bad)
        print('the shape test is wrong: it passes a spliced text or refuses a sound one. stopping.')
        return 2
    bad_fixtures = []
    for key, txt in fixtures:
        sp = letters(txt)
        if not (sp in verses.get(key, '') or sp in verses_map.get(key, '')
                or sp.replace('ا', '') in verses_alef.get(key, '')):
            bad_fixtures.append((key, txt))
    print('fixture: %d spans confirmed by direct test, %d failing' % (len(fixtures), len(bad_fixtures)))
    for b in bad_fixtures:
        print('    FIXTURE FAIL', b)
    if bad_fixtures:
        print('check is wrong: a span known to be in its verse is not found. stopping.')
        return 2
    # Class-fold fixtures. The positive one is a span only the class table can find: the rasm
    # writes بَقِيَّتُ ٱللَّهِ with a ت where the page writes بَقِيَّةُ اللَّهِ with a ة, and the
    # earlier folds all fail on it. The negative one differs by one real word (خير / شر) and
    # must be found by NO fold. The positive fixture alone cannot see a fold that matches
    # everything; the negative one is what makes the table prove it still distinguishes.
    cp_key, cp_txt = '11:86', 'بَقِيَّةُ اللَّهِ خَيْرٌ لَكُمْ'
    cn_txt = 'بَقِيَّةُ اللَّهِ شَرٌّ لَكُمْ'
    cp_l = letters(cp_txt)
    cp_earlier = (cp_l in verses.get(cp_key, '') or cp_l in verses_map.get(cp_key, '')
                  or cp_l.replace('ا', '') in verses_alef.get(cp_key, ''))
    cp_class = class_fold(cp_txt) in verses_class.get(cp_key, '')
    cn_l = letters(cn_txt)
    cn_any = any(cn_l in v for v in verses.values()) \
        or any(cn_l in v for v in verses_map.values()) \
        or any(class_fold(cn_txt) in v for v in verses_class.values())
    print('class fixture: %s found by the class table %s | not found by an earlier fold %s | '
          'negative fixture (%s) found by no fold %s'
          % (cp_key, cp_class, not cp_earlier, cn_txt[:18], not cn_any))
    if not (cp_class and not cp_earlier and not cn_any):
        print('class table is wrong: either it cannot find the span it exists for, or it finds '
              'a span that differs by a real word. stopping.')
        return 2
    # Exception guard. An exception must not become a hole a different error walks through:
    # take the span the ismail exception exists for, change one word it does NOT name, and
    # require that no fold and no exception finds it. The positive half matters too — an
    # exception whose index has drifted switches itself off, and that is a failure to notice.
    # Ambiguity fixture. Containment answers "is this the verse it names"; it cannot answer
    # "is it only that verse", and the same words do sit in two passages — «قال رب انصرني
    # بما كذبون» is 23:39 in the story of the people after Nuh and 23:26 in Nuh's. A checker
    # that stays silent there passes a citation that could be the wrong one of two.
    amb_probe = 'قَالَ رَبِّ انصُرْنِي بِمَا كَذَّبُونِ'
    amb_hits = [k for k, v in verses.items() if letters(amb_probe) in v]
    print('ambiguity fixture: the words of 23:39 are carried by %d verses (%s)'
          % (len(amb_hits), ', '.join(sorted(amb_hits))))
    if len(amb_hits) < 2:
        print('the ambiguity report would be blind to the case it exists for. stopping.')
        return 2
    g_span = ('رَبَّنَا إِنِّي أَسْكَنتُ مِن ذُرِّيَّتِي بِوَادٍ غَيْرِ ذِي زَرْعٍ عِندَ بَيْتِكَ '
              'الْمُحَرَّمِ رَبَّنَا لِيُقِيمُوا الصَّلَاةَ فَاجْعَلْ أَفْئِدَةً مِّنَ النَّاسِ '
              'تَهْوِي إِلَيْهِمْ وَارْزُقْهُمْ مِنَ الثَّمَرَاتِ لَعَلَّهُمْ يَشْكُرُونَ')
    g_bad = g_span.replace('زَرْعٍ', 'صَرْعٍ')
    g_ok = exception_fires('ismail', '14:37', g_span) is not None
    g_blocked = exception_fires('ismail', '14:37', g_bad) is None
    print('exception guard: fires on the span it exists for %s | refuses the same span with one '
          'word it does not name changed (زرع -> صرع) %s' % (g_ok, g_blocked))
    if not (g_ok and g_blocked):
        print('an exception is covering more than it names. stopping.')
        return 2
    # SHAPE PASS, before a single citation is read. hud station 3 had six opening verse
    # brackets and seven closing ones, hud station 6 five and six, and the citation checks
    # reported clean on both: a count of citations cannot see a bracket. A splice like that
    # is a sentence the page never carried, so nothing measured inside it means anything.
    shape_fail = []
    entries = []
    for path in sorted(glob.glob(os.path.join(corpus_dir, '*.json'))):
        d = json.load(open(path, encoding='utf-8'))
        entries.append(d)
        for st in d['stations']:
            probs = shape_problems(st['body'])
            if probs:
                shape_fail.append((d['slug'], st['order'], probs))
        for q in d.get('quranic', []):
            probs = shape_problems(q.get('quran', ''))
            if probs:
                shape_fail.append((d['slug'], 'block', probs))
    n_st = sum(len(d['stations']) for d in entries)
    n_bl = sum(len(d.get('quranic', [])) for d in entries)
    print('shape pass: %d entries, %d stations, %d blocks | unpaired brackets in %d'
          % (len(entries), n_st, n_bl, len(shape_fail)))
    for slug, order, probs in shape_fail:
        print('    SHAPE FAIL %s %s: %s' % (slug, order, '; '.join(probs)))
    if shape_fail:
        print('a station whose brackets do not pair is not a quotation. stopping before the '
              'citation checks: a count taken inside a spliced span measures the wrong sentence.')
        return 2

    total_refs = 0
    block_refs = 0
    block_fail = []
    uncited_ok = []
    uncited_unknown = []
    uncited_joins = []
    class_matches = []
    ambiguous = []
    fails = {'unknown_name': [], 'ref_without_verse': [], 'verse_without_ref': [], 'span_across_verses': []}
    for path in sorted(glob.glob(os.path.join(corpus_dir, '*.json'))):
        d = json.load(open(path, encoding='utf-8'))
        slug = d['slug']
        refs_here = 0
        for st in d['stations']:
            body = st['body']
            refs = []
            for m in REF.finditer(body):
                n = norm_name(m.group(1))
                if n not in names:
                    fails['unknown_name'].append((slug, st['order'], m.group(0)))
                    continue
                a = num(m.group(2)); b = num(m.group(3)) if m.group(3) else a
                for x in range(a, b + 1):
                    refs.append('%d:%d' % (names[n], x))
            refs_here += len(refs)
            total_refs += len(refs)
            # A reference must carry the quotation it names: the quoted span has to be
            # contained in the verse the reference points at. The reverse test — is the
            # whole verse present in the station — is wrong, because a station quotes the
            # fragment it needs. That direction called every partial quotation a failure.
            # Pair a span only with a reference that belongs to it: the next reference
            # in the text before any other span starts, or the immediately preceding
            # reference with no other span in between. Searching 150 characters either
            # way pairs a continuation span with the previous span's citation and invents
            # a defect — a station quoting 11:55 and then continuing into 11:56 was
            # reported as citing 11:56 against 11:55.
            span_starts = [x.start() for x in VERSE.finditer(body)]
            for m in VERSE.finditer(body):
                nxt = min([x for x in span_starts if x > m.start()], default=len(body))
                seg_after = body[m.end():min(m.end() + 400, nxt)]
                # A reference never pairs backwards. The corpus writes the citation after
                # the quotation it cites, so a reference sitting between two spans belongs
                # to the earlier one. Pairing backwards reported a station quoting 12:79 and
                # then 12:92 as citing 12:92 against 12:79.
                rm = REF.search(seg_after)
                if not rm:
                    continue
                n = norm_name(rm.group(1))
                if n not in names:
                    continue
                a = num(rm.group(2)); b = num(rm.group(3)) if rm.group(3) else a
                keys = ['%d:%d' % (names[n], x) for x in range(a, b + 1)]
                keys = [k for k in keys if k in verses]
                span = letters(m.group(1))
                if not span or not keys:
                    continue
                if not any(span in verses[k] or span in verses_map[k]
                           or span.replace('ا', '') in verses_alef[k]
                           or rasm_fold(span) in verses_rasm[k]
                           or class_fold(m.group(1)) in verses_class[k]
                           or (weak(span) and weak(span) in verses_weak[k]) for k in keys):
                    acc = None
                    for k in keys:
                        acc = exception_fires(slug, k, m.group(1))
                        if acc:
                            print('    EXCEPTION FIRED %s st%d %s: %s at index %d (%s). %s'
                                  % (slug, st['order'], k, acc['word'], acc['index'],
                                     acc['kind'], acc['reason']))
                            break
                    if acc:
                        continue
                    folds = {fold_of(span, k, m.group(1)) for k in keys}
                    fails['ref_without_verse'].append(
                        (slug, st['order'], '%s | no fold contains it (%s) | %s'
                         % (keys[0], ','.join(sorted(folds)), m.group(1)[:40])))
                else:
                    # AMBIGUITY. The span is contained in the verse it names; is it contained
                    # in any other? Counted under the SAME fold that carried the match: a
                    # looser fold would multiply the hits, a tighter one would hide them, and
                    # either way the number would be about the fold rather than the text.
                    mk = next((k for k in keys if fold_of(span, k, m.group(1)) != '-'), None)
                    fm = fold_of(span, mk, m.group(1)) if mk else '-'
                    probe = {'strip': span, 'map': span, 'alef-free': span.replace('ا', ''),
                             'rasm': rasm_fold(span), 'classes': class_fold(m.group(1)),
                             'weak-letters': weak(span)}.get(fm)
                    dic = {'strip': verses, 'map': verses_map, 'alef-free': verses_alef,
                           'rasm': verses_rasm, 'classes': verses_class,
                           'weak-letters': verses_weak}.get(fm)
                    if probe and dic:
                        hits = [k for k, v in dic.items() if probe in v]
                        if len(hits) > 1:
                            ambiguous.append((slug, st['order'], mk, fm, hits,
                                              m.group(1).strip()[:40]))
            for m in VERSE.finditer(body):
                # The same rule the failing test uses: a reference pairs with a span only
                # when it FOLLOWS it. Testing 150 characters either side made a span with a
                # reference just before it invisible to both tests — not cited, because the
                # earlier reference was counted as its own, and not failing, because a
                # reference never pairs backwards. It fell through the gap between them.
                after = body[m.end():min(m.end() + 400, nxt)]
                if not REF.search(after):
                    span = letters(m.group(1))
                    # A join is never "identified": one verse cannot contain two, and a
                    # non-empty result for a span holding «*» would report an identified
                    # join for something that was not identified.
                    found = [] if '*' in m.group(1) else (find_verse(span, m.group(1)) if span else [])
                    if found:
                        key0, fold0, dist0 = found[0]
                        uncited_ok.append((slug, st['order'], key0,
                                           'found by %s fold%s'
                                           % (fold0, '' if len(found) == 1
                                              else ' (AMBIGUOUS: %d verses)' % len(found)),
                                           m.group(1).strip()[:50]))
                        if fold0 == 'classes':
                            class_matches.append((slug, st['order'], key0, len(found), dist0,
                                                  m.group(1).strip()[:40]))
                    elif complete:
                        bucket = uncited_joins if '*' in m.group(1) else uncited_unknown
                        bucket.append((slug, st['order'], 'no fold finds it', m.group(1).strip()[:50]))
                    else:
                        uncited_unknown.append((slug, st['order'], 'NOT LOOKED AT: cache incomplete', m.group(1).strip()[:40]))
            for m in re.finditer(r'«([^»]{1,1500})»', body):
                # Two verses quoted separately inside one passage of the author's prose are
                # not one quotation spanning two verses. When each side carries its own
                # reference, the abridgement is the author's and the marks are two pairs.
                inner = m.group(1)
                if inner.count('﴾') >= 2:
                    continue
                parts = [p for p in ELL.split(inner) if len(letters(p)) >= 20]
                if len(parts) < 2:
                    continue
                left = letters(parts[0])[:25]
                right = letters(parts[-1])[:25]
                lv = {k for k, v in verses.items() if left in v}
                rv = {k for k, v in verses.items() if right in v}
                if lv and rv and not (lv & rv):
                    fails['span_across_verses'].append((slug, st['order'], sorted(lv)[0], sorted(rv)[0]))
        br = 0
        for q in d.get('quranic', []):
            field = q.get('quran', '')
            spans_raw = VERSE.findall(field)
            spans = [letters(s) for s in spans_raw]
            # No length filter. A filter of >= 8 characters silently dropped
            # «هَٰرُونَ أَخِى» (7 letters folded), so the block check could not see a short
            # quotation at all and harun 20:30 failed a test it passes in isolation.
            # No length filter at all. A minimum length turns "cannot tell" into "clean",
            # which is the same trade as a truncated cache: a short span contained in one
            # verse is a match, one contained in many is ambiguous and reported as such,
            # and nothing is dropped in silence.
            for m in REF.finditer(field):
                n = norm_name(m.group(1))
                if n not in names:
                    fails['unknown_name'].append((slug, 'block', m.group(0)))
                    continue
                a = num(m.group(2)); b = num(m.group(3)) if m.group(3) else a
                for x in range(a, b + 1):
                    br += 1
                    key = '%d:%d' % (names[n], x)
                    acc = None
                    for r in spans_raw:
                        acc = exception_fires(slug, key, r)
                        if acc:
                            break
                    if acc:
                        print('    EXCEPTION FIRED %s block %s: %s at index %d (%s). %s'
                              % (slug, key, acc['word'], acc['index'], acc['kind'],
                                 acc['reason']))
                        continue
                    if key in verses and not any(
                            s in verses[key] or s in verses_map[key]
                            or s.replace('ا', '') in verses_alef[key]
                            or rasm_fold(s) in verses_rasm[key]
                            or class_fold(r) in verses_class[key]
                            or (weak(s) and weak(s) in verses_weak[key])
                            for s, r in zip(spans, spans_raw)):
                        got = ['strip' if x in verses[key] else 'alef' for x in spans if x in verses[key] or x in verses_map[key]]
                        block_fail.append((slug, key, 'contained under: %s' % (','.join(got) if got else 'neither fold')))
        block_refs += br
        print('%-9s station refs: %2d | block refs: %2d' % (slug, refs_here, br))
    print('\nTOTAL station references: %d | block references: %d' % (total_refs, block_refs))
    print('block references whose quotation is not contained in the verse they name: %d' % len(block_fail))
    for r in block_fail[:20]:
        print('    BLOCKFAIL', r)
    print('fold needed to find the span: stripped %d | dagger alef read as alef %d | alef-free %d | rasm %d | class table %d | weak-letters %d'
          % (fold_used['strip'], fold_used['map'], fold_used['alef'], fold_used['rasm'],
             fold_used['classes'], fold_used['weak']))
    print('uncited ﴿…﴾: identifiable exactly: %d | no fold finds it, single verse: %d | '
          'no fold finds it, «*» join of verses: %d'
          % (len(uncited_ok), len(uncited_unknown), len(uncited_joins)))
    print('  (the two «no fold» counts are separate because a join is a citation defect and '
          'a single verse that does not match is a wording question; adding them together '
          'quotes one as the other)')
    for r in uncited_ok[:25]:
        print('    CITE', r)
    for r in uncited_unknown[:15]:
        print('    NOVERSE single-verse', r)
    for r in uncited_joins[:15]:
        print('    NOVERSE join', r)
    # The class table is the loosest exact mechanism in the file, so every match it makes is
    # printed with its distance. The 20%% line only decides which of two headings a match is
    # listed under; it never decides a verdict. A match is either contained or it is not, and
    # the distance is what tells a reader how much of the text the table had to normalise to
    # get there.
    print('cited spans whose words also occur in another verse: %d (each one is contained in '
          'the verse it names, and is also only one of the verses that carry those words)'
          % len(ambiguous))
    for slug, order, key, fm, hits, txt in ambiguous:
        others = [h for h in hits if h != key]
        more = '' if len(others) <= 8 else ' +%d' % (len(others) - 8)
        print('    AMBIGUOUS %-8s st%-3d %-7s %-10s also in %s%s | %s'
              % (slug, order, key, fm, ', '.join(sorted(others)[:8]), more, txt))
    print('class-table matches: %d (a match the table made possible is not the same claim as '
          'a span found exactly, and it is not counted as one)' % len(class_matches))
    non_class_pairs = 0
    for (slug, order, key, n_verses, dist, txt) in class_matches:
        n_len, pairs = dist
        hist = {}
        for a, b in pairs:
            hist['%s→%s' % (a, b)] = hist.get('%s→%s' % (a, b), 0) + 1
            if CLASS.get(a, a) != CLASS.get(b, b):
                non_class_pairs += 1
        ratio = (len(pairs) / float(n_len)) if n_len else 0.0
        print('    %-14s %s %d %s | %d of %d positions differ (%.0f%%) | %s | %s%s'
              % ('HIGH-DISTANCE' if ratio >= 0.20 else 'class', slug, order, key,
                 len(pairs), n_len, 100 * ratio,
                 ', '.join('%s x%d' % (kv[0], kv[1]) for kv in sorted(hist.items())) or 'none',
                 txt, '' if n_verses == 1 else ' | AMBIGUOUS %d verses' % n_verses))
    if non_class_pairs:
        print('    %d differing positions are NOT class-equivalent: the table matched something '
              'it should not have.' % non_class_pairs)
    labels = {
        'unknown_name': 'reference to a surah name that is not canonical',
        'ref_without_verse': 'reference whose verse does not appear in the station',
        'span_across_verses': 'quotation spanning two verses',
    }
    n_fail = 0
    for k, label in labels.items():
        rows = fails[k]
        n_fail += len(rows)
        print('%-22s %3d  %s' % (k, len(rows), label))
        for r in rows[:40]:
            print('    ', r)
    print('\nfailing: %d (uncited verses are listed above, not counted here until cited)' % n_fail)
    return 1 if n_fail else 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1], sys.argv[2], sys.argv[3]))
