#!/usr/bin/env python3
"""Verify every cast block against the gate its own block type needs.
A green is a statement about the gate that ran; when the gate changes, the green expires."""
import sys, json, importlib.util, numpy as np
from PIL import Image
spec=importlib.util.spec_from_file_location('cp','/workspace/build/castpatches.py'); cp=importlib.util.module_from_spec(spec); spec.loader.exec_module(cp)
spec2=importlib.util.spec_from_file_location('cb','/workspace/build/cutblocks.py'); cb=importlib.util.module_from_spec(spec2); spec2.loader.exec_module(cb)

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

def check_turnaround(path):
    im=Image.open(path).convert('RGB'); m,bg,bs,cs=cells_of(im)
    if len(bs)!=1: return 'FAIL',{'bands':len(bs)}
    figs=[im.crop((c[0],bs[0][0],c[1],bs[0][1])) for c in cs[0]]
    cbx=content_boxes(figs)
    hs=[c[0] for c in cbx]; tops=[c[2] for c in cbx]
    dh=round(100*(max(hs)-min(hs))/max(hs),2)
    hw=[cb.head_run(f)[0] for f in figs]; d=round(100*(max(hw)-min(hw))/max(hw),2) if hw else 0
    okall = (max(tops)-min(tops))<=2 and dh<=1.5 and len(figs)==4
    return ('PASS' if okall else 'FAIL'), {'cells':len(figs),'head_w':hw,'d_head_w%':d,'heights':hs,'d_h%':dh,'tops':tops}

def check_grid(path, rows=2, cols=3, tol_head=2.0):
    im=Image.open(path).convert('RGB'); m,bg,bs,cs=cells_of(im)
    if len(bs)!=rows: return 'FAIL',{'bands':len(bs)}
    figs=[im.crop((c[0],b[0],c[1],b[1])) for b in bs for c in cs[bs.index(b)]]
    if any(len(c)!=cols for c in cs): return 'FAIL',{'cells_per_band':[len(c) for c in cs]}
    cbx=content_boxes(figs); hs=[c[0] for c in cbx]; ws=[c[1] for c in cbx]
    dh=round(100*(max(hs)-min(hs))/max(hs),2); dw=round(100*(max(ws)-min(ws))/max(ws),2)
    hw=[head_w_at(f) for f in figs]; d=round(100*(max(hw)-min(hw))/max(hw),2) if hw else 0
    # the head width is the measure: an expression or a mouth changes the height and
    # the width of the mouth, not the width of the head
    ok = d<=2.0
    return ('PASS' if ok else 'FAIL'), {'cells':len(figs),'head_w':hw,'d_head_w%':d,'content_h':hs,'d_h%':dh}

def check_poses(path, declared=None):
    im=Image.open(path).convert('RGB'); m,bg,bs,cs=cells_of(im)
    if len(bs)!=1: return 'FAIL',{'bands':len(bs)}
    n=len(cs[0]); figs=[im.crop((c[0],bs[0][0],c[1],bs[0][1])) for c in cs[0]]
    hw=[cb.head_run(f)[0] for f in figs]
    d=round(100*(max(hw)-min(hw))/max(hw),2) if hw else 0
    base=[]
    for f in figs:
        mm,_=cp.bgmask(np.asarray(f.convert('RGB'))); base.append(int(np.where(mm.any(axis=1))[0].max()))
    db=max(base)-min(base)
    ok = d<=2.0 and (declared is None or n==declared)
    return ('PASS' if ok else 'FAIL'), {'figures':n,'declared':declared,'head_w':hw,'d_head_w%':d,'baselines':base,'baseline_spread_px':db}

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
