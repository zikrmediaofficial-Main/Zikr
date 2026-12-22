import sys
from PIL import Image
import numpy as np
from collections import deque
CW,CH=557,470
def largest(mask):
    h,w=mask.shape; seen=np.zeros_like(mask,dtype=bool); best=None
    for y in range(0,h,4):
        for x in range(0,w,4):
            if mask[y,x] and not seen[y,x]:
                q=deque([(y,x)]); seen[y,x]=True; comp=[]
                while q:
                    cy,cx=q.popleft(); comp.append((cy,cx))
                    for dy,dx in ((1,0),(-1,0),(0,1),(0,-1)):
                        ny,nx=cy+dy,cx+dx
                        if 0<=ny<h and 0<=nx<w and mask[ny,nx] and not seen[ny,nx]:
                            seen[ny,nx]=True; q.append((ny,nx))
                if best is None or len(comp)>len(best): best=comp
    return best
def face(path):
    im=Image.open(path).convert('RGB'); a=np.asarray(im).astype(int)
    h,w,_=a.shape
    bg=np.median(np.array([a[0,0],a[0,w-1],a[h-1,0],a[h-1,w-1]]),axis=0)
    res=[]
    for i in range(6):
        c,r=i%3,i//3
        cell=a[r*CH:(r+1)*CH, c*CW:(c+1)*CW]
        flat=cell.reshape(-1,3)
        d=np.sqrt(((flat-bg)**2).sum(axis=1))
        keep=flat[d>30]
        # mode colour
        keys=(keep//8).astype(np.int32); kk=keys[:,0]*4096+keys[:,1]*64+keys[:,2]
        vals,cnts=np.unique(kk,return_counts=True)
        mode=vals[np.argmax(cnts)]
        target=np.array([(mode//4096)*8+4, ((mode//64)%64)*8+4, (mode%64)*8+4])
        dd=np.sqrt(((cell-target)**2).sum(axis=2))
        m=dd<26
        comp=largest(m)
        ys=[p[0] for p in comp]; xs=[p[1] for p in comp]
        res.append(dict(x0=min(xs),x1=max(xs),y0=min(ys),y1=max(ys),
                        w=max(xs)-min(xs)+1,h=max(ys)-min(ys)+1,
                        cx=(min(xs)+max(xs))/2, cy=(min(ys)+max(ys))/2,
                        area=len(comp)))
    return res
for p in sys.argv[1:]:
    rs=face(p); print('==',p)
    for i,c in enumerate(rs,1):
        print('  %d face w=%3d h=%3d cx=%6.1f cy=%6.1f y0=%3d'%(i,c['w'],c['h'],c['cx'],c['cy'],c['y0']))
    for k in ['w','h','cx','cy','y0']:
        v=[c[k] for c in rs]
        print('  spread %-3s min=%.1f max=%.1f range=%.1f'%(k,min(v),max(v),max(v)-min(v)))
