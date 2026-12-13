# -*- coding: utf-8 -*-
"""Where each failing quotation stops matching the page: the reading list for repairs.

This is DIAGNOSIS, not a check. audit_pages.py answers pass or fail; this answers "at which
letter does the corpus part company with the page, and what does the page have there". It asks
the page under the audit's own three folds, so a difference the audit forgives (ابن/بن, the
hamza seat, the dagger alef) is not reported here as a finding - the list it prints is the list
that actually fails.

Run:  python3 breakpoints.py /tmp/pageindex2.json /tmp/failN.json
      (produce /tmp/failN.json first with: python3 audit_pages.py /tmp/pageindex2.json . \
        --vocalised /tmp/vraw.json --dump /tmp/failN.json)

Every line is one segment of one failing quotation:
  slug st<order> len<brk> p<printed page>
      corpus …<24 letters before the break><16 after>…
      page   …<what the page has in the same place>…
Read it before repairing. Most of what this prints is the PAGE's damage with the corpus already
right; those become rows in SCHEMA's print-damage table, not repairs.
"""
import json, sys, re
import audit_pages as A

def main(index_path, dump_path):
    raw = json.load(open(index_path, encoding='utf-8'))
    pt = {int(k): A.letters(v['text']) for k, v in raw.items()}
    pf = {int(k): A.folds(v['text']) for k, v in raw.items()}
    pr = {int(k): v['page'] for k, v in raw.items()}
    d = json.load(open(dump_path, encoding='utf-8'))
    def longest(s):
        best = (0, None)
        for i, t in pf.items():
            for L in range(len(s), 9, -1):
                q = s[:L]
                if q in t['strip'] or q in t['map'] or q.replace('ا', '') in t['alef']:
                    if L > best[0]:
                        best = (L, i)
                    break
        return best
    n = 0
    for f in d:
        for sp in A.ELLIPSIS.split(f['span']):
            for s in [x for x in A.span_segments(sp) if len(x) >= A.MIN_LETTERS]:
                L, i = longest(s)
                if L and L < len(s):
                    n += 1
                    print('%-8s st%-2d len%3d brk%3d p%-4s' % (f['slug'], f['order'], len(s), L, pr[i]))
                    print('    corpus …%s…' % s[max(0, L - 24):L + 16])
                    k = pt[i].find(s[max(0, L - 24):L])
                    if k < 0:
                        for fd in ('map', 'alef'):
                            t = pf[i][fd]
                            probe = s[max(0, L - 24):L]
                            if fd == 'alef':
                                probe = probe.replace('ا', '')
                            k2 = t.find(probe)
                            if k2 >= 0:
                                k = k2
                                break
                    print('    page   …%s…' % (pt[i][max(0, k - 24):k + 16] if k >= 0 else '(fold only)'))
    print('segments that break mid-way: %d' % n)

if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
