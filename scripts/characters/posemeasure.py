#!/usr/bin/env python3
"""Rebuild a poses block measuring the head AT THE EYE LINE (contiguous run holding the face centre)."""
import sys, json, importlib.util, numpy as np
from PIL import Image
spec=importlib.util.spec_from_file_location('cp','/workspace/build/castpatches.py'); cp=importlib.util.module_from_spec(spec); spec.loader.exec_module(cp)
spec2=importlib.util.spec_from_file_location('cb','/workspace/build/cutblocks.py'); cb=importlib.util.module_from_spec(spec2); spec2.loader.exec_module(cb)

def k_of(blink_png):
    im=Image.open(blink_png).convert('RGB'); a=np.asarray(im); m,bg=cp.bgmask(a); b=cp.bands(m)[0]
    c=cp.cells(m,b)[0]
    f=im.crop((c[0],b[0],c[1],b[1]))
    g=cp.head_geom(np.asarray(f))
    return g

def go(slug, sheet, band, declared, out_dir, write=False):
    im=Image.open(sheet).convert('RGB'); a=np.asarray(im); m,bg=cp.bgmask(a)
    cream=tuple(int(v) for v in bg)
    y0,y1=band
    band_im=im.crop((0,y0,im.width,y1)); band_im.save(f'/tmp/{slug}-poses-band.png')
    bm,_=cp.bgmask(np.asarray(band_im))
    cs=cb.figures(bm,(0,band_im.height),declared)
    figs=[]
    for (x0,x1) in cs:
        f=cb.tight(band_im.crop((x0,0,x1,band_im.height)),cream)[0]
        f,d=cb.largest_blob(f,cream); figs.append(cb.tight(f,cream)[0])
    res=[]
    for f in figs:
        old=cb.head_top(f); ne=cb.head_eyeline(f, k=K)
        res.append((old, ne))
    olds=[r[0] for r in res]; news=[r[1]['w'] for r in res]; tots=[r[1]['row_total'] for r in res]
    do=round(100*(max(olds)-min(olds))/max(olds),2); dn=round(100*(max(news)-min(news))/max(news),2)
    print(f'{slug}: cells {len(figs)} old(head_top) {olds} dW {do}% | eyeline {news} dW {dn}% | row_totals {tots} | eyes {[r[1]["eye"] for r in res]}')
    return figs, news, dn

if __name__=='__main__':
    K=0.52
    jobs=[('fathi',(3096,4028)),('hasan',(3102,3985)),('yasin',(4174,4855))]
    for slug,band in jobs:
        bp=f'/workspace/stage/public/video/shows/characters/{slug}/{slug}-blink-turn.png'
        g=k_of(bp)
        K=round((g[0] and 0) or 0,3)
        # eye line from the gate record: compute k = (eye_line - head_top)/head_w on the blink cell
        print(slug,'blink head_geom(top,width,x)',g)
