from PIL import Image
import numpy as np
from collections import deque

CELL_W,CELL_H,HEAD_TOP,HEAD_W=557,470,70,262
FEATHER=70
NECK=1.30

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

def make(src,dst,cols_n=3,rows_n=2):
    im=Image.open(src).convert('RGB'); a=load(im); bg=tuple(int(v) for v in bgcolor(a))
    d=np.sqrt(((a-bg)**2).sum(axis=2)); m=d>30
    cols=groups(m.sum(axis=0)); rows=groups(m.sum(axis=1))
    assert len(cols)==cols_n and len(rows)==rows_n,(len(cols),len(rows))
    boxes=[headbox(m,r0,r1,c0,c1) for (r0,r1) in rows for (c0,c1) in cols]
    PAD=700
    src2=Image.new('RGB',(im.width+2*PAD,im.height+2*PAD),bg); src2.paste(im,(PAD,PAD))
    block=Image.new('RGB',(CELL_W*cols_n,CELL_H*rows_n),bg)
    for i,b in enumerate(boxes):
        s=HEAD_W/b['head_w']
        cw=int(round(CELL_W/s)); ch=int(round(CELL_H/s))
        left=int(round(b['head_cx']-CELL_W/2/s))+PAD; up=int(round(b['top']-HEAD_TOP/s))+PAD
        crop=src2.crop((left,up,left+cw,up+ch))
        ca=load(crop); dm=np.sqrt(((ca-np.array(bg))**2).sum(axis=2))>26
        seed=(int(round(HEAD_TOP/s)), int(round(CELL_W/2/s)))
        seed=(min(max(seed[0],0),dm.shape[0]-1), min(max(seed[1],0),dm.shape[1]-1))
        if not dm[seed]:
            ys,xs=np.nonzero(dm)
            if len(ys)==0: raise SystemExit('empty cell')
            j=np.argmin((ys-seed[0])**2+(xs-seed[1])**2); seed=(int(ys[j]),int(xs[j]))
        fig=keep_component(dm,seed)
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
        crop=Image.fromarray(arr,'RGBA')
        cell=Image.new('RGB',(CELL_W,CELL_H),bg); cell.paste(crop,(0,0),crop)
        block.paste(cell,((i%cols_n)*CELL_W,(i//cols_n)*CELL_H))
    block.save(dst)
    print(dst,block.size)

if __name__=='__main__':
    for slug in ['yasin','fathi','rajab','hasan']:
        make(f'/downloads/{slug}-mouths-v3-raw.png',f'/downloads/{slug}-mouths-v3.png')
