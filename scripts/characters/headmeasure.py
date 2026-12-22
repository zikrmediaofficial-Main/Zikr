from PIL import Image
import numpy as np, sys

def bgcolor(im):
    a=np.asarray(im.convert('RGB')).astype(int)
    h,w,_=a.shape
    cs=[a[0,0],a[0,w-1],a[h-1,0],a[h-1,w-1]]
    return np.median(np.array(cs),axis=0)

def mask(im,tol=28):
    a=np.asarray(im.convert('RGB')).astype(int)
    bg=bgcolor(im)
    d=np.sqrt(((a-bg)**2).sum(axis=2))
    return d>tol, bg

def measure(im, verbose=False):
    m,bg=mask(im)
    h,w=m.shape
    widths=m.sum(axis=1)
    # first opaque row
    ys=np.nonzero(widths> w*0.01)[0]
    top=ys[0]; bot=ys[-1]
    # neck: local min of width between 45% and 85% of the span
    lo=int(top+0.45*(bot-top)); hi=int(top+0.88*(bot-top))
    band=widths[lo:hi]
    neck=lo+int(np.argmin(band))
    head=m[top:neck,:]
    hw_row=head.sum(axis=1)
    widest=top+int(np.argmax(hw_row))
    xs=np.nonzero(m[widest])[0]
    left,right=xs[0],xs[-1]
    hx=np.nonzero(m[top:neck].any(axis=0))[0]
    return dict(size=im.size, top=int(top), bottom=int(bot), neck=int(neck),
                head_w=int(right-left+1), head_cx=float((left+right)/2),
                head_left=int(hx[0]), head_right=int(hx[-1]), widest_row=int(widest),
                bg=[int(v) for v in bg])

if __name__=='__main__':
    for f in sys.argv[1:]:
        im=Image.open(f)
        print(f, measure(im))
