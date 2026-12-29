#!/usr/bin/env python3
"""Cut a character's turnaround and expression blocks out of one source sheet.
Cells are found by background valleys; figures are re-spaced on one ground at a
common scale, the way hasan-turnaround.png and hasan-expressions.png are laid out.
"""
import sys, numpy as np, importlib.util
from PIL import Image
import importlib.util as _ilu, os as _os
def _load(_name):
    _here = _os.path.dirname(_os.path.abspath(__file__))
    for _cand in (_os.path.join(_here, _name + '.py'), '/workspace/build/' + _name + '.py'):
        if _os.path.exists(_cand):
            _spec = _ilu.spec_from_file_location(_name, _cand)
            _mod = _ilu.module_from_spec(_spec); _spec.loader.exec_module(_mod); return _mod
    raise SystemExit('cannot find ' + _name + '.py next to this script or in /workspace/build')

cp=_load('castpatches')

def tight(im, bg, tol=30):
    a=np.asarray(im).astype(int)
    m=np.abs(a-np.array(bg)).sum(axis=2)>tol
    ys,xs=np.where(m)
    return im.crop((xs.min(),ys.min(),xs.max()+1,ys.max()+1)), (xs.min(),ys.min(),xs.max(),ys.max())

def build(src, out_dir, slug, cream, n_turn=4, n_expr=6):
    im=Image.open(src).convert('RGB'); a=np.asarray(im); m,_=cp.bgmask(a); H,W=m.shape
    rowden=m.sum(axis=1); mid=slice(int(H*0.35),int(H*0.75))
    k=int(H*0.35)+int(np.argmin(rowden[mid]))
    out={}
    # ---- turnaround: top row, cells by valleys
    top=m[:k]; cells=cp.cells(top,(0,k)); assert len(cells)==n_turn, f'top cells {len(cells)}'
    figs=[tight(im.crop((c[0],0,c[1],k)), cream)[0] for c in cells]
    Wc,Hc=1672,941
    h=max(f.height for f in figs); sc=min(1.0,(Hc-80)/float(h))
    figs=[f.resize((max(1,int(round(f.width*sc))),max(1,int(round(f.height*sc)))),Image.LANCZOS) for f in figs]
    h=max(f.height for f in figs)
    gap=(Wc-sum(f.width for f in figs))//(n_turn+1); y=(Hc-h)//2
    canvas=Image.new('RGB',(Wc,Hc),cream); x=gap
    for f in figs: canvas.paste(f,(x,y)); x+=f.width+gap
    canvas.save(f'{out_dir}/{slug}-turnaround.png'); out['turnaround']=(Wc,Hc,[f.size for f in figs],gap)
    # ---- expressions: bottom row, six heads, boundaries snapped to valleys
    bot=m[k:]; bh=H-k; cd=bot.sum(axis=0)
    bounds=[0]
    for i in range(1,n_expr):
        eq=int(W*i/n_expr); lo,hi=max(0,eq-90),min(W,eq+90)
        bounds.append(lo+int(np.argmin(cd[lo:hi])))
    bounds.append(W)
    heads=[]
    for i in range(n_expr):
        c=im.crop((bounds[i],k,bounds[i+1],H)); f,bb=tight(c,cream); heads.append(f)
    Wc,Hc=1536,1024; rows=2; cols=3
    # normalise by head width, not height: an expression changes the height of a head, not its width
    hw=[cp.head_geom(np.asarray(f))[1] for f in heads]; med=float(np.median(hw))
    heads=[f.resize((max(1,int(round(f.width*med/h))),max(1,int(round(f.height*med/h)))),Image.LANCZOS) for f,h in zip(heads,hw)]
    h=max(f.height for f in heads); sc=min(1.0,((Hc//rows)-60)/float(h))
    heads=[f.resize((max(1,int(round(f.width*sc))),max(1,int(round(f.height*sc)))),Image.LANCZOS) for f in heads]
    cw,ch=Wc//cols,Hc//rows
    canvas=Image.new('RGB',(Wc,Hc),cream)
    for i,f in enumerate(heads):
        r,c=divmod(i,cols)
        canvas.paste(f,(c*cw+(cw-f.width)//2, r*ch+(ch-f.height)//2))
    canvas.save(f'{out_dir}/{slug}-expressions.png'); out['expressions']=(Wc,Hc,[f.size for f in heads],bounds)
    return out


def figures(mask, band, declared, minw=30):
    """Split one band into exactly `declared` figures, or refuse.
    Boundaries come from the sheet's own proportions: real background gaps first,
    then each wide cell is divided into the number of figures its width implies,
    split at its deepest interior valleys. Splitting every valley in turn chops a
    figure at the gap between its arm and its own torso, which is what this
    replaced."""
    y0, y1 = band
    prof = mask[y0:y1].sum(axis=0).astype(float)
    cs = cp.cells(mask, band, minw)
    if not cs: raise SystemExit(f'REFUSE {declared} figures declared, nothing detected; nothing written')
    if len(cs) > declared:
        raise SystemExit(f'REFUSE {declared} figures declared, {len(cs)} separate figures detected - '
                         f'more figures than declared; nothing written')
    widths = [c[1] - c[0] for c in cs]
    expected = sum(widths) / float(declared)
    ns = [max(1, int(round(w / expected))) for w in widths]
    guard = 0
    while sum(ns) != declared and guard < 50:
        guard += 1
        if sum(ns) > declared:
            i = max(range(len(ns)), key=lambda j: ns[j] - widths[j] / expected)
            if ns[i] > 1: ns[i] -= 1
            else: break
        else:
            i = max(range(len(ns)), key=lambda j: widths[j] / expected - ns[j])
            ns[i] += 1
    out = []
    spacing = max(minw, int(0.55 * expected))
    for (a, b), n in zip(cs, ns):
        if n == 1: out.append((a, b)); continue
        seg = prof[a:b]
        med = float(np.median(seg[seg > 0])) if (seg > 0).any() else 1.0
        cand = [j for j in range(spacing, len(seg) - spacing)
                if seg[j] <= 0.45 * med and seg[j] <= seg[j - 1] and seg[j] <= seg[j + 1]]
        cand.sort(key=lambda j: seg[j])
        cuts = []
        for j in cand:
            if all(abs(j - k) >= spacing for k in cuts):
                cuts.append(j)
            if len(cuts) == n - 1: break
        if len(cuts) < n - 1:
            raise SystemExit(f'REFUSE a {b-a} px cell holds {n} figures by width but has only '
                             f'{len(cuts)} place(s) to cut - no background between them; nothing written')
        pts = [a] + sorted(a + j for j in cuts) + [b]
        out.extend(list(zip(pts[:-1], pts[1:])))
    for (a, b) in out:
        if (b - a) < 0.55 * expected or (b - a) > 1.9 * expected:
            raise SystemExit(f'REFUSE a piece came out {b-a} px wide against an expected {expected:.0f} px - '
                             f'that is a figure cut in two or two figures left together; nothing written')
    if len(out) != declared:
        raise SystemExit(f'REFUSE {declared} figures declared, {len(out)} produced; nothing written')
    return out

def normalise(figs, ref_head=None):
    """One head width for every figure: scale is normalised as part of cutting."""
    hw = [head_top(f) for f in figs]
    ref = int(ref_head or np.median(hw))
    out = []
    for f, h in zip(figs, hw):
        k = ref / float(h)
        out.append(f.resize((max(1, int(round(f.width * k))), max(1, int(round(f.height * k)))), Image.LANCZOS))
    return out, ref, hw


def runs_profile(mask, y):
    r = mask[y]
    if not r.any(): return 0
    idx = np.where(r)[0]
    splits = np.where(np.diff(idx) > 1)[0]
    starts = np.concatenate(([0], splits + 1)); ends = np.concatenate((splits, [len(idx) - 1]))
    return int((idx[ends] - idx[starts] + 1).max())

def largest_blob(im, cream):
    """Keep only the largest connected piece of the figure and paint the rest cream.
    A split boundary can leave a sliver of the neighbouring figure inside a cell;
    a sliver is a separate island and is dropped here, at cut time."""
    a = np.asarray(im.convert('RGB')); m, _ = cp.bgmask(a)
    h, w = m.shape
    lab = np.zeros((h, w), np.int32); cur = 0; best = (0, 0)
    from collections import deque
    for sy in range(h):
        for sx in range(w):
            if m[sy, sx] and lab[sy, sx] == 0:
                cur += 1; n = 0; q = deque([(sy, sx)]); lab[sy, sx] = cur
                while q:
                    y, x = q.popleft(); n += 1
                    for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                        yy, xx = y + dy, x + dx
                        if 0 <= yy < h and 0 <= xx < w and m[yy, xx] and lab[yy, xx] == 0:
                            lab[yy, xx] = cur; q.append((yy, xx))
                if n > best[0]: best = (n, cur)
    keep = lab == best[1]
    out = a.copy(); out[~keep] = np.array(cream)
    return Image.fromarray(out), int((m & ~keep).sum())

def head_run(fig, frac=0.50, thresh=0.45, persist=8):
    """Head width as the first run of rows near the top whose longest contiguous
    run reaches a real fraction of the widest run in the upper half of the figure,
    and holds for a few rows. Not the row total (a raised arm is a separate run),
    not the widest run overall (a dress is wider than a head). A torso has no such
    region above it, so a figure chopped at the torso reads its torso as its head
    and fails the width check that follows."""
    a = np.asarray(fig.convert('RGB')); m, _ = cp.bgmask(a)
    rows = np.where(m.any(axis=1))[0]
    if len(rows) == 0: return 0, 0, 0
    top, bot = int(rows.min()), int(rows.max()); h = bot - top + 1
    lim = top + max(1, int(h * frac))
    prof = np.array([runs_profile(m, y) for y in range(top, lim)])
    mx = int(prof.max())
    if mx == 0: return 0, top, top
    need = thresh * mx
    ok = prof >= need
    best = (0, top)
    run = 0
    for i, v in enumerate(ok):
        if v:
            run += 1
            if run >= persist:
                seg = prof[i - run + 1:i + 1]
                w = int(seg.max())
                if w > best[0]: best = (w, top + i - int(seg.argmax()))
                break
        else:
            run = 0
    if best[0] == 0:
        i = int(prof.argmax()); best = (mx, top + i)
    # the first qualifying rows are the crown of the hair; the head is widest at the
    # cheeks, so widen to the neck notch that follows
    i0 = best[1] - top
    win = prof[i0:i0 + max(12, int(h * 0.35))]
    k = None
    for j in range(6, len(win) - 3):
        if win[j] <= 0.62 * win[:j + 1].max() and win[j] <= win[j + 1] and win[j] <= win[j - 1]:
            k = j; break
    seg = win[:k] if k else win
    w = int(seg.max())
    return w, top + int(seg.argmax()), top

def head_top(fig, frac=0.28):
    """Head width for a FULL-BODY figure: the widest contiguous run in the top
    quarter of the figure, where the head is. head_run searches a taller window
    because it was written for busts, and on a full body that window reaches the
    dress, which is wider than any head."""
    a = np.asarray(fig.convert('RGB')); m, _ = cp.bgmask(a)
    ys = np.where(m.any(axis=1))[0]
    if len(ys) == 0: return 0
    t, b = int(ys.min()), int(ys.max()); h = b - t + 1
    prof = [runs_profile(m, y) for y in range(t, t + max(4, int(h * frac)))]
    return int(max(prof)) if prof else 0

def runs_at(m, y):
    row = m[y]
    out = []
    x = 0; n = row.shape[0]
    while x < n:
        if row[x]:
            s0 = x
            while x < n and row[x]: x += 1
            out.append((s0, x - 1))
        else:
            x += 1
    return out

def head_eyeline(fig, k=0.52, frac=0.28):
    """Head width measured AT THE EYE LINE, as the contiguous run that contains the
    face centre x - never the row total. A raised arm or a held lamp is a separate
    run on that row and is excluded by construction; the row total counts it, which
    is why a figure holding a lamp measured 288 px of "head" against a 192 px head.
    k is the eye line's distance below the head top in head-widths, taken from the
    same character's blink row, where the eye line was measured."""
    a = np.asarray(fig.convert('RGB')); m, _ = cp.bgmask(a)
    ys = np.where(m.any(axis=1))[0]
    if len(ys) == 0: return None
    t, b = int(ys.min()), int(ys.max()); h = b - t + 1
    top = min(h, max(6, int(h * frac)))
    # seed: the widest run just under the crown, which is the skull, not a prop
    seed = None; sw = 0
    for y in range(t, t + min(top, 8)):
        for (x0, x1) in runs_at(m, y):
            if x1 - x0 > sw: sw = x1 - x0; seed = (x0 + x1) / 2.0
    if seed is None: return None
    # track the run that carries the face centre down to the eye line
    prof = []
    for y in range(t, t + top):
        rr = runs_at(m, y)
        if not rr: continue
        pick = None
        for (x0, x1) in rr:
            if x0 - 2 <= seed <= x1 + 2: pick = (x0, x1); break
        if pick is None:
            pick = min(rr, key=lambda r: min(abs(r[0] - seed), abs(r[1] - seed)))
            if min(abs(pick[0] - seed), abs(pick[1] - seed)) > 0.45 * max(sw, 1): continue
        prof.append((y, pick))
    if not prof: return None
    wmax = max(p[1][1] - p[1][0] + 1 for p in prof)
    wrow = max(prof, key=lambda p: p[1][1] - p[1][0])[0]
    if k is None:
        # the neck notch: first row below the widest row whose run falls under 0.55 of it
        bot = prof[-1][0]
        for (y, pk) in prof:
            if y > wrow and (pk[1] - pk[0] + 1) < 0.55 * wmax:
                bot = y; break
        ey = int(round((t + bot) / 2.0))
    else:
        ey = t + int(round(k * wmax))
    width = 0; tot = 0
    for (y, pk) in prof:
        if y >= ey:
            width = pk[1] - pk[0] + 1; tot = int(m[y].sum()); break
    if width == 0:
        y, pk = prof[-1]; width = pk[1] - pk[0] + 1; tot = int(m[y].sum()); ey = y
    if width == 0:
        y = min(t + int(round(k * wmax)), t + top - 1)
        rr = runs_at(m, y)
        if not rr: return None
        pick = min(rr, key=lambda r: min(abs(r[0] - seed), abs(r[1] - seed)))
        width = pick[1] - pick[0] + 1; tot = int(m[y].sum()); ey = y
    return {'w': int(width), 'wmax': int(wmax), 'row_total': tot, 'eye': int(ey), 'top': t, 'face_x': round(seed, 1)}

def fill_holes(m):
    """Close the figure mask's interior holes. The white of the eye is the same colour
    as the sheet's cream, so a bare background test cuts the face into pieces exactly
    at the eye line - which is the row this measure reads. A hole is a background
    region that cannot be reached from the border."""
    from collections import deque
    H, W = m.shape
    out = m.copy()
    seen = np.zeros_like(m, bool)
    q = deque()
    for x in range(W):
        for y in (0, H - 1):
            if not m[y, x] and not seen[y, x]: seen[y, x] = True; q.append((y, x))
    for y in range(H):
        for x in (0, W - 1):
            if not m[y, x] and not seen[y, x]: seen[y, x] = True; q.append((y, x))
    while q:
        cy, cx = q.popleft()
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            ny, nx = cy + dy, cx + dx
            if 0 <= ny < H and 0 <= nx < W and not m[ny, nx] and not seen[ny, nx]:
                seen[ny, nx] = True; q.append((ny, nx))
    out = ~seen
    return out

def _head_box(m, fig):
    """Head top and the head's own box. The head is the run that starts at the top of
    the silhouette and carries the face centre down; its floor is capped at a fifth
    of the figure, because a head is never taller than that on a full body and an
    uncapped tracker walks down into the shoulders on a crouching figure."""
    ys = np.where(m.any(axis=1))[0]
    if len(ys) == 0: return None
    t, b = int(ys.min()), int(ys.max()); fh = b - t + 1
    cap = t + max(24, int(0.20 * fh))
    rr0 = runs_at(m, t + 1) or runs_at(m, t)
    if not rr0: return None
    x0, x1 = max(rr0, key=lambda r: r[1] - r[0])
    seed = (x0 + x1) / 2.0
    prof = []
    for y in range(t, min(b, cap) + 1):
        rr = runs_at(m, y)
        if not rr: continue
        pick = None
        for (a, c) in rr:
            if a - 3 <= seed <= c + 3: pick = (a, c); break
        if pick is None: continue
        prof.append((y, pick))
    if not prof: return None
    wmax = max(pk[1] - pk[0] + 1 for (y, pk) in prof)
    xs0 = min(pk[0] for (y, pk) in prof); xs1 = max(pk[1] for (y, pk) in prof)
    return t, prof[-1][0], xs0, xs1, wmax

def _blobs(d):
    from collections import deque
    H, W = d.shape
    lab = np.zeros(d.shape, np.int32); cur = 0; out = []
    for yy, xx in zip(*np.where(d)):
        if lab[yy, xx]: continue
        cur += 1; q = deque([(yy, xx)]); lab[yy, xx] = cur; pts = []
        while q:
            cy, cx = q.popleft(); pts.append((cy, cx))
            for dy in (-1, 0, 1):
                for dx in (-1, 0, 1):
                    ny, nx = cy + dy, cx + dx
                    if 0 <= ny < H and 0 <= nx < W and d[ny, nx] and not lab[ny, nx]:
                        lab[ny, nx] = cur; q.append((ny, nx))
        pts = np.array(pts)
        out.append((int(pts[:, 0].min()), int(pts[:, 0].max()),
                    int(pts[:, 1].min()), int(pts[:, 1].max()), len(pts)))
    return out

def eye_row(fig, band=0.32):
    """The eye line, read from the artwork's own irises by their HIGHLIGHT DOT.

    A dark iris merges with the lashes and the hair - on a seated or tilted figure it is
    one blob and cannot be told from the brow. The white highlight inside the iris merges
    with nothing: it is a small bright round mark whose immediate ring is dark iris. Two of
    those at one height, an interocular distance apart, are the eyes.
    Returns [(score, row, face_x), ...] best first.
    """
    a = np.asarray(fig.convert('RGB')); m, _ = cp.bgmask(a)
    ys = np.where(m.any(axis=1))[0]
    if len(ys) == 0: return []
    t, b = int(ys.min()), int(ys.max()); fh = b - t + 1
    xs = np.where(m.any(axis=0))[0]
    fw = int(xs.max() - xs.min() + 1)
    lum = (0.299 * a[:, :, 0] + 0.587 * a[:, :, 1] + 0.114 * a[:, :, 2])
    skin = float(np.median(lum[m])) if m.any() else 128.0
    bright = (lum > max(150.0, 0.92 * float(lum.max()))) & m
    win = np.zeros_like(bright)
    win[t + int(0.03 * fh):t + int(band * fh), :] = True
    bright = bright & win
    H, W = bright.shape
    hits = []
    for (y0, y1, x0, x1, n) in _blobs(bright):
        w = x1 - x0 + 1; h = y1 - y0 + 1
        if n < 4 or n > 200 or w > 16 or h > 16: continue
        cy, cx = (y0 + y1) // 2, (x0 + x1) // 2
        r = max(3, int(max(w, h) * 0.9))
        ya, yb = max(0, cy - r), min(H, cy + r + 1)
        xa, xb = max(0, cx - r), min(W, cx + r + 1)
        ring = lum[ya:yb, xa:xb]
        mask_ring = m[ya:yb, xa:xb] & ~bright[ya:yb, xa:xb]
        if mask_ring.sum() < 12: continue
        if float(np.median(ring[mask_ring])) > 0.55 * skin: continue   # not surrounded by dark iris
        hits.append([float(cy), float(cx), n])
    out = []
    for i in range(len(hits)):
        for j in range(i + 1, len(hits)):
            h1, h2 = hits[i], hits[j]
            if abs(h1[0] - h2[0]) > 0.015 * fh: continue
            sep = abs(h1[1] - h2[1])
            if sep < 0.05 * fw or sep > 0.30 * fw: continue
            score = abs(h1[0] - h2[0]) / fh + abs(h1[2] - h2[2]) / float(max(h1[2], h2[2]))
            out.append((score, (h1[0] + h2[0]) / 2.0, (h1[1] + h2[1]) / 2.0))
    out.sort()
    return out

def head_eyeline_iris(fig):
    """Head width at the iris eye line: the contiguous run holding the face centre x,
    on a mask closed over interior holes (the sclera is the cream's colour)."""
    a = np.asarray(fig.convert('RGB')); m, _ = cp.bgmask(a)
    ys = np.where(m.any(axis=1))[0]
    if len(ys) == 0: return None
    t = int(ys.min())
    mf = fill_holes(m)
    pairs = eye_row(fig)
    if not pairs: return None
    for (score, ey, fx) in pairs[:6]:
        ey = int(round(ey))
        rr = runs_at(mf, ey)
        if not rr: continue
        pick = None
        for (x0, x1) in rr:
            if x0 - 2 <= fx <= x1 + 2: pick = (x0, x1); break
        if pick is None: continue
        w = pick[1] - pick[0] + 1
        if w < 0.10 * fig.width: continue
        return {'w': int(w), 'eye': ey, 'top': t, 'row_total': int(mf[ey].sum()),
                'face_x': round(fx, 1), 'runs_at_eye': len(rr), 'pair_score': round(score, 4)}
    return None

def head_props(figs, tol=0.12):
    """Every figure must carry a head of the same width in the sheet's own scale.
    Proportion to figure height is NOT the invariant: a crouching figure is short
    and would read as a big head. Absolute head width is, because one sheet is
    drawn at one scale. A torso chop has a torso for a head, wider than any head,
    and is refused; so is a cell that holds two figures."""
    widths = [head_top(f) for f in figs]
    runs = [(w, 0, 0) for w in widths]
    med = float(np.median(widths))
    bad = [(i, w, round(100.0 * (w - med) / med, 1)) for i, w in enumerate(widths) if abs(w - med) > tol * med]
    if bad:
        raise SystemExit(f'REFUSE head widths {bad} px against median {med:.0f} px (tol {int(tol*100)}%) - '
                         f'a cell whose head is not that width is not one figure; nothing written')
    return widths, runs, med

def build_poses(src, out_dir, slug, cream, declared, Wc=1672, Hc=941):
    im = Image.open(src).convert('RGB'); a = np.asarray(im); m, _ = cp.bgmask(a)
    bs = cp.bands(m)
    if len(bs) != 1:
        raise SystemExit(f'REFUSE poses sheet has {len(bs)} bands, expected one row; nothing written')
    cs = figures(m, bs[0], declared)
    figs = []
    for c in cs:
        f = tight(im.crop((c[0], bs[0][0], c[1], bs[0][1])), cream)[0]
        f, dropped = largest_blob(f, cream)
        figs.append(tight(f, cream)[0])
    hw_checked, runs, med_head = head_props(figs)
    figs, ref, hw = normalise(figs, ref_head=int(round(med_head)))
    sc = min(1.0, (Hc - 90) / float(max(f.height for f in figs)))
    figs = [f.resize((max(1, int(round(f.width * sc))), max(1, int(round(f.height * sc)))), Image.LANCZOS) for f in figs]
    base = Hc - 40
    canvas = Image.new('RGB', (Wc, Hc), cream)
    gap = (Wc - sum(f.width for f in figs)) // (len(figs) + 1); x = gap
    for f in figs:
        canvas.paste(f, (x, base - f.height)); x += f.width + gap
    canvas.save(f'{out_dir}/{slug}-poses.png')
    hw2 = [head_top(f) for f in figs]
    return {'size': (Wc, Hc), 'figures': len(figs), 'head_w_measured': hw_checked,
            'head_run_rows': [r[1] for r in runs],
            'ref_head_w': ref, 'head_w_after': hw2,
            'd_head_w_pct': round(100 * (max(hw2) - min(hw2)) / max(hw2), 2), 'baseline': base, 'gap': gap}

if __name__=='__main__':
    src,out_dir,slug=sys.argv[1],sys.argv[2],sys.argv[3]
    cream=tuple(int(v) for v in sys.argv[4:7]) if len(sys.argv)>=7 else (254,250,237)
    print(slug, build(src,out_dir,slug,cream))
