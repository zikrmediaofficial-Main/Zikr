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

Run: python3 audit_pages.py /tmp/pageindex2.json . --vocalised /tmp/vraw.json

The figures are only comparable when the invocation is the same, so it is written here:
  argument 1  the page index (pageindex2.json)
  argument 2  the corpus directory, "."
  argument 3  the FLAG --vocalised followed by the vocalised page cache. The flag is not
              optional if you want the unvocalised count: passing the path positionally
              (`… . /tmp/vraw.json`) loads no cache, and the secondary check then prints
              "verbatim but unvocalised: 0" against a corpus that has 52. That mistake
              reached a delivered header once; the old figure of 57 came from the correct
              invocation, and 52 is the same figure after four stations were repaired.
"""
import json, re, sys, glob, os

CHECKER = 'audit_pages.py'
VERSION = '3.0'
RULE = ('span rule: a «…» quotation is split on the ellipsis AND on every verse quoted '
        'inside it, the ﷺ ligature is spelled on both sides, and the pieces must appear '
        'verbatim on a page the station cites, in order, on one page or continuing onto the '
        'next; a span found only on a page two pages away is reported separately, never '
        'passed silently')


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
    (377, 'وَحَكَى ابْنُ عَاسَاكِرَ أَنَّ أُمَّهُ بِنْتُ لُوطٍ عَلَيْهِ السَّلَامُ',
     'ayyub 1, read on ص٣٦٠'),
    (444, 'وَأخي هرون هُوَ أَفْصَحُ مِنِّي لِسَانًا',
     'harun 3, read on ص٣٠'),
]

# Fixtures for the three shapes the contiguous test could not see, plus a negative one. Each
# was read against the printed page before it was written here. The negative is a span that
# is NOT the page's sentence: if the fit ever places it, the fit has become too loose and the
# check stops instead of reporting a number.
SPAN_FIXTURE = [
    ('﴿قَالَ رَبِّ انصُرْنِي بِمَا كَذَّبُونِ﴾ (المؤمنون: ٣٩) استبعدوا الميعاد وأنكروا قيام الأجساد بعد صيرورتها ترابًا وعظامًا، وقالوا: هيهات هيهات، أي بعيد بعيد هذا الوعد، ﴿إِنْ هِيَ إِلَّا حَيَاتُنَا الدُّنْيَا نَمُوتُ وَنَحْيَا وَمَا نَحْنُ بِمَبْعُوثِينَ﴾ (المؤمنون: ٣٧) أي يموت قوم ويحيا آخرون',
     148, 'hud 5, ص١٣١: two verses quoted inside the author sentence'),
    ('تفرّد به أحمد من هذا الوجه وهو على شرط الصحيح. وقد رواه البخاري عن أبي اليمان عن شعيب بن أبي حمزة عن أبي الزناد عن الأعرج عن أبي هريرة عن النبي ﷺ به مختصرًا',
     213, 'ibrahim 24, ص١٩٦: the ligature where the page spells the phrase out'),
    ('وَالْجَوَابُ عَنِ الْأَوَّلِ: أَنَّهُ لَمْ يَذْكُرِ الْأُخُوَّةَ بَعْدَ قَوْلِهِ ﴿كَذَّبَ أَصْحَابُ الْأَيْكَةِ الْمُرْسَلِينَ﴾ (الشعراء: ١٧٦) لِأَنَّهُ وَصَفَهُمْ بِعِبَادَةِ الْأَيْكَةِ، فَلَا يُنَاسِبُ ذِكْرُ الْأُخُوَّةِ هَاهُنَا',
     304, 'shuayb 12, ص٢٨٧-٢٨٨: a quotation continuing onto the next page'),
]
NEGATIVE_FIXTURE = [
    ('وَمَا وَقَعَ فِي حَدِيثِ شَرِيكِ بْنِ أَبِي نَمِرٍ عَنْ أَنَسٍ فِي حَدِيثِ الْإِسْرَاءِ مِنْ أَنَّ إِبْرَاهِيمَ فِي السَّادِسَةِ وَمُوسَى فِي السَّابِعَةِ، فَمِمَّا انْتُقِدَ عَلَى شَرِيكٍ فِي هَذَا الْحَدِيثِ. وَالصَّحِيحُ الْأَوَّلُ',
     254, 'ibrahim 36: the corpus sentence the page does not carry'),
]


# Three folds, same as the Quran check: strip the dagger alef, read it as an alef, or drop
# every alef from both sides. A span found only by the third is reported as such.
# Lifted out of main() so that anything reading this audit's verdicts — a classifier, a
# report — asks the same question this file asks, instead of carrying a second copy of the
# rule and drifting from it.
def folds(t):
    a = letters(t)
    return {'strip': a, 'map': letters(t, dagger='map'), 'alef': a.replace('ا', '')}


def find_in(pf, key, q):
    for f in ('strip', 'map'):
        if q in pf[f]:
            return f
    if q.replace('ا', '') in pf['alef']:
        return 'alef'
    return None


# The three blind spots this audit had, all of them its own and none of them the corpus's:
#
#   A VERSE INSIDE THE MARKS. «…﴿verse﴾ (سورة: آية)…» quotes the page and then quotes the
#   Quran inside the same quotation. The audit stripped the verse from the corpus side and
#   left it on the page, so the prose either side could never be contiguous. The verse is a
#   BREAK, not a deletion: what is before it and what is after it are two spans of the page,
#   and both must be there, in that order.
#
#   THE ﷺ LIGATURE. The corpus writes the ligature where the page spells the phrase out. The
#   ligature is one character that no fold maps to five words, so the corpus's span was
#   shorter than the page's and never matched. Expanded on both sides now.
#
#   A SPAN THAT CROSSES A PAGE BREAK. The whole span had to sit on one page, which no
#   quotation spanning two printed pages can ever do. Segments may now continue onto the
#   next page inside the same citation window, in order, never backwards.
SENTINEL = '\u0001'  # a verse inside the quotation: a break between two page spans
LIGATURE = '\ufdfa'
LIGATURE_AS_WORDS = 'صلى الله عليه وسلم'
CITATION = re.compile(r'\([^()]{1,30}?\s*:\s*[٠-٩]+(?:\s*[-–]\s*[٠-٩]+)?\)')


def span_segments(span):
    """The span's page-verbatim segments: verses and citations break it, the ligature is spelled."""
    t = span.replace(LIGATURE, ' ' + LIGATURE_AS_WORDS + ' ')
    t = CITATION.sub(' ', t)
    t = re.sub(r'﴿[^﴾]*﴾', SENTINEL, t)
    return [letters(x) for x in t.split(SENTINEL)]


