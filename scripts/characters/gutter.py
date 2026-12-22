import sys
from PIL import Image
import numpy as np
def rebuild(src,dst,cols,rows,W=1672,H=941,gut=0.06):
    im=Image.open(src).convert('RGB'); a=np.asarray(im).astype(int)
    h,w,_=a.shape
    bg=tuple(int(v) for v in np.median(np.array([a[0,0],a[0,w-1],a[h-1,0],a[h-1,w-1]]),axis=0))
    cw,ch=w//cols,h//rows
    out=Image.new('RGB',(W,H),bg)
    tw,th=W//cols,H//rows
    for r in range(rows):
        for c in range(cols):
            cell=im.crop((c*cw,r*ch,(c+1)*cw,(r+1)*ch))
            inner_w=int(tw*(1-2*gut)); inner_h=int(th*(1-2*gut))
            sc=min(inner_w/cell.width, inner_h/cell.height)
            nw,nh=int(cell.width*sc),int(cell.height*sc)
            cell=cell.resize((nw,nh),Image.LANCZOS)
            out.paste(cell,(c*tw+(tw-nw)//2, r*th+(th-nh)//2))
    out.save(dst)
    print(dst,out.size,'bg',bg)
if __name__=='__main__':
    p,c,r,d=sys.argv[1:5]
    rebuild(p,d,int(c),int(r))
