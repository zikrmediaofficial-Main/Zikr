#!/usr/bin/env python3
"""Propose an eye anchor for a blink row and draw it for the eye to check.
Usage: anchor.py <sheet.png> <open_index> <out_preview.png>
Prints anchor fractions (dx, dy, rx, ry of head width) ready to paste into the map.
"""
import sys, json
import numpy as np
from PIL import Image, ImageDraw
sys.path.insert(0, '/workspace/build')
import importlib.util
spec = importlib.util.spec_from_file_location('cp', '/workspace/build/castpatches.py')
cp = importlib.util.module_from_spec(spec); spec.loader.exec_module(cp)

sheet, oi, out = sys.argv[1], int(sys.argv[2]), sys.argv[3]
im = Image.open(sheet).convert('RGB'); a = np.asarray(im)
m, bg = cp.bgmask(a); bs = cp.bands(m)
c1 = cp.cells(m, bs[0])
pad = 14
y0, y1 = bs[0]
cell = im.crop((c1[oi][0]-pad, y0-pad, c1[oi][1]+pad, y1+pad))
top, wid, cx = cp.head_geom(np.asarray(cell))
A = np.asarray(cell).astype(float).mean(axis=2)
ey = int(top + 0.62*wid)
face = float(np.median(A[int(top+0.5*wid):int(top+0.95*wid), int(cx-0.3*wid):int(cx+0.3*wid)]))
dark = A < 0.42*face
y0b, y1b = int(ey-0.10*wid), int(ey+0.10*wid)
pts = []
for lo, hi in [(cx-0.48*wid, cx-0.05*wid), (cx+0.05*wid, cx+0.48*wid)]:
    sub = dark[y0b:y1b, int(lo):int(hi)]
    ys, xs = np.where(sub)
    if len(xs) < 10: print('no iris in window', lo, hi); sys.exit(1)
    pts.append((float(int(lo)+xs.mean()), float(y0b+ys.mean())))
dx = ((pts[1][0]-pts[0][0])/2)/wid
dy = ((pts[0][1]+pts[1][1])/2 - top)/wid
rx, ry = 0.167, 0.087
print(json.dumps({'dx_frac': round(dx,4), 'dy_frac': round(dy,4), 'rx_frac': rx, 'ry_frac': ry,
                  'head_w': int(wid), 'head_top': int(top), 'eyes': [[round(x,1), round(y,1)] for x, y in pts]}, indent=1))
vis = cell.copy(); d = ImageDraw.Draw(vis)
for ex, e_ in pts:
    r = (rx*wid, ry*wid)
    d.ellipse([ex-r[0], e_-r[1], ex+r[0], e_+r[1]], outline=(255,0,0), width=2)
vis = vis.resize((cell.width*2, cell.height*2), Image.LANCZOS)
vis.save(out); print('preview', out)
