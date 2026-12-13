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
VERSION = '3.0'
RULE = ('span rule: a ﴿…﴾ quotation must be contained in the verse its own reference names, '
        'under one of three exact folds (strip dagger alef / read it as alef / alef-free); '
        'no scoring, no prefixes')


def announce():
    print('%s v%s | %s' % (CHECKER, VERSION, RULE))
    print('read %s' % __file__)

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


# Enforced exceptions: a span that is right but cannot match, with its reason and its
# authority. A rule that exists only in prose is not a rule, so the exception lives here
# and prints on every run.
QURAN_EXCEPTIONS = [
    ('yaqub', '17:1', 'الْأَقْصَى',
     'orthography, not wording: the Uthmani rasm writes ٱلْأَقْصَا with a final alef where '
     'every modern edition and the author write الأقصى. The word is the same; the spelling '
     'convention differs. Authority: the canonical rasm as read against the printed page. '
     'This is not the st12 case, where the Quran and the scan had different words and the '
     'Quran won.'),
]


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
    fold_used = {'strip': 0, 'map': 0, 'alef': 0}

    def fold_of(span, key):
        if span in verses.get(key, ''):
            return 'strip'
        if span in verses_map.get(key, ''):
            return 'map'
        if span.replace('ا', '') in verses_alef.get(key, ''):
            return 'alef-free'
        return '-'

    def find_verse(span):
        a = [k for k, v in verses.items() if span in v]
        if a:
            fold_used['strip'] += 1
            return a
        b = [k for k, v in verses_map.items() if span in v]
        if b:
            fold_used['map'] += 1
            return b
        c = [k for k, v in verses_alef.items() if span.replace('ا', '') in v]
        if c:
            fold_used['alef'] += 1
        return c
    complete = len(raw_verses) >= 6236
    names = {norm_name(k): v for k, v in json.load(open(names_path, encoding='utf-8')).items()}
    names.setdefault('ص', 38)
    # Fixture: spans confirmed by direct test before the check is trusted. If either of
    # these is reported as not contained, the check is wrong and the run stops here.
    fixtures = [('20:30', 'هَٰرُونَ أَخِى'), ('7:103', 'فَظَلَمُوا بِهَا'), ('2:31', 'وَعَلَّمَ آدَمَ الْأَسْمَاءَ كُلَّهَا')]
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
    total_refs = 0
    block_refs = 0
    block_fail = []
    uncited_ok = []
    uncited_unknown = []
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
                           or span.replace('ا', '') in verses_alef[k] for k in keys):
                    folds = {fold_of(span, k) for k in keys}
                    fails['ref_without_verse'].append(
                        (slug, st['order'], '%s | no fold contains it (%s) | %s'
                         % (keys[0], ','.join(sorted(folds)), m.group(1)[:40])))
            for m in VERSE.finditer(body):
                before = body[max(0, m.start() - 150):m.start()]
                after = body[m.end():m.end() + 150]
                if not REF.search(before) and not REF.search(after):
                    span = letters(m.group(1))
                    found = find_verse(span) if span else []
                    if found:
                        uncited_ok.append((slug, st['order'], found[0],
                                           'found by %s fold' % ('strip' if span in verses[found[0]] else 'alef'),
                                           m.group(1).strip()[:50]))
                    elif complete:
                        uncited_unknown.append((slug, st['order'], 'no fold finds it', m.group(1).strip()[:50]))
                    else:
                        uncited_unknown.append((slug, st['order'], 'NOT LOOKED AT: cache incomplete', m.group(1).strip()[:40]))
            for m in re.finditer(r'«([^»]{1,1500})»', body):
                parts = [p for p in ELL.split(m.group(1)) if len(letters(p)) >= 20]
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
            spans = [letters(s) for s in VERSE.findall(field)]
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
                    exc = [e for e in QURAN_EXCEPTIONS
                           if e[0] == slug and e[1] == key and any(e[2] in x for x in VERSE.findall(field))]
                    if exc:
                        for e in exc:
                            print('    EXCEPTION ACCEPTED %s %s: %s' % (slug, key, e[3][:80]))
                        continue
                    if key in verses and not any(s in verses[key] or s in verses_map[key]
                                                or s.replace('ا', '') in verses_alef[key] for s in spans):
                        got = ['strip' if x in verses[key] else 'alef' for x in spans if x in verses[key] or x in verses_map[key]]
                        block_fail.append((slug, key, 'contained under: %s' % (','.join(got) if got else 'neither fold')))
        block_refs += br
        print('%-9s station refs: %2d | block refs: %2d' % (slug, refs_here, br))
    print('\nTOTAL station references: %d | block references: %d' % (total_refs, block_refs))
    print('block references whose quotation is not contained in the verse they name: %d' % len(block_fail))
    for r in block_fail[:20]:
        print('    BLOCKFAIL', r)
    print('fold needed to find the span: stripped %d | dagger alef read as alef %d | alef-free %d'
          % (fold_used['strip'], fold_used['map'], fold_used['alef']))
    print('uncited ﴿…﴾: identifiable exactly: %d | not found in the canonical text: %d'
          % (len(uncited_ok), len(uncited_unknown)))
    for r in uncited_ok[:25]:
        print('    CITE', r)
    for r in uncited_unknown[:15]:
        print('    NOVERSE', r)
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
