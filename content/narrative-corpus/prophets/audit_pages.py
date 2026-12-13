# -*- coding: utf-8 -*-
"""Audit: locate each station's own quotations on the page it cites.

How it works: fetch the book's pages once, normalise them (strip diacritics,
unify alef/ya/ta-marbuta), and for each station take the quotations out of its
body and search for the first 60 (then 45, 32, 22, 16) characters of each
quotation fragment in the page texts. A station passes when every cited page
number is within ±2 of a page where one of its quotations was found.

THE 400-CHARACTER CAP BELOW IS LOAD-BEARING. The quote pattern is
«([^»]{40,2000})» and an earlier version of this script capped it at 400. That
cap silently skipped the two longest quotations in the corpus (shuayb stations
2 and 9), which then looked like unverified citations when the data was fine.
If a performance limit is ever added here, it must not be a length cap on the
quotation: a cap can only produce a false miss, never a false match, so a
"clean" run under a cap is weaker evidence than it looks, and a "flagged" run
under a cap may be an artefact. Record which numbers were produced under which
version of this script.

Known non-errors the checker will still flag, because they are not quotations:
range endpoints (adam 1 cites ص١-٦ and adam 4 cites ص٢-٨; the first number of
a range is not itself a location) and cross-references to a page discussed in
another station (lut 4 refers back to ص٢٥٤).

Figures to quote in reports: the first pass (400-char cap) reported 71 of 79
and then 11 of 11; both were false-miss-prone and are superseded. The complete
run, after widening the cap, covers all 11 entries and 100 stations.
"""
import json, re, sys

def nd(s):
    s = re.sub(r'[\u064B-\u0652\u0670\u0640]', '', s)
    for a, b in [('أ','ا'), ('إ','ا'), ('آ','ا'), ('ى','ي'), ('ة','ه')]:
        s = s.replace(a, b)
    s = re.sub(r'[^\w\u0621-\u064A]+', ' ', s)
    return re.sub(r'\s+', ' ', s).strip()

AR = '٠١٢٣٤٥٦٧٨٩'
def num(s): return int(''.join(str(AR.index(c)) for c in s))

def main(index_path, corpus_dir):
    pages = {int(k): v for k, v in json.load(open(index_path)).items()}
    import glob, os
    for path in sorted(glob.glob(os.path.join(corpus_dir, '*.json'))):
        d = json.load(open(path, encoding='utf-8'))
        flagged = []
        for st in d['stations']:
            cited = [num(x) for x in re.findall(r'ص\s*([٠-٩]+)', st['body'])]
            found = []
            # the cap is 2000 here on purpose: see the note at the top of the file
            for quote in re.findall(r'«([^»]{40,2000})»', st['body']):
                for frag in re.split(r'\.\.\.|…', quote):
                    if len(nd(frag)) < 30:
                        continue
                    fn = nd(frag)
                    for L in (60, 45, 32, 22, 16):
                        hits = [pg for pg, t in pages.items() if fn[:L] in t]
                        if hits:
                            found.append(hits[0]); break
            if not found:
                continue
            bad = [c for c in cited if not any(abs(f - c) <= 2 for f in found)]
            if bad:
                flagged.append((st['order'], sorted(set(cited)), sorted(set(found))))
        print(d['slug'], len(d['stations']), 'flagged:', flagged)

if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
