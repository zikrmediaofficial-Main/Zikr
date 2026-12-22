import sys
from PIL import Image
import numpy as np

def groups(profile, thresh=0, minlen=20):
    on=profile>thresh; out=[]; s=None
    for i,v in enumerate(on):
        if v and s is None: s=i
        elif not v and s is not None:
            if i-s>=minlen: out.append((s,i-1))
            s=None
    if s is not None and len(on)-s>=minlen: out.append((s,len(on)-1))
    return out

def split_lowest(profile, k):
    """split a contiguous run into k parts at the k-1 lowest-density columns"""
    idx=np.argsort(profile)[:k-1]
    cuts=sorted(int(i) for i in idx)
    bounds=[]; prev=0
    for c in cuts:
        if c-prev>10: bounds.append((prev,c-1)); prev=c
    bounds.append((prev,len(profile)-1))
    return bounds

def build(src,dst,cols,rows,W=1672,H=941,pad=0.07):
    im=Image.open(src).convert('RGB'); a=np.asarray(im).astype(int)
    h,w,_=a.shape
    bg=np.median(np.array([a[0,0],a[0,w-1],a[h-1,0],a[h-1,w-1]]),axis=0)
    bgc=tuple(int(v) for v in bg)
    m=np.sqrt(((a-bg)**2).sum(axis=2))>26
    bands=groups(m.sum(axis=1),0,40)
    if len(bands)!=rows:
        bands=split_lowest(m.sum(axis=1),rows)
    bands=[b for b in bands if m[b[0]:b[1]+1].any()]
    boxes=[]
    for (r0,r1) in bands:
        sub=m[r0:r1+1]
        colprof=sub.sum(axis=0)
        gs=groups(colprof,0,30)
        if len(gs)!=cols:
            gs=split_lowest(colprof,cols)
        for (c0,c1) in gs:
            cell=m[r0:r1+1, c0:c1+1]
            ys=np.nonzero(cell.any(axis=1))[0]; xs=np.nonzero(cell.any(axis=0))[0]
            if len(ys)==0 or len(xs)==0: continue
            boxes.append((r0+ys[0],r0+ys[-1],c0+xs[0],c0+xs[-1]))
    # uniform scale: fit every figure inside cell*(1-2pad), preserve relative size by common scale
    tw,th=W//cols,H//rows
    inner_w,inner_h=tw*(1-2*pad), th*(1-2*pad)
    scales=[]
    for (y0,y1,x0,x1) in boxes:
        fw,fh=x1-x0+1,y1-y0+1
        scales.append(min(inner_w/fw, inner_h/fh))
    sc=min(scales)
    out=Image.new('RGB',(W,H),bgc)
    for i,(y0,y1,x0,x1) in enumerate(boxes):
        fig=im.crop((x0,y0,x1+1,y1+1))
        nw,nh=max(1,int(fig.width*sc)),max(1,int(fig.height*sc))
        fig=fig.resize((nw,nh),Image.LANCZOS)
        cx=(i%cols)*tw+(tw-nw)//2; cy=(i//cols)*th+(th-nh)//2
        out.paste(fig,(cx,cy))
    out.save(dst)
    print(dst,out.size,'figures',len(boxes),'bands',len(bands),'scale %.3f'%sc,'bg',bgc)
    for i,b in enumerate(boxes): print('   fig',i+1,'box',b,'w',b[3]-b[2]+1,'h',b[1]-b[0]+1)

if __name__=='__main__':
    p,c,r,d=sys.argv[1:5]
    build(p,d,int(c),int(r))
