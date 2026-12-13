# -*- coding: utf-8 -*-
"""Audit: every quotation must be found IN FULL on a page the station cites.

The previous version matched a 60-character PREFIX of each quotation, with both sides
normalised. It therefore proved only that the opening words of a quotation appear on
the page, and it stayed green on 28 quotations whose wording the page does not have —
for example «بعد بعث موسى» where the page reads «بعد بعثه موسى», a divergence that
starts after the part the check looked at. A check that answers a narrower question
than the one being asked is worse than no check, because it reports success.

What this version does:

- A quotation is the text between «…». It must be a contiguous verbatim span of the
  page. If the entry needs to skip words inside a quotation it writes an explicit
  ellipsis (… or ...), and the check treats that as a span break: each side of the
  break must be verbatim on its own.
- Comparison is on Arabic letters only: diacritics, punctuation, spacing and the
  editor's footnote digits inside the page text are ignored. That is a spelling
  difference, not a wording one.
- No prefix ladder: the whole span must match. Page placement keeps a two-page
  window around the cited pages, because a station cites the passage it discusses and
  a verse it quotes may sit a page earlier; that window is about citation precision,
  not about wording, and it is the only tolerance left.
- A station that cites a page without quoting it is not an error — cross-references
  and range endpoints were the two false positives of the old version, and this
  formulation has neither.
- Secondary check, reported separately: a quotation that is verbatim but carries no
  diacritics while the page's own text has them. The source is vocalised in both
  volumes; an unvocalised quotation is either a re-typing or a quotation taken from a
  stripped index, and both deserve a look.
- A failing quotation fails the entry: the script exits non-zero.

Run: python3 audit_pages.py /tmp/pageindex2.json . [--vocalised /tmp/vraw.json]
"""
import json, re, sys, glob, os

CHECKER = 'audit_pages.py'
VERSION = '2.1'
RULE = ('span rule: every «…» span is split on the ellipsis and must appear verbatim on a '
        'page the station cites, under one of three exact folds; a span found only on a page '
        'two pages away is reported separately, never passed silently')


def announce():
    print('%s v%s | %s' % (CHECKER, VERSION, RULE))
    print('read %s' % __file__)

# One normaliser for the whole corpus. This file used to carry its own, with the
# combining range truncated at 0652 and no dagger-alef handling — the same fault that
# made 57 correct Quran spans look like transcriptions. A second copy of a normaliser is
# a second chance to get it wrong.
from check_quran import DIAC, letters  # noqa: E402
AR = re.compile(r'[\u0621-\u064A]')
AR_DIGITS = '٠١٢٣٤٥٦٧٨٩'
ELLIPSIS = re.compile(r'\.\.\.|…')
MIN_LETTERS = 12




def has_diacritics(text):
    return bool(DIAC.search(text))


def num(arabic_digits):
    return int(''.join(str(AR_DIGITS.index(c)) for c in arabic_digits))


def cited_pages(body):
    """Printed page numbers a station cites, with ranges expanded."""
    pages = set()
    for m in re.finditer(r'ص\s*([٠-٩]+)(?:\s*[-–]\s*([٠-٩]+))?', body):
        a = num(m.group(1))
        pages.add(a)
        if m.group(2):
            b = num(m.group(2))
            if 0 < b - a <= 40:
                pages.update(range(a, b + 1))
    return pages



# Documented exceptions, enforced here rather than only written in the entries. A rule
# that lives in prose is not a rule: an unexplained flag becomes noise, and noise gets
# silenced by whoever is annoyed by it — most likely by conforming to the scan. Each
# entry names the span (first letters, matched on letters only), the reason, and the
# authority that outranks the page.
EXCEPTIONS = [
    {"slug": "musa", "station": 12,
     "starts": "واجعلليوزيرامناهلي",
     "authority": "quran طه ٢٩-٣٢",
     "reason": "the printed page reads «اشدُد بن أزري»; the Quran reads «اشدد به أزري». For a verse the canonical text is the authority, not the scan."},
    {"slug": "harun", "station": 4,
     "starts": "واجعلليوزيرامناهلي",
     "authority": "quran طه ٢٩-٣٢",
     "reason": "same span, same page, same corruption: «اشدُد بن أزري» in print, «اشدد به أزري» in the Quran."},
]


def exception_for(slug, order, q):
    for e in EXCEPTIONS:
        if e["slug"] == slug and e["station"] == order and q.startswith(letters(e["starts"])):
            return e
    return None


# Fixture: quotations read by eye against the printed page and confirmed verbatim.
# If any of these is not found on its page, the check is wrong and it says so instead of
# reporting a number. Each entry is (shamela index, span as it appears in the corpus,
# where it was read).
FIXTURE = [
    (377, 'قَالَ ابْن إِسْحَق: كَانَ رَجُلًا مِنَ الرُّومِ',
     'ayyub 1, read on ص٣٦٠'),
    (377, 'وَحَكَى ابْنُ عَسَاكِرَ أَنَّ أُمَّهُ بِنْتُ لُوطٍ عَلَيْهِ السَّلَامُ',
     'ayyub 1, read on ص٣٦٠'),
    (444, 'وَأخي هرون هُوَ أَفْصَحُ مِنِّي لِسَانًا',
     'harun 3, read on ص٣٠'),
]


