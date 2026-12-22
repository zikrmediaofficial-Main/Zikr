#!/usr/bin/env python3
"""Cast blink blocks: split a blink row, cut per-eye patches, gate the result.

Method (see /workspace/castpatch-work/NEXT.md):
- background is the sheet's own modal colour (cream on most, mid-grey on one)
- rows and cells are found by background gaps, never fixed pitch
- state indices come ONLY from blink-states.json, never from a heuristic
- patch = per-eye ellipse, feather scaled to the ellipse, tone from the lid area
- gates: geometric registration, then "no change outside the open/closed difference"
"""
from PIL import Image, ImageDraw, ImageFilter
import numpy as np, os, json, sys

MAP_PATH = os.environ.get('BLINK_STATES', '/workspace/stage/public/video/shows/characters/blink-states.json')

def load_map():
    try: return json.load(open(MAP_PATH))
    except Exception: return {}

def bgmask(a):
    from collections import Counter
    px = [tuple(v) for v in a[::4, ::4].reshape(-1, 3)]
    bg = np.array(Counter(px).most_common(1)[0][0]).astype(int)
    return np.abs(a.astype(int) - bg).sum(axis=2) > 30, bg

def bands(mask, minh=40):
    rows = mask.any(axis=1); out = []; s = None
    for i, v in enumerate(rows):
        if v and s is None: s = i
        if not v and s is not None: out.append((s, i)); s = None
    if s is not None: out.append((s, len(rows)))
    return [b for b in out if b[1] - b[0] > minh]

def cells(mask, band, minw=30):
    y0, y1 = band; cols = mask[y0:y1].any(axis=0); out = []; s = None
    for i, v in enumerate(cols):
        if v and s is None: s = i
        if not v and s is not None: out.append((s, i)); s = None
    if s is not None: out.append((s, len(cols)))
    return [c for c in out if c[1] - c[0] > minw]

def head_geom(a):
    m, _ = bgmask(a)
    rows = np.where(m.any(axis=1))[0]; top = int(rows.min()); bot = int(rows.max())
    h = int((bot - top) * 0.45) + top
    widths = m[top:h].sum(axis=1); wid = int(widths.max()); wr = top + int(widths.argmax())
    xs = np.where(m[wr])[0]
    return top, wid, (xs.min() + xs.max()) / 2.0

def align(imgs, pad=16):
    geoms = [head_geom(np.asarray(c)) for c in imgs]
    ref = geoms[0][1]
    scaled = []
    for c, (t, w, x) in zip(imgs, geoms):
        if w and abs(w - ref) > 1:
            k = ref / float(w)
            c = c.resize((max(1, int(round(c.width * k))), max(1, int(round(c.height * k)))), Image.LANCZOS)
        scaled.append(c)
    geoms = [head_geom(np.asarray(c)) for c in scaled]
    bgc = tuple(int(v) for v in np.asarray(scaled[0])[2, 2][:3])
    W = max(c.width for c in scaled) + 2 * pad; H = max(c.height for c in scaled) + 2 * pad
    cx = W / 2.0; out = []
    for c, (t, w, x) in zip(scaled, geoms):
        canvas = Image.new('RGB', (W, H), bgc)
        canvas.paste(c, (int(round(cx - x)), pad))
        out.append((canvas, t + pad, w, cx))
    return out, W, H

def eye_points(openc, top, wid, cx):
    A = np.asarray(openc).astype(float).mean(axis=2)
    ey = int(top + 0.63 * wid)
    face = float(np.median(A[int(top + 0.50 * wid):int(top + 0.95 * wid), int(cx - 0.30 * wid):int(cx + 0.30 * wid)]))
    dark = A < 0.40 * face
    y0 = int(ey - 0.10 * wid); y1 = int(ey + 0.10 * wid)
    pts = []
    for lo, hi in [(cx - 0.48 * wid, cx - 0.05 * wid), (cx + 0.05 * wid, cx + 0.48 * wid)]:
        sub = dark[y0:y1, int(lo):int(hi)]
        ys, xs = np.where(sub)
        if len(xs) < 15: return None, ey
        pts.append((float(int(lo) + xs.mean()), float(y0 + ys.mean())))
    return pts, ey

