from PIL import Image
import numpy as np
from collections import deque
import sys, statistics
from scipy import ndimage as ndi

CELL_W,CELL_H,HEAD_TOP,HEAD_W=557,470,70,262
FEATHER=70
NECK=1.42

def load(im): return np.asarray(im.convert('RGB')).astype(int)
def bgcolor(a):
    h,w,_=a.shape
    return np.median(np.array([a[0,0],a[0,w-1],a[h-1,0],a[h-1,w-1]]),axis=0)
def groups(profile,thresh=2,minlen=40):
    on=profile>thresh; out=[]; start=None
    for i,v in enumerate(on):
        if v and start is None: start=i
        elif not v and start is not None:
            if i-start>=minlen: out.append((start,i-1))
            start=None
    if start is not None and len(on)-start>=minlen: out.append((start,len(on)-1))
    return out
def headbox(m,r0,r1,c0,c1):
    sub=m[r0:r1,c0:c1]; rows=np.nonzero(sub.any(axis=1))[0]; top=r0+rows[0]
    hb=sub[rows[0]:rows[0]+int(sub.shape[0]*0.5),:]
    widths=hb.sum(axis=1); wr=int(np.argmax(widths)); xs=np.nonzero(hb[wr])[0]
    return dict(top=int(top),head_w=int(xs[-1]-xs[0]+1),head_cx=float(c0+(xs[0]+xs[-1])/2))
def keep_component(mask, seed):
    h,w=mask.shape
    out=np.zeros_like(mask,dtype=bool); q=deque([seed]); out[seed]=True
    while q:
        y,x=q.popleft()
        for dy,dx in ((1,0),(-1,0),(0,1),(0,-1)):
            ny,nx=y+dy,x+dx
            if 0<=ny<h and 0<=nx<w and mask[ny,nx] and not out[ny,nx]:
                out[ny,nx]=True; q.append((ny,nx))
    return out
def comps(mask,minarea=400):
    h,w=mask.shape; seen=np.zeros_like(mask,dtype=bool); out=[]
    ys,xs=np.nonzero(mask)
    for y,x in zip(ys,xs):
        if seen[y,x]: continue
        q=deque([(y,x)]); seen[y,x]=True; pts=[]
        while q:
            cy,cx=q.popleft(); pts.append((cy,cx))
            for dy,dx in ((1,0),(-1,0),(0,1),(0,-1),(1,1),(1,-1),(-1,1),(-1,-1)):
                ny,nx=cy+dy,cx+dx
                if 0<=ny<h and 0<=nx<w and mask[ny,nx] and not seen[ny,nx]:
                    seen[ny,nx]=True; q.append((ny,nx))
        if len(pts)>=minarea: out.append(pts)
    return out

