import sys
from PIL import Image
import numpy as np
def check(path, cols, rows):
    im=Image.open(path).convert('RGB'); a=np.asarray(im).astype(int)
    h,w,_=a.shape
    bg=np.median(np.array([a[0,0],a[0,w-1],a[h-1,0],a[h-1,w-1]]),axis=0)
    m=(np.sqrt(((a-bg)**2).sum(axis=2))>26)
    cw,ch=w//cols,h//rows
    bad=[]
    for r in range(rows):
        for c in range(cols):
            cell=m[r*ch:(r+1)*ch, c*cw:(c+1)*cw]
            if not cell.any(): continue
            ys=np.nonzero(cell.any(axis=1))[0]; xs=np.nonzero(cell.any(axis=0))[0]
            top,bot,left,right=ys[0],ch-1-ys[-1],xs[0],cw-1-xs[-1]
            flag = top==0 or bot==0 or left==0 or right==0
            print(f"  cell r{r+1}c{c+1}: margin top {top} bottom {bot} left {left} right {right}{'   <-- INK TOUCHES EDGE' if flag else ''}")
            if flag: bad.append((r+1,c+1))
    print(f"  => {'FAIL '+str(bad) if bad else 'PASS, no ink on any cell edge'}")
    return not bad
for spec in sys.argv[1:]:
    p,cols,rows=spec.split(':')
    print(p)
    check(p,int(cols),int(rows))