def make_patch(base, src, eyes, radii, feather_frac=0.22):
    ba = np.asarray(base).astype(float); sa = np.asarray(src).astype(float)
    H, W = ba.shape[:2]; rx, ry = radii
    feather = max(1, int(round(feather_frac * ry)))
    m = Image.new('L', (W, H), 0); d = ImageDraw.Draw(m)
    for ex, ey in eyes: d.ellipse([ex - rx, ey - ry, ex + rx, ey + ry], fill=255)
    m = m.filter(ImageFilter.GaussianBlur(feather)); ma = np.asarray(m).astype(float) / 255.0
    inner = ma > 0.55
    if inner.sum() < 20: return None, None, None, feather
    # tone match on SKIN, not on the eye: a ring just outside the ellipse is skin in
    # both images, while the inside holds white sclera in one and lid in the other,
    # and matching on that pulled a pale tint into the patch
    m2 = Image.new('L', (W, H), 0); d2 = ImageDraw.Draw(m2)
    for ex, ey in eyes: d2.ellipse([ex - 1.55 * rx, ey - 1.55 * ry, ex + 1.55 * rx, ey + 1.55 * ry], fill=255)
    outer = np.asarray(m2.filter(ImageFilter.GaussianBlur(max(1, feather)))).astype(float) / 255.0 > 0.9
    ring = outer & (ma < 0.1)
    sel = ring if int(ring.sum()) >= 60 else inner
    gain = np.clip(np.median(ba[sel], axis=0) / np.maximum(np.median(sa[sel], axis=0), 1.0), 0.75, 1.30)
    pat = np.clip(sa * gain, 0, 255)
    layer = Image.fromarray(np.dstack([pat, ma * 255]).astype('uint8'), 'RGBA')
    comp = Image.fromarray(np.clip(ba * (1 - ma[..., None]) + pat * ma[..., None], 0, 255).astype('uint8'))
    return layer, comp, ma, feather

def sclera_px(img, eyes, radii):
    a = np.asarray(img.convert('RGB')).astype(float)
    mx = a.max(axis=2); mn = a.min(axis=2)
    mask, _ = bgmask(a)
    scl = (mx > 200) & (mn > 165) & ((mx - mn) < 40) & mask
    n = 0; rx, ry = radii
    for ex, ey in eyes:
        n += int(scl[int(ey - ry):int(ey + ry), int(ex - rx):int(ex + rx)].sum())
    return n

def change_violations(base, comp, src):
    b = np.asarray(base).astype(float); c = np.asarray(comp).astype(float); s = np.asarray(src).astype(float)
    ap = np.abs(s - b).sum(axis=2) > 18
    allowed = np.asarray(Image.fromarray((ap * 255).astype('uint8')).filter(ImageFilter.MaxFilter(9))).astype(bool)
    ch = np.abs(c - b).sum(axis=2) > 18
    v = ch & ~allowed
    return int(v.sum()), int(ap.sum())


def eye_coverage(openc, compc, eyes, radii):
    """Does the patch actually cover the eye, and does the closed state close it?
    The change gate above only proves the patch changed pixels where the source
    differed; it passed an anchor 14 px off that painted skin over half an eye.
    sclera inside the ellipse vs sclera left outside it in the same window."""
    a = np.asarray(openc.convert('RGB')).astype(float)
    c = np.asarray(compc.convert('RGB')).astype(float)
    out = []
    for im in (a, c):
        mx = im.max(axis=2); mn = im.min(axis=2)
        mk, _ = bgmask(im)
        out.append((mx > 195) & (mn > 160) & ((mx - mn) < 45) & mk)
    scl, sc = out
    rx, ry = radii
    yy, xx = np.ogrid[:scl.shape[0], :scl.shape[1]]
    inside = np.zeros(scl.shape, bool); win = np.zeros(scl.shape, bool)
    for ex, ey in eyes:
        inside |= (((xx - ex) / float(rx)) ** 2 + ((yy - ey) / float(ry)) ** 2) <= 1.0
        win[int(ey - 1.6 * ry):int(ey + 1.6 * ry), int(ex - 1.4 * rx):int(ex + 1.4 * rx)] = True
    return int((scl & inside).sum()), int((scl & win & ~inside).sum()), int((sc & inside).sum())