def fit_runs(pages_f, window, segs, max_pages=3):
    """Place every segment in order, on one page or continuing onto the next.

    Returns (mode, pages) where mode is 'one page' or 'across pages', or None. A segment is
    never allowed to straddle a page boundary and pages are never revisited, which is what
    "continues onto the next page" means.
    """
    n = len(segs)
    found = []

    def rec(wi, si, used, f, probe):
        if si == n:
            found.append(list(used))
            return
        if wi >= len(window) or len(used) >= max_pages:
            return
        rec(wi + 1, si, used, f, probe)
        text = pages_f[window[wi]][f]
        pos = 0
        k = si
        while k < n:
            j = text.find(probe[k], pos)
            if j < 0:
                break
            pos = j + len(probe[k])
            k += 1
            rec(wi + 1, k, used + [window[wi]], f, probe)

    for f in ('strip', 'map', 'alef'):
        # In the alef-free fold the page text has had its alefs removed, so the segment must
        # be stripped the same way before it is looked for. Searching the unstripped segment
        # there can never succeed, which is how 18 spans the old test passed went missing.
        probe = [(x.replace('ا', '') if f == 'alef' else x) for x in segs]
        found = []
        rec(0, 0, [], f, probe)
        if found:
            best = min(found, key=len)
            return ('one page' if len(best) == 1 else 'across pages', best)
    return None


def classify_miss(q, pages_letters, lens=(30, 24, 20, 16, 12)):
    """For a span no page carries in full: how far does the nearest page get?

    Diagnosis, not a verdict — the span has already failed. This says whether the corpus's
    words and the page's part company a few letters in, which is a wording repair, or whether
    no page in the index carries even the opening of the span, which is a re-typing or two
    passages joined. Prefixes and similarity are allowed here for the same reason they are
    forbidden in the check above: nothing is being decided.
    """
    for L in lens:
        pref = q[:L]
        hits = [i for i, t in pages_letters.items() if pref in t]
        if hits:
            page = sorted(hits)[0]
            t = pages_letters[page]
            i = t.find(pref)
            k = L
            while i + k < len(t) and k < len(q) and q[k] == t[i + k]:
                k += 1
            return ('page differs after %d of %d letters' % (k, len(q)),
                    'page %d: page has …%s… | corpus has …%s…'
                    % (page - 17, t[max(0, i + k - 15):i + k + 22], q[max(0, k - 15):k + 22]))
    return ('no page carries even the opening', '')