def skin_anchor(cell):
    """cell: RGBA Image on cream. Returns (w,h,cx,cy) of the face region or None."""
    a=np.asarray(cell.convert('RGB')).astype(int)
    alpha=np.asarray(cell)[:,:,3]
    fig=alpha>10
    rows=np.nonzero(fig.any(axis=1))[0]
    if len(rows)<10: return None
    y0=rows[0]; span=rows[-1]-y0
    cy0=y0+int(span*0.32); cy1=y0+int(span*0.52)
    cx0=int(CELL_W*0.42); cx1=int(CELL_W*0.58)
    win=a[cy0:cy1,cx0:cx1].reshape(-1,3)
    keys=(win//6).astype(np.int32); kk=keys[:,0]*10000+keys[:,1]*100+keys[:,2]
    vals,cnts=np.unique(kk,return_counts=True); mode=vals[np.argmax(cnts)]
    target=np.array([(mode//10000)*6+3, ((mode//100)%100)*6+3, (mode%100)*6+3])
    m=(np.sqrt(((a-target)**2).sum(axis=2))<20)&fig
    cs=comps(m)
    if not cs: return None
    best=max(cs,key=len)
    ys=[p[0] for p in best]; xs=[p[1] for p in best]
    return dict(w=max(xs)-min(xs)+1,h=max(ys)-min(ys)+1,
                cx=(min(xs)+max(xs))/2,cy=(min(ys)+max(ys))/2)

def cells_from(src,cols_n=3,rows_n=2):
    im=Image.open(src).convert('RGB'); a=load(im); bg=tuple(int(v) for v in bgcolor(a))
    d=np.sqrt(((a-bg)**2).sum(axis=2)); m=d>30
    cols=groups(m.sum(axis=0)); rows=groups(m.sum(axis=1))
    assert len(cols)==cols_n and len(rows)==rows_n,(len(cols),len(rows))
    boxes=[headbox(m,r0,r1,c0,c1) for (r0,r1) in rows for (c0,c1) in cols]
    PAD=700
    src2=Image.new('RGB',(im.width+2*PAD,im.height+2*PAD),bg); src2.paste(im,(PAD,PAD))
    cells=[]
    for b in boxes:
        s=HEAD_W/b['head_w']
        cw=int(round(CELL_W/s)); ch=int(round(CELL_H/s))
        left=int(round(b['head_cx']-CELL_W/2/s))+PAD; up=int(round(b['top']-HEAD_TOP/s))+PAD
        crop=src2.crop((left,up,left+cw,up+ch))
        ca=load(crop); dist=np.sqrt(((ca-np.array(bg))**2).sum(axis=2))
        # background = near-bg pixels connected to the crop border (keeps light interior areas)
        near=dist<=26
        lbl,n=ndi.label(near)
        bl=set(lbl[0,:].tolist())|set(lbl[-1,:].tolist())|set(lbl[:,0].tolist())|set(lbl[:,-1].tolist())
        bl.discard(0)
        bgmask=np.isin(lbl,list(bl)) if bl else np.zeros_like(near)
        figmask=~bgmask
        lbl2,n2=ndi.label(figmask)
        seed=(int(round(HEAD_TOP/s)), int(round(CELL_W/2/s)))
        seed=(min(max(seed[0],0),figmask.shape[0]-1), min(max(seed[1],0),figmask.shape[1]-1))
        sl=lbl2[seed]
        if sl==0:
            ys,xs=np.nonzero(figmask)
            j=np.argmin((ys-seed[0])**2+(xs-seed[1])**2); sl=lbl2[ys[j],xs[j]]
        fig=(lbl2==sl)
        alpha=np.where(fig,255,0).astype(np.uint8)
        rgb=ca.copy(); rgb[~fig]=np.array(bg,dtype=rgb.dtype)
        arr=np.dstack([rgb.astype(np.uint8),alpha])
        crop=Image.fromarray(arr,'RGBA').resize((CELL_W,CELL_H),Image.LANCZOS)
        arr=np.asarray(crop).copy()
        y_cut=min(CELL_H, HEAD_TOP+int(NECK*HEAD_W))
        arr[y_cut:,:,3]=0
        for k in range(FEATHER):
            y=y_cut-FEATHER+k
            if y<0: continue
            arr[y,:,3]=(arr[y,:,3].astype(float)*(1-k/(FEATHER-1))).astype(np.uint8)
        cells.append(Image.fromarray(arr,'RGBA'))
    return cells,bg

def register(cells, verbose=True):
    anchors=[skin_anchor(c) for c in cells]
    ok=[a for a in anchors if a]
    if len(ok)<4:
        if verbose: print('   register: skipped (anchors %d/6)'%len(ok))
        return cells,None
    mw=statistics.median([a['w'] for a in ok]); mcx=statistics.median([a['cx'] for a in ok])
    mcy=statistics.median([a['cy'] for a in ok])
    out=[]; rep=[]
    for c,a in zip(cells,anchors):
        if a is None:
            out.append(c); rep.append(None); continue
        if abs(a['w']-mw)/mw>0.08:
            out.append(c); rep.append(dict(skipped=True,**a)); continue
        k=mw/a['w']
        dx=mcx-a['cx']; dy=mcy-a['cy']
        M=(k,0,a['cx']-k*a['cx']+dx, 0,k,a['cy']-k*a['cy']+dy)
        out.append(c.transform((CELL_W,CELL_H),Image.AFFINE,M,resample=Image.BICUBIC))
        rep.append(dict(k=k,dx=dx,dy=dy))
    return out,rep

def build(src,dst,register_cells=True):
    cells,bg=cells_from(src)
    rep=None
    if register_cells:
        cells,rep=register(cells)
    block=Image.new('RGB',(CELL_W*3,CELL_H*2),bg)
    for i,c in enumerate(cells):
        cell=Image.new('RGB',(CELL_W,CELL_H),bg); cell.paste(c,(0,0),c)
        block.paste(cell,((i%3)*CELL_W,(i//3)*CELL_H))
    block.save(dst)
    msg=''
    if rep:
        msg=' reg:'+','.join('skip' if (r and r.get('skipped')) else ('none' if not r else '%.2f/%+.1f/%+.1f'%(r['k'],r['dx'],r['dy'])) for r in rep)
    print(dst,block.size,msg)
    return block

if __name__=='__main__':
    for slug in sys.argv[1:]:
        raw=f'/downloads/{slug}-mouths-raw.png' if slug in ('nour','seif') else f'/downloads/{slug}-mouths-v4-raw.png'
        import os
        if not os.path.exists(raw): raw=f'/downloads/{slug}-mouths-v4-raw.png'
        if not os.path.exists(raw): raw=f'/downloads/{slug}-mouths-raw.png'
        build(raw,f'/downloads/{slug}-mouths-v3.png')

def masks(cells):
    return [(np.asarray(c)[:,:,3]>10) for c in cells]

def best_shift(mref,m,rng=8):
    best=(0,0,-1)
    H,W=mref.shape
    for dy in range(-rng,rng+1):
        for dx in range(-rng,rng+1):
            ys0=max(0,dy); ys1=min(H,H+dy); xs0=max(0,dx); xs1=min(W,W+dx)
            a=mref[ys0:ys1, xs0:xs1]; b=m[ys0-dy:ys1-dy, xs0-dx:xs1-dx]
            inter=np.logical_and(a,b).sum(); uni=np.logical_or(a,b).sum()
            iou=inter/uni if uni else 0
            if iou>best[2]: best=(dx,dy,iou)
    return best

def align(cells):
    ms=masks(cells); ref=ms[0]; out=[cells[0]]; reps=[(0,0,1.0)]
    for c,m in zip(cells[1:],ms[1:]):
        dx,dy,iou=best_shift(ref,m)
        if dx or dy:
            c=c.transform((CELL_W,CELL_H),Image.AFFINE,(1,0,dx,0,1,dy),resample=Image.NEAREST)
        out.append(c); reps.append((dx,dy,iou))
    return out,reps

def measure(path):
    cells,bg=cells_from(path)
    ms=masks(cells); ref=ms[0]; res=[]
    for m in ms:
        dx,dy,iou=best_shift(ref,m)
        res.append((dx,dy,round(iou,4)))
    return res

def build_align(src,dst):
    cells,bg=cells_from(src)
    cells,reps=align(cells)
    block=Image.new('RGB',(CELL_W*3,CELL_H*2),bg)
    for i,c in enumerate(cells):
        cell=Image.new('RGB',(CELL_W,CELL_H),bg); cell.paste(c,(0,0),c)
        block.paste(cell,((i%3)*CELL_W,(i//3)*CELL_H))
    block.save(dst)
    print(dst,block.size,'shifts',[(int(a),int(b)) for a,b,_ in reps],'min IoU %.3f'%min(r[2] for r in reps))
    return block
