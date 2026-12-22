from PIL import Image
import numpy as np
from scipy import ndimage as ndi
import buildmouths as B

GREY=np.array([128,128,128],dtype=float)
CELL=1024; HEAD_W=432; HEAD_TOP=13; CX=470

def key_and_place(im, colbox, dst, cream_dst=None):
    c0,c1=colbox
    a=B.load(im); d=np.sqrt(((a-GREY)**2).sum(axis=2)); m=d>35
    sub=m[:,c0:c1+1]; rr=np.nonzero(sub.any(axis=1))[0]
    top=rr[0]
    band=sub[top:top+int(0.30*im.height),:]
    widths=band.sum(axis=1); wr=int(np.argmax(widths)); xs=np.nonzero(band[wr])[0]
    hw=xs[-1]-xs[0]+1; cx=c0+(xs[0]+xs[-1])/2
    s=HEAD_W/hw; cw=int(round(CELL/s))
    canvas=Image.new('RGB',(cw,cw),(128,128,128))
    col=im.crop((c0,0,c1+1,im.height))
    canvas.paste(col,(int(round(CX/s-(cx-c0))), int(round(HEAD_TOP/s-top))))
    ca=B.load(canvas); dd=np.sqrt(((ca-GREY)**2).sum(axis=2))
    fig=~(dd<=30)
    fig=ndi.binary_fill_holes(fig)
    lb,k=ndi.label(fig)
    if k>1:
        sizes=ndi.sum(fig,lb,range(1,k+1)); fig=(lb==(int(np.argmax(sizes))+1))
    fig=ndi.binary_closing(fig,np.ones((3,3))); fig=ndi.binary_fill_holes(fig)
    f=Image.fromarray(np.dstack([ca.astype(np.uint8),np.where(fig,255,0).astype(np.uint8)]),'RGBA').resize((CELL,CELL),Image.LANCZOS)
    al=np.asarray(f)[:,:,3]>10; rr2=np.nonzero(al.any(axis=1))[0]
    band2=al[rr2[0]:rr2[0]+int(0.30*CELL),:]
    w2=band2.sum(axis=1); wr2=int(np.argmax(w2)); xs2=np.nonzero(band2[wr2])[0]
    dx=int(round(470-(xs2[0]+xs2[-1])/2)); dy=int(round(13-rr2[0]))
    if dx or dy: f=f.transform((CELL,CELL),Image.AFFINE,(1,0,-dx,0,1,-dy),resample=Image.NEAREST)
    f.save(dst)
    if cream_dst:
        cream=Image.new('RGB',(640,640),(251,247,239)); sm=f.resize((640,640),Image.LANCZOS); cream.paste(sm,(0,0),sm)
        cream.save(cream_dst)
    al=np.asarray(f)[:,:,3]>10; rr3=np.nonzero(al.any(axis=1))[0]
    band3=al[rr3[0]:rr3[0]+int(0.30*CELL),:]
    w3=band3.sum(axis=1); wr3=int(np.argmax(w3)); xs3=np.nonzero(band3[wr3])[0]
    return dict(top=int(rr3[0]), headw=int(xs3[-1]-xs3[0]+1), cx=round(float((xs3[0]+xs3[-1])/2),1))

def grid_boxes(im, n):
    W=im.width
    return [(round(i*W/n), round((i+1)*W/n)-1) for i in range(n)]
