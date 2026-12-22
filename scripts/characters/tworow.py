import sys
from PIL import Image
import numpy as np
def groups(prof,thresh=0,minlen=20):
    on=prof>thresh; out=[]; s=None
    for i,v in enumerate(on):
        if v and s is None: s=i
        elif not v and s is not None:
            if i-s>=minlen: out.append((s,i-1))
            s=None
    if s is not None: out.append((s,len(on)-1))
    return out
def cut_band(m,r0,r1,n,minlen=20):
    sub=m[r0:r1+1]; prof=sub.sum(axis=0)
    gs=groups(prof,0,minlen)
    if len(gs)!=n:
        # split contiguous run at n-1 lowest-density columns
        on=np.nonzero(prof>0)[0]; lo,hi=on[0],on[-1]
        idx=np.sort(np.argsort(prof[lo:hi+1])[:n-1])+lo
        gs=[]; prev=lo
        for c in idx: gs.append((prev,c-1)); prev=c
        gs.append((prev,hi))
    boxes=[]
    for (c0,c1) in gs:
        cell=sub[:,c0:c1+1]
        ys=np.nonzero(cell.any(axis=1))[0]; xs=np.nonzero(cell.any(axis=0))[0]
        if len(ys)==0: continue
        boxes.append((r0+ys[0],r0+ys[-1],c0+xs[0],c0+xs[-1]))
    return boxes
def build(src,dst,W=1672,H=941,pad=0.06):
    im=Image.open(src).convert('RGB'); a=np.asarray(im).astype(int)
    h,w,_=a.shape
    bg=tuple(int(v) for v in np.median(np.array([a[0,0],a[0,w-1],a[h-1,0],a[h-1,w-1]]),axis=0))
    m=np.sqrt(((a-bg)**2).sum(axis=2))>26
    rows=groups(m.sum(axis=1),0,40)
    rows=[r for r in rows if m[r[0]:r[1]+1].any()]
    assert len(rows)==2, rows
    top=cut_band(m,*rows[0],5); bot=cut_band(m,*rows[1],3)
    allb=top+bot
    th=H//2
    def head_w(b):
        sub=m[b[0]:b[1]+1, b[2]:b[3]+1]
        hh=sub.shape[0]
        band=sub[:int(hh*0.45)]
        widths=band.sum(axis=1)
        return int(widths.max())
    heads=[head_w(b) for b in allb]
    target=140.0   # head width in px on the block, same for every figure
    out=Image.new('RGB',(W,H),bg)
    def place(boxes,count,slot_w,y0):
        span=count*slot_w; x0=(W-span)//2
        for i,b in enumerate(boxes):
            fig=im.crop((b[2],b[0],b[3]+1,b[1]+1))
            sc=target/head_w(b)
            nw,nh=max(1,int(fig.width*sc)),max(1,int(fig.height*sc))
            fig=fig.resize((nw,nh),Image.LANCZOS)
            cx=x0+i*slot_w+(slot_w-nw)//2; cy=y0+(th-nh)//2
            out.paste(fig,(cx,cy))
    place(top,5,W//5,0); place(bot,3,W//3,th)
    out.save(dst); print(dst,out.size,'top',len(top),'bot',len(bot),'head widths',heads,'target',target,'bg',bg)
if __name__=='__main__': build(sys.argv[1],sys.argv[2])