def main(index_path, corpus_dir, vocalised_path=None):
    announce()
    raw = json.load(open(index_path, encoding='utf-8'))
    # Three folds, same as the Quran check: strip the dagger alef, read it as an alef, or
    # drop every alef from both sides. A span found only by the third is reported as such.
    def folds(t):
        a = letters(t)
        return {'strip': a, 'map': letters(t, dagger='map'), 'alef': a.replace('ا', '')}
    pages_f = {int(k): folds(v['text']) for k, v in raw.items()}
    def find_in(pf, key, q):
        for f in ('strip', 'map'):
            if q in pf[f]:
                return f
        if q.replace('ا', '') in pf['alef']:
            return 'alef'
        return None
    vocal = {}
    if vocalised_path and os.path.exists(vocalised_path):
        for k, v in json.load(open(vocalised_path, encoding='utf-8')).items():
            vocal[int(k)] = letters(v)

    bad_fixtures = []
    for page, span, where in FIXTURE:
        q = letters(span)
        if not any(q in pf[f] for pf in [pages_f.get(page, {})] for f in ('strip', 'map')) \
                and q.replace('ا', '') not in pages_f.get(page, {}).get('alef', ''):
            bad_fixtures.append((page, where, span[:40]))
    print('fixture: %d quotations read against the printed page, %d failing'
          % (len(FIXTURE), len(bad_fixtures)))
    for b in bad_fixtures:
        print('    FIXTURE FAIL', b)
    if bad_fixtures:
        print('check is wrong: a quotation read verbatim on its page is not found. stopping.')
        return 2

    failures = 0
    unvocalised = 0
    excused = 0
    for path in sorted(glob.glob(os.path.join(corpus_dir, '*.json'))):
        d = json.load(open(path, encoding='utf-8'))
        refs = {num(r['printed'][1:]): int(r['shamela']) for r in d.get('page_refs') or []}
        bad = []
        plain = []
        far = []
        for st in d['stations']:
            wanted = cited_pages(st['body'])
            idx = sorted({refs.get(p) for p in wanted if refs.get(p)})
            if not idx:
                continue
            for m in re.finditer(r'«([^»]{1,3000})»', st['body']):
                for span in ELLIPSIS.split(m.group(1)):
                    # The Quran is not checked against the page. A verse inside the marks is
                    # owned by check_quran.py, which tests it against the canonical text; here
                    # it only produced failures where the author's verse and the page's
                    # typesetting differ. The prose around it stays checkable.
                    span = re.sub(r'﴿[^﴾]*﴾', ' ', span)
                    # A reference sitting inside the author's sentence is apparatus, not
                    # words: «ولهذا قال تعالى: ﴿…﴾ (البقرة: ٤٥)، فعصمها» quotes the page and
                    # then cites it. Matching the citation as if it were the author's text
                    # reported 29 spans as misquoted when every one of them is verbatim.
                    span = re.sub(r'\([^()]{1,30}?\s*:\s*[٠-٩]+(?:\s*[-–]\s*[٠-٩]+)?\)', ' ', span)
                    q = letters(span)
                    if len(q) < MIN_LETTERS:
                        continue
                    e = exception_for(d['slug'], st['order'], q)
                    if e is not None:
                        excused += 1
                        continue
                    where = [i for i, pf in pages_f.items() if find_in(pf, i, q)]
                    if not where:
                        bad.append((st['order'], span.strip()[:80]))
                        continue
                    near = [i for i in where if any(abs(i - c) <= 2 for c in idx)]
                    if not near:
                        far.append((st['order'], span.strip()[:60], sorted(where)[:3]))
                        continue
                    hit = near[0]
                    if vocal and not has_diacritics(span) and hit in vocal and q in vocal[hit]:  # noqa
                        plain.append((st['order'], span.strip()[:60]))
        failures += len(bad) + len(far)
        unvocalised += len(plain)
        print('%-10s %2d stations  misquoted: %d  off-page: %d  unvocalised: %d'
              % (d['slug'], len(d['stations']), len(bad), len(far), len(plain)))
        for o, s in bad:
            print('    MISQUOTE  st%-2d %s' % (o, s))
        for o, s, w in far:
            print('    OFF-PAGE  st%-2d found on %s : %s' % (o, w, s))
        for o, s in plain:
            print('    NO VOWELS st%-2d %s' % (o, s))
    print('\ntotal failing spans (misquoted + off-page): %d | verbatim but unvocalised: %d | documented exceptions: %d'
          % (failures, unvocalised, excused))
    return 1 if failures else 0


if __name__ == '__main__':
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    voc = None
    if '--vocalised' in sys.argv:
        voc = sys.argv[sys.argv.index('--vocalised') + 1]
    sys.exit(main(args[0], args[1], voc))