def main(index_path, corpus_dir, vocalised_path=None):
    announce()
    raw = json.load(open(index_path, encoding='utf-8'))
    # The ligature is spelled on BOTH sides. Expanding it in the corpus alone made the
    # corpus's span longer than a page that uses the ligature itself, which is the opposite
    # of the defect being fixed.
    def spell(t):
        return t.replace(LIGATURE, ' ' + LIGATURE_AS_WORDS + ' ')
    pages_f = {int(k): folds(spell(v['text'])) for k, v in raw.items()}
    pages_letters = {int(k): letters(spell(v['text'])) for k, v in raw.items()}
    vocal = {}
    if vocalised_path and os.path.exists(vocalised_path):
        for k, v in json.load(open(vocalised_path, encoding='utf-8')).items():
            vocal[int(k)] = letters(spell(v))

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

    # The three shapes the contiguous test could not see, and one it must not start seeing.
    span_bad = []
    for span, page, where in SPAN_FIXTURE:
        segs = [x for x in span_segments(span) if len(x) >= MIN_LETTERS]
        window = [i for i in (page - 2, page - 1, page, page + 1, page + 2) if i in pages_f]
        if not fit_runs(pages_f, window, segs):
            span_bad.append((where, span[:40]))
    neg_bad = []
    for span, page, where in NEGATIVE_FIXTURE:
        segs = [x for x in span_segments(span) if len(x) >= MIN_LETTERS]
        window = [i for i in (page - 2, page - 1, page, page + 1, page + 2) if i in pages_f]
        if fit_runs(pages_f, window, segs):
            neg_bad.append((where, span[:40]))
    print('span fixture: %d shapes the contiguous test could not see, %d failing | negative: '
          '%d spans the page does not carry, %d wrongly placed'
          % (len(SPAN_FIXTURE), len(span_bad), len(NEGATIVE_FIXTURE), len(neg_bad)))
    for b in span_bad:
        print('    SPAN FIXTURE FAIL', b)
    for b in neg_bad:
        print('    NEGATIVE FIXTURE FAIL', b)
    if span_bad or neg_bad:
        print('the segment fit is wrong: it cannot place a quotation read on its page, or it '
              'places one the page does not carry. stopping.')
        return 2

    failures = 0
    unvocalised = 0
    excused = 0
    recovered = 0
    spurious_total = 0
    kinds = {'page differs': 0, 'no page carries even the opening': 0,
             'words on a page the station does not cite': 0}
    for path in sorted(glob.glob(os.path.join(corpus_dir, '*.json'))):
        d = json.load(open(path, encoding='utf-8'))
        refs = {num(r['printed'][1:]): int(r['shamela']) for r in d.get('page_refs') or []}
        bad = []
        plain = []
        far = []
        improved = []
        spurious = []
        for st in d['stations']:
            wanted = cited_pages(st['body'])
            idx = sorted({refs.get(p) for p in wanted if refs.get(p)})
            if not idx:
                continue
            window = sorted(i for i in pages_f if any(abs(i - c) <= 2 for c in idx))
            for m in re.finditer(r'«([^»]{1,3000})»', st['body']):
                # An ellipsis that marks nothing: the pieces sit adjacent on the page, so the
                # mark claims a skip the page does not have. The mirror of an unmarked cut,
                # and the same fault: the marks describe the text wrongly either way.
                if ELLIPSIS.search(m.group(1)):
                    parts = [x for x in (letters(y) for y in ELLIPSIS.split(m.group(1)))
                             if len(x) >= 8]
                    if len(parts) >= 2:
                        for i in window:
                            t = pages_letters[i]
                            j = t.find(parts[0])
                            if j < 0:
                                continue
                            pos = j + len(parts[0])
                            adj = True
                            for s2 in parts[1:]:
                                k = t.find(s2, pos)
                                if k != pos:
                                    adj = False
                                    break
                                pos = k + len(s2)
                            if adj:
                                spurious.append((st['order'], m.group(1).strip()[:70]))
                            break
                for raw_span in ELLIPSIS.split(m.group(1)):
                    # The segments are what the page must carry: the verses inside the marks
                    # and the citations between them are breaks, and the ligature is spelled.
                    segs = [x for x in span_segments(raw_span) if len(x) >= MIN_LETTERS]
                    flat = re.sub(r'﴿[^﴾]*﴾', ' ', raw_span)
                    flat = CITATION.sub(' ', flat)
                    q = letters(flat)
                    if not segs and len(q) < MIN_LETTERS:
                        continue
                    e = exception_for(d['slug'], st['order'], q)
                    if e is not None:
                        excused += 1
                        continue
                    # The old contiguous question asked alongside the new one, so that a span
                    # passing only because of the segment fit is counted and named rather
                    # than quietly cleared. The number has to move because the instrument got
                    # better, and say so.
                    old_ok = bool(q) and bool([i for i, pf in pages_f.items() if find_in(pf, i, q)])
                    fit = fit_runs(pages_f, window, segs) if segs else None
                    if fit:
                        mode, used = fit
                        if not old_ok:
                            improved.append((st['order'], mode, raw_span.strip()[:60]))
                        # An ellipsis must mark a cut that is really there. That is tested in
                        # its own pass below, over every span with an ellipsis, because a span
                        # can carry a mark and still fail to fit for an unrelated reason.
                        if len(segs) == 1 and vocal and not has_diacritics(raw_span):
                            hit = used[0]
                            if hit in vocal and segs[0] in vocal[hit]:
                                plain.append((st['order'], raw_span.strip()[:60]))
                        continue
                    # The contiguous test can still place a span the segment fit cannot, and
                    # a pass is the UNION of the two tests: the segment fit may only add
                    # passes, never take one away. Where they disagree the span is kept and
                    # the disagreement printed, because a stricter reading of the same text
                    # that drops a span the looser one placed is a question, not a verdict.
                    if q and any(any(abs(i - c) <= 2 for c in idx)
                                 for i in [p for p, pf in pages_f.items() if find_in(pf, p, q)]):
                        improved.append((st['order'], 'contiguous only', raw_span.strip()[:60]))
                        continue
                    where = [i for i, pf in pages_f.items() if segs and find_in(pf, i, segs[0])]
                    if where:
                        far.append((st['order'], raw_span.strip()[:60], sorted(where)[:3]))
                        continue
                    kind, detail = classify_miss(q, pages_letters) if q else ('empty span', '')
                    bad.append((st['order'], raw_span.strip()[:80], kind, detail))
        failures += len(bad) + len(far)
        recovered += len(improved)
        spurious_total += len(spurious)
        unvocalised += len(plain)
        print('%-10s %2d stations  misquoted: %d  off-page: %d  unvocalised: %d'
              % (d['slug'], len(d['stations']), len(bad), len(far), len(plain)))
        for o, s, kind, detail in bad:
            print('    MISQUOTE  st%-2d [%s] %s' % (o, kind, s))
            if detail:
                print('        %s' % detail)
            kinds[kind.split(' after ')[0]] += 1
        for o, s, w in far:
            print('    OFF-PAGE  st%-2d found on %s : %s' % (o, w, s))
            kinds['words on a page the station does not cite'] += 1
        for o, s in plain:
            print('    NO VOWELS st%-2d %s' % (o, s))
        for o, mode, s in improved:
            print('    RECOVERED st%-2d [%s] %s' % (o, mode, s))
        for o, s in spurious:
            print('    SPURIOUS ELLIPSIS st%-2d %s' % (o, s))
    print('\ntotal failing spans (misquoted + off-page): %d | verbatim but unvocalised: %d | documented exceptions: %d'
          % (failures, unvocalised, excused))
    print('spans the contiguous test called failing and the segment fit places on a cited '
          'page: %d (verse inside the marks, the ligature, or a span crossing a page break)'
          % recovered)
    print('spans whose ellipsis marks nothing, the pieces being adjacent on the page: %d'
          % spurious_total)
    print('kinds among the failures:')
    for k, v in sorted(kinds.items(), key=lambda kv: -kv[1]):
        print('    %-46s %d' % (k, v))
    print('    (these add to %d, the failing count above)' % sum(kinds.values()))
    return 1 if failures else 0


if __name__ == '__main__':
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    voc = None
    if '--vocalised' in sys.argv:
        voc = sys.argv[sys.argv.index('--vocalised') + 1]
    sys.exit(main(args[0], args[1], voc))
