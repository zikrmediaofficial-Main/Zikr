import numpy as np
from PIL import Image

CREAM = (251, 247, 239)

def bbox(img, t=25, mincount=5):
    a = np.asarray(img)[..., 3] > t
    rows = np.where(a.sum(axis=1) >= mincount)[0]
    cols = np.where(a.sum(axis=0) >= mincount)[0]
    return rows.min(), rows.max(), cols.min(), cols.max(), a

def headw(img, frac=0.18, t=25, mincount=5):
    r0, r1, c0, c1, a = bbox(img, t, mincount)
    h = r1 - r0
    band = a[r0:r0 + int(h * frac)]
    bc = np.where(band.sum(axis=0) >= 2)[0]
    return int(bc.max() - bc.min()), (bc.min() + bc.max()) / 2.0

def normalize(src, dst, target_headw, top=None, bottom=None, target_cx=None, canvas=1024):
    im = Image.open(src).convert('RGBA')
    hw, hcx = headw(im)
    s = target_headw / hw
    im = im.resize((max(1, round(im.width * s)), max(1, round(im.height * s))), Image.LANCZOS)
    r0, r1, c0, c1, a = bbox(im)
    hw2, hcx2 = headw(im)
    if top is not None:
        dy = top - r0
    else:
        dy = bottom - r1
    if target_cx is not None:
        dx = int(round(target_cx - hcx2))
    else:
        dx = int(round((canvas - (c1 - c0)) / 2 - c0))
    out = Image.new('RGBA', (canvas, canvas), (0, 0, 0, 0))
    out.paste(im, (dx, dy), im)
    out.save(dst)
    r0b, r1b, c0b, c1b, _ = bbox(out)
    hw3, hcx3 = headw(out)
    print(dst, 'scale %.3f' % s, 'top', r0b, 'bottom', r1b, 'left', c0b, 'right', c1b,
          'headw', hw3, 'headcx %.1f' % hcx3)
    return out

def variants(im, stem):
    im.save(f'/downloads/{stem}-1024.png')
    im.resize((512, 512), Image.LANCZOS).save(f'/downloads/{stem}-512.png')
    c = Image.new('RGB', (640, 640), CREAM)
    t = im.resize((640, 640), Image.LANCZOS)
    c.paste(t, (0, 0), t)
    c.save(f'/downloads/{stem}-cream-640.png')
    print('wrote', stem, '1024/512/cream-640')

# bust: match the existing grid bust it pairs with (resting-1024: headw 433, top 13, head cx 469.5)
b = normalize('/downloads/layl-mouth-neutral-cut.png', '/downloads/layl-mouth-neutral-1024.png',
              target_headw=433, top=13, target_cx=469.5)
variants(b, 'layl-mouth-neutral')

# seated full body: head width matches the standing family (138), soles at y=984, centred like the family (cx 501)
s = normalize('/downloads/layl-seated-cut.png', '/downloads/layl-seated-full-1024.png',
              target_headw=138, bottom=984, target_cx=501)
variants(s, 'layl-seated-full')
