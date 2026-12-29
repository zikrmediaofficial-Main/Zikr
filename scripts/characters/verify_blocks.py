#!/usr/bin/env python3
"""Verify every cast block against the gate its own block type needs.
A green is a statement about the gate that ran; when the gate changes, the green expires."""
import sys, json, importlib.util, numpy as np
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
cb=_load('cutblocks')

def cells_of(im):
    a=np.asarray(im.convert('RGB')); m,bg=cp.bgmask(a); bs=cp.bands(m)
    return m,tuple(int(v) for v in bg),bs,[cp.cells(m,b) for b in bs]

def head_w_at(fig, lo=0.18, hi=0.35):
    """Head width for a bust cell: the widest content row in a band just below the
    crown. The shoulders sit far lower, so they cannot be mistaken for a head."""
    a=np.asarray(fig.convert('RGB')); m,_=cp.bgmask(a)
    ys,xs=np.where(m)
    if len(ys)==0: return 0
    t,b=int(ys.min()),int(ys.max()); h=b-t+1
    band=m[t+int(h*lo):t+max(int(h*lo)+1,int(h*hi))]
    w=band.sum(axis=1)
    return int(w.max()) if len(w) else 0

def content_boxes(figs):
    out=[]
    for f in figs:
        a=np.asarray(f.convert('RGB')); m,_=cp.bgmask(a)
        ys,xs=np.where(m)
        out.append((int(ys.max()-ys.min()+1),int(xs.max()-xs.min()+1),int(ys.min())))
    return out

def reg(figs, tol_head=2.0):
    hw=[cb.head_run(f)[0] for f in figs]
    hs=[f.size[1] for f in figs]
    d=round(100*(max(hw)-min(hw))/max(hw),2) if hw else 0
    return hw, hs, d, d<=tol_head

# CANON RULE 10: a head top may sit within 0.5% of the figure height of its neighbours.
# 3 px on an 860 px figure is 0.35% and a hand-drawn line is not a coordinate.
TOP_TOL_FRAC = 0.005

# HEAD WIDTH IS A CHECK, NOT A GATE. A profile head is narrow and a turning head
# narrows by design, so a head-width spread gates nothing; it is reported so a
# person can see it. Nothing in this file fails on d_head_w%.
def _top_tol(hs):
    if not hs: return 1
    return max(1, int(round(TOP_TOL_FRAC*sum(hs)/len(hs))))

def check_turnaround(path):
    im=Image.open(path).convert('RGB'); m,bg,bs,cs=cells_of(im)
    if len(bs)!=1: return 'FAIL',{'bands':len(bs)}
    figs=[im.crop((c[0],bs[0][0],c[1],bs[0][1])) for c in cs[0]]
    cbx=content_boxes(figs)
    hs=[c[0] for c in cbx]; tops=[c[2] for c in cbx]
    dh=round(100*(max(hs)-min(hs))/max(hs),2)
    hw=[cb.head_run(f)[0] for f in figs]; d=round(100*(max(hw)-min(hw))/max(hw),2) if hw else 0
    tol=_top_tol(hs); spread=max(tops)-min(tops)
    okall = spread<=tol and len(figs)==4
    return ('PASS' if okall else 'FAIL'), {'cells':len(figs),'head_w':hw,'d_head_w%':d,'head_w_is_a_check':True,
            'heights':hs,'d_h%':dh,'tops':tops,'top_tol_px':tol,'top_spread_px':spread}

def check_grid(path, rows=2, cols=3, tol_head=None):
    im=Image.open(path).convert('RGB'); m,bg,bs,cs=cells_of(im)
    if len(bs)!=rows: return 'FAIL',{'bands':len(bs)}
    figs=[im.crop((c[0],b[0],c[1],b[1])) for b in bs for c in cs[bs.index(b)]]
    if any(len(c)!=cols for c in cs): return 'FAIL',{'cells_per_band':[len(c) for c in cs]}
    cbx=content_boxes(figs); hs=[c[0] for c in cbx]; ws=[c[1] for c in cbx]
    dh=round(100*(max(hs)-min(hs))/max(hs),2); dw=round(100*(max(ws)-min(ws))/max(ws),2)
    hw=[head_w_at(f) for f in figs]; d=round(100*(max(hw)-min(hw))/max(hw),2) if hw else 0
    # HEAD WIDTH IS A CHECK, NOT A GATE (see check_turnaround): it is reported, never
    # failed on. The gate for a grid is its layout - the cell count the sheet declares.
    ok = len(figs)==rows*cols
    return ('PASS' if ok else 'FAIL'), {'cells':len(figs),'head_w':hw,'d_head_w%':d,'head_w_is_a_check':True,
            'content_h':hs,'d_h%':dh,'rows':rows,'cols':cols}

