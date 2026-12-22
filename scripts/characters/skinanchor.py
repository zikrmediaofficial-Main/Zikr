import sys
from PIL import Image
import numpy as np
from collections import deque
CW,CH=557,470

def comps(mask):
    h,w=mask.shape; seen=np.zeros_like(mask,dtype=bool); out=[]
    for y in range(h):
        row=mask[y]
        for x in np.nonzero(row)[0]:
            if seen[y,x]: continue
            q=deque([(y,x)]); seen[y,x]=True; pts=[]
            while q:
                cy,cx=q.popleft(); pts.append((cy,cx))
                for dy,dx in ((1,0),(-1,0),(0,1),(0,-1),(1,1),(1,-1),(-1,1),(-1,-1)):
                    ny,nx=cy+dy,cx+dx
                    if 0<=ny<h and 0<=nx<w and mask[ny,nx] and not seen[ny,nx]:
                        seen[ny,nx]=True; q.append((ny,nx))
            if len(pts)>500: out.append(pts)
    return out

def anchor(path):
    im=Image.open(path).convert('RGB'); a=np.asarray(im).astype(int)
    h,w,_=a.shape
    bg=np.median(np.array([a[0,0],a[0,w-1],a[h-1,0],a[h-1,w-1]]),axis=0)
    res=[]
    for i in range(6):
        c,r=i%3,i//3
        cell=a[r*CH:(r+1)*CH, c*CW:(c+1)*CW]
        d=np.sqrt(((cell-bg)**2).sum(axis=2)); fig=d>28
        rows=np.nonzero(fig.any(axis=1))[0]; y0=rows[0]
        cols=np.nonzero(fig.any(axis=0))[0]
        span=rows[-1]-y0
        # central cheek window
        cy0=y0+int(span*0.32); cy1=y0+int(span*0.52)
        cx0=int(CW*0.42); cx1=int(CW*0.58)
        win=cell[cy0:cy1, cx0:cx1].reshape(-1,3)
        keys=(win//6).astype(np.int32); kk=keys[:,0]*10000+keys[:,1]*100+keys[:,2]
        vals,cnts=np.unique(kk,return_counts=True); mode=vals[np.argmax(cnts)]
        target=np.array([(mode//10000)*6+3, ((mode//100)%100)*6+3, (mode%100)*6+3])
        m=np.sqrt(((cell-target)**2).sum(axis=2))<20
        cs=comps(m)
        if not cs: res.append(None); continue
        best=max(cs,key=len)
        ys=[p[0] for p in best]; xs=[p[1] for p in best]
        res.append(dict(w=max(xs)-min(xs)+1,h=max(ys)-min(ys)+1,
                        cx=(min(xs)+max(xs))/2,cy=(min(ys)+max(ys))/2,y0=min(ys),area=len(best)))
    return res

for p in sys.argv[1:]:
    rs=anchor(p); print('==',p)
    for i,c in enumerate(rs,1):
        if c is None: print('  %d  no skin comp'%i); continue
        print('  %d skin w=%3d h=%3d cx=%6.1f cy=%6.1f top=%3d'%(i,c['w'],c['h'],c['cx'],c['cy'],c['y0']))
    for k in ['w','h','cx','cy','y0']:
        v=[c[k] for c in rs if c]
        if v: print('  spread %-3s min=%.1f max=%.1f range=%.1f'%(k,min(v),max(v),max(v)-min(v)))
