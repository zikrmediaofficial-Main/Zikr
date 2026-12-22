import sys
from PIL import Image
import numpy as np
CW,CH=557,470
def cells(path):
    im=Image.open(path).convert('RGB'); a=np.asarray(im).astype(int)
    h,w,_=a.shape
    bg=np.median(np.array([a[0,0],a[0,w-1],a[h-1,0],a[h-1,w-1]]),axis=0)
    d=np.sqrt(((a-bg)**2).sum(axis=2)); m=d>28
    out=[]
    for i in range(6):
        c,r=i%3,i//3
        sub=m[r*CH:(r+1)*CH, c*CW:(c+1)*CW]
        rows=np.nonzero(sub.any(axis=1))[0]
        y0=int(rows[0]); y1=int(rows[-1])
        span=y1-y0
        top=sub[y0:y0+int(span*0.45)]
        widths=top.sum(axis=1)
        wr=int(np.argmax(widths)); xs=np.nonzero(top[wr])[0]
        # face-only width: exclude hair by measuring at the widest row below 55% of head span
        lo=sub[y0+int(span*0.30):y0+int(span*0.55)]
        lw=lo.sum(axis=1); lr=int(np.argmax(lw)); lxs=np.nonzero(lo[lr])[0]
        out.append(dict(y0=y0,head_w=int(xs[-1]-xs[0]+1),cx=float((xs[0]+xs[-1])/2),
                        low_w=int(lxs[-1]-lxs[0]+1),low_cx=float((lxs[0]+lxs[-1])/2),
                        low_y=int(y0+int(span*0.30)+lr),fig_top=y0))
    return out
for p in sys.argv[1:]:
    cs=cells(p)
    print('==',p)
    for i,c in enumerate(cs,1):
        print('  %d  top=%3d  head_w=%3d  cx=%6.1f  lower_w=%3d  lower_cx=%6.1f (y=%d)'%(
            i,c['y0'],c['head_w'],c['cx'],c['low_w'],c['low_cx'],c['low_y']))
    for k in ['y0','head_w','cx','low_w','low_cx']:
        v=[c[k] for c in cs]
        print('  spread %-7s min=%.1f max=%.1f  range=%.1f'%(k,min(v),max(v),max(v)-min(v)))
