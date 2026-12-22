import sys
from PIL import Image
import numpy as np
from scipy import ndimage as ndi
def check(path,cols,rows):
    im=Image.open(path).convert('RGB'); a=np.asarray(im).astype(int)
    h,w,_=a.shape
    bg=np.median(np.array([a[0,0],a[0,w-1],a[h-1,0],a[h-1,w-1]]),axis=0)
    m=np.sqrt(((a-bg)**2).sum(axis=2))>26
    cw,ch=w//cols,h//rows; bad=0
    print(path)
    for r in range(rows):
        for c in range(cols):
            cell=m[r*ch:(r+1)*ch, c*cw:(c+1)*cw]
            if not cell.any(): print(f"  r{r+1}c{c+1}: EMPTY"); bad+=1; continue
            lab,n=ndi.label(cell, structure=np.ones((3,3)))
            sizes=ndi.sum(cell,lab,range(1,n+1))
            big=sizes.max(); tot=sizes.sum()
            ys=np.nonzero(cell.any(axis=1))[0]; xs=np.nonzero(cell.any(axis=0))[0]
            edge = ys[0]==0 or ys[-1]==ch-1 or xs[0]==0 or xs[-1]==cw-1
            ok = (big/tot>0.97) and not edge
            band=cell[:int(ch*0.45)]
            hw=int(band.sum(axis=1).max()) if band.any() else 0
            print(f"  r{r+1}c{c+1}: parts {n} largest {big/tot*100:.1f}% head_w {hw} margins T{ys[0]} B{ch-1-ys[-1]} L{xs[0]} R{cw-1-xs[-1]}{'' if ok else '   <-- PROBLEM'}")
            if not ok: bad+=1
    print("  =>", "PASS" if bad==0 else f"FAIL ({bad} cells)")
for s in sys.argv[1:]:
    p,c,r=s.split(':'); check(p,int(c),int(r))