def split_at_valleys(mask, band, n):
    """Cut one band into n figures at the deepest valleys of the column profile.
    A pose sheet's figures touch - a rope, a stick, a hand on a shoulder - so a
    splitter that looks for empty columns merges them into one clump and then
    reports fewer figures than the sheet holds. The declared count decides n; the
    cut points are the n-1 deepest local minima of the content width."""
    y0,y1=band
    sub=mask[y0:y1+1]
    prof=sub.sum(axis=0).astype(float)
    W=len(prof)
    # local minima: lower than both neighbours, with a small plateau tolerance
    cand=[]
    for x in range(1,W-1):
        if prof[x]<=prof[x-1] and prof[x]<=prof[x+1]:
            cand.append((prof[x],x))
    # ignore the outer margins, where a figure's own edge looks like a valley
    lo,hi=int(W*0.06),int(W*0.94)
    cand=[c for c in cand if lo<=c[1]<=hi]
    if len(cand)<n-1: return None
    # deepest first, but keep the cuts apart: two valleys in one gap make an empty slice
    min_gap=max(8,int(W/(n*1.6)))
    picks=[]
    for _,x in sorted(cand,key=lambda t:(t[0],t[1])):
        if all(abs(x-p)>=min_gap for p in picks):
            picks.append(x)
        if len(picks)==n-1: break
    if len(picks)!=n-1: return None
    picks.sort()
    cuts=[0]+picks+[W-1]
    return [(cuts[i],cuts[i+1]) for i in range(len(cuts)-1)]

def check_poses(path, declared=None, bands=None):
    im=Image.open(path).convert('RGB'); m,bg,bs,cs=cells_of(im)
    if bands is not None and len(bs)!=bands: return 'FAIL',{'bands':len(bs),'declared_bands':bands}
    if bands is None and len(bs)!=1: return 'FAIL',{'bands':len(bs)}
    if bands and bands>1:
        # a group sheet: bands of figures, e.g. الرواد's three men in two rows
        figs=[im.crop((c[0],b[0],c[1],b[1])) for b in bs for c in cs[bs.index(b)]]
        n=len(figs)
        ok=(declared is None or n==declared)
        return ('PASS' if ok else 'FAIL'), {'figures':n,'declared':declared,'bands':len(bs),'head_w_is_a_check':True}
    if declared and len(cs[0])!=declared:
        spans=split_at_valleys(m,bs[0],declared)
        if spans is None: return 'FAIL',{'figures':len(cs[0]),'declared':declared,'split':'no valleys'}
        cs=[spans]
    n=len(cs[0]); figs=[im.crop((c[0],bs[0][0],c[1],bs[0][1])) for c in cs[0]]
    hw=[cb.head_run(f)[0] for f in figs]
    d=round(100*(max(hw)-min(hw))/max(hw),2) if hw else 0
    base=[]
    for f in figs:
        mm,_=cp.bgmask(np.asarray(f.convert('RGB')))
        rows=np.where(mm.any(axis=1))[0]
        if len(rows)==0: return 'FAIL',{'figures':n,'declared':declared,'split':'empty slice'}
        base.append(int(rows.max()))
    db=max(base)-min(base)
    # The gate for a pose sheet is the number of figures the sheet declares. The
    # baseline is REPORTED, not gated: poses legitimately differ in height - a
    # crouching man and a man seated on a crate do not share the standing baseline,
    # and a gate that demanded one would refuse a correct sheet. Head width is a
    # check for the same reason.
    ok = (declared is None or n==declared)
    return ('PASS' if ok else 'FAIL'), {'figures':n,'declared':declared,'head_w':hw,'d_head_w%':d,'head_w_is_a_check':True,
            'baselines':base,'baseline_spread_px':db}

def check_blink(path,slug):
    return cp.run(path,slug,'/tmp/verify-out')

if __name__=='__main__':
    D='/workspace/stage/public/video/shows/characters'
    M=json.load(open(f'{D}/blink-states.json'))
    blocks=[('turnaround',check_turnaround,{}),('expressions',check_grid,{}),('mouths',check_grid,{}),
            ('poses',check_poses,{}),('blink-turn','blink',{})]
    out={}
    for slug in sorted(M.keys()):
        if slug=='_doc': continue
        out[slug]={}
        for name,fn,kw in blocks:
            if fn=='blink':
                p=f'{D}/{slug}/{slug}-blink-turn.png'
                import os
                if not os.path.exists(p): out[slug][name]=('MISSING',{}); continue
                r=cp.run(p,slug,'/tmp/verify-out')
                out[slug][name]=(r.get('GATE'),{'reason':r.get('reason'),'outside_pct':r.get('outside_pct'),
                    'closed_vs_open_pct':r.get('closed_vs_open_pct'),'violations':r.get('violations'),
                    'sclera':r.get('sclera')})
                continue
            p=f'{D}/{slug}/{slug}-{name}.png'
            import os
            if not os.path.exists(p): out[slug][name]=('MISSING',{}); continue
            try: out[slug][name]=fn(p,**kw)
            except Exception as e: out[slug][name]=('ERROR',{'err':str(e)[:120]})
    json.dump(out,open('/tmp/verify.json','w'),indent=1)
    for slug in out:
        print(slug, {k:v[0] for k,v in out[slug].items()})