def run(path, slug, outdir):
    im = Image.open(path).convert('RGB'); a = np.asarray(im)
    m, bgc = bgmask(a); bs = bands(m)
    if not bs: return {'slug': slug, 'error': 'no row'}
    single = len(bs) == 1
    pad = 14
    y0, y1 = bs[0]
    c1 = cells(m, bs[0])
    entry = load_map().get(slug)
    if not entry: return {'slug': slug, 'GATE': 'REFUSE', 'reason': 'no map entry'}
    if entry.get('cells') != len(c1):
        return {'slug': slug, 'GATE': 'REFUSE', 'reason': f"map says {entry.get('cells')} cells, row has {len(c1)}"}
    for k in ('open', 'half', 'closed'):
        i = entry.get(k)
        if i is None: return {'slug': slug, 'GATE': 'REFUSE', 'reason': f'map has no {k}'}
        if not (0 <= i < len(c1)): return {'slug': slug, 'GATE': 'REFUSE', 'reason': f'map {k} index out of range'}
    def cut(c): return im.crop((max(0, c[0] - pad), max(0, y0 - pad), min(im.width, c[1] + pad), min(im.height, y1 + pad)))
    allc = [cut(c) for c in c1]
    geom = [head_geom(np.asarray(c)) for c in allc]
    dW = max(100 * abs(g[1] - geom[0][1]) / max(geom[0][1], 1) for g in geom)
    dT = max(abs(g[0] - geom[0][0]) for g in geom)
    if dW > 2.0 or dT > 4:
        return {'slug': slug, 'GATE': 'REFUSE', 'reason': 'cells not registered', 'd_head_w_pct': round(dW, 2), 'd_head_top_px': int(dT)}
    oi, hi, ci = entry['open'], entry['half'], entry['closed']
    al, W, H = align([allc[oi], allc[hi], allc[ci]])
    openc, halfc, closedc = al[0][0], al[1][0], al[2][0]
    top, wid, cx = al[0][1], al[0][2], al[0][3]
    anchor = entry.get('anchor')
    if not anchor:
        return {'slug': slug, 'GATE': 'REFUSE', 'reason': 'map entry carries no anchor'}
    ey = int(round(top + anchor['dy_frac'] * wid))
    # the face centre is not always the head's widest row: face_dx_frac shifts the pair
    fx = cx + anchor.get('face_dx_frac', 0.0) * wid
    eyes = [(fx - anchor['dx_frac'] * wid, ey), (fx + anchor['dx_frac'] * wid, ey)]
    radii = (max(12, int(round(anchor['rx_frac'] * wid))), max(8, int(round(anchor['ry_frac'] * wid))))
    scl_open = sclera_px(openc, eyes, radii)
    if scl_open < 25:
        return {'slug': slug, 'GATE': 'REFUSE', 'reason': 'eye region not found in the open cell',
                'sclera_open': scl_open, 'eyes': [[round(x,1),round(y,1)] for x,y in eyes], 'radii': list(radii)}
    ff = float(anchor.get('feather_frac', 0.22))
    lc, compc, ma, feather = make_patch(openc, closedc, eyes, radii, ff)
    lh, comph, _, _ = make_patch(openc, halfc, eyes, radii, ff)
    if lc is None: return {'slug': slug, 'error': 'mask empty'}
    viol, apx = change_violations(openc, compc, closedc)
    o_in, o_out, c_in = eye_coverage(openc, compc, eyes, radii)
    cover = {'sclera_open_inside': o_in, 'sclera_open_outside': o_out, 'sclera_closed_inside': c_in}
    if o_in < 25:
        return dict({'slug': slug, 'GATE': 'REFUSE', 'reason': 'no sclera inside the patch: the anchor is not on the eye',
                     'eyes': [[round(x, 1), round(y, 1)] for x, y in eyes], 'radii': list(radii)}, **cover)
    if o_out > 0.15 * (o_in + o_out):
        return dict({'slug': slug, 'GATE': 'REFUSE', 'reason': 'patch does not cover the eye: sclera left outside the ellipse',
                     'outside_pct': round(100.0 * o_out / (o_in + o_out), 1),
                     'eyes': [[round(x, 1), round(y, 1)] for x, y in eyes], 'radii': list(radii)}, **cover)
    if c_in > 0.35 * o_in:
        return dict({'slug': slug, 'GATE': 'REFUSE', 'reason': 'closed state still shows the eye',
                     'closed_vs_open_pct': round(100.0 * c_in / o_in, 1)}, **cover)
    gate = 'PASS' if viol <= 50 else 'FAIL'
    os.makedirs(outdir, exist_ok=True)
    openc.save(f'{outdir}/{slug}-blink-open.png'); halfc.save(f'{outdir}/{slug}-blink-half.png'); closedc.save(f'{outdir}/{slug}-blink-closed.png')
    lc.save(f'{outdir}/{slug}-eye-patch-closed.png'); lh.save(f'{outdir}/{slug}-eye-patch-half.png')
    im.crop((0, max(0, y0 - pad), im.width, min(im.height, y1 + pad))).save(f'{outdir}/{slug}-blink.png')
    if not single:
        ty0, ty1 = bs[1]
        im.crop((0, max(0, ty0 - pad), im.width, min(im.height, ty1 + pad))).save(f'{outdir}/{slug}-turn.png')
    Wc, Hc = openc.size
    sheet = Image.new('RGB', (Wc * 3 + 20, Hc), tuple(int(v) for v in bgc))
    for i, c in enumerate([openc, comph, compc]): sheet.paste(c, (i * (Wc + 10), 0))
    sheet.save(f'{outdir}/{slug}-eyepatches.png')
    res = {'slug': slug, 'GATE': gate, 'violations': viol, 'cells': len(c1),
            'd_head_w_pct': round(dW, 2), 'd_head_top_px': int(dT),
            'eyes': [[round(x, 1), round(y, 1)] for x, y in eyes], 'radii': list(radii), 'feather': feather,
            'eye_line': ey, 'head_w': int(wid),
            'sclera': [sclera_px(openc, eyes, radii), sclera_px(comph, eyes, radii), sclera_px(compc, eyes, radii)]}
    res.update(cover)
    return res

if __name__ == '__main__':
    out = sys.argv[1]; rep = {}
    for p in sys.argv[2:]:
        slug = os.path.basename(p).split('-blink-turn')[0]
        rep[slug] = run(p, slug, out)
        print(slug, rep[slug])
    json.dump(rep, open('/tmp/castpatch.json', 'w'), indent=2)
