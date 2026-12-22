from PIL import Image
import numpy as np, sys, json

def bgcolor(a):
    h,w,_=a.shape
    cs=[a[0,0],a[0,w-1],a[h-1,0],a[h-1,w-1]]
    return np.median(np.array(cs),axis=0)

def cellstats(im):
    a=np.asarray(im.convert('RGB')).astype(int)
    bg=bgcolor(a)
    d=np.sqrt(((a-bg)**2).sum(axis=2))
    m=d>30
    h,w=m.shape
    # head: topmost 55% rows; find widest row there
    ys=np.nonzero(m.any(axis=1))[0]
    if len(ys)==0: return None
    top=ys[0]
    band=m[top:top+int(h*0.55),:]
    widths=band.sum(axis=1)
    # ignore rows with almost nothing (antialiasing)
    valid=np.nonzero(widths>w*0.05)[0]
    if len(valid)==0: return None
    wr=top+valid[int(np.argmax(widths[valid]))]
    xs=np.nonzero(m[wr])[0]
    # head bbox across head band
    hb=m[top:top+int(h*0.55),:]
    cols=np.nonzero(hb.any(axis=0))[0]
    return dict(top=int(top), widest_row=int(wr), head_w=int(xs[-1]-xs[0]+1),
                head_cx=float((xs[0]+xs[-1])/2), head_left=int(cols[0]), head_right=int(cols[-1]))

if __name__=='__main__':
    for f in sys.argv[1:]:
        im=Image.open(f); W,H=im.size
        print('==',f,im.size)
        out=[]
        for r in range(2):
            for c in range(3):
                cell=im.crop((int(W*c/3),int(H*r/2),int(W*(c+1)/3),int(H*(r+1)/2)))
                s=cellstats(cell)
                out.append(s)
                print('  cell',r*3+c+1,s)
