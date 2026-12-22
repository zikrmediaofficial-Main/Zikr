import sys, json
from PIL import Image, ImageDraw
import numpy as np

CELL_W, CELL_H = 557, 470
HEAD_TOP, HEAD_W, CX = 70, 262, 278.0
EYE_Y = HEAD_TOP + 0.63*HEAD_W            # 235.1
HALF  = 0.09*HEAD_W                       # 23.6
SAG   = 0.030*HEAD_W                      # 7.9
THICK = max(2, int(round(0.012*HEAD_W)))  # 3
CLOSED_Y = HEAD_TOP + 0.677*HEAD_W        # 247.4
EYE_DX = 0.17*HEAD_W                      # 44.5
CREASE = (58, 32, 24)

def sample_tone(mouths_path, col=0, row=0):
    im = Image.open(mouths_path).convert('RGB')
    a = np.asarray(im).astype(int)
    cell = a[row*CELL_H:(row+1)*CELL_H, col*CELL_W:(col+1)*CELL_W]
    pts = []
    for x in (int(CX-EYE_DX), int(CX+EYE_DX)):
        for y in (int(EYE_Y+0.055*HEAD_W), int(EYE_Y+0.075*HEAD_W)):
            pts.append(cell[y-4:y+4, x-8:x+8].reshape(-1,3))
    v = np.median(np.vstack(pts), axis=0)
    return tuple(int(round(c)) for c in v)

def crease(path, t, browup=False):
    layer = Image.new('RGBA', (CELL_W, CELL_H), (0,0,0,0))
    d = ImageDraw.Draw(layer)
    if t > 0:
        y_mid = EYE_Y + (CLOSED_Y-EYE_Y)*t + SAG*t
        y_end = EYE_Y + (CLOSED_Y-EYE_Y)*t - SAG*0.15*t
        if browup: y_mid -= 2; y_end -= 1.5
        for cxe in (CX-EYE_DX, CX+EYE_DX):
            pts=[]
            for i in range(41):
                u=i/40.0; x=cxe-HALF+2*HALF*u; k=(x-cxe)/HALF
                pts.append((x, y_mid-(y_mid-y_end)*(k*k)))
            d.line(pts, fill=CREASE+(255,), width=THICK, joint='curve')
    layer.save(path)

def build(slug, mouths, outdir):
    tone = sample_tone(mouths)
    base = f"{outdir}/{slug}-eye"
    Image.new('RGB',(256,256),tone).save(base+"-fill-tone.png")
    for name,t,bu in (("crease-third",1/3,False),("crease-twothird",2/3,False),
                      ("crease-closed",1.0,False),("crease-closed-browup",1.0,True)):
        crease(f"{base}-{name}.png", t, bu)
    m = {"character":slug,"cell":[CELL_W,CELL_H],"head_top":HEAD_TOP,"head_w":HEAD_W,"cx":CX,
         "eye_line_y":round(EYE_Y,1),"eye_line_frac":0.63,"eye_dx":round(EYE_DX,1),
         "eye_left_x":round(CX-EYE_DX,1),"eye_right_x":round(CX+EYE_DX,1),
         "crease":{"half_width":round(HALF,1),"sag":round(SAG,1),"thickness":THICK,
                   "closed_y":round(CLOSED_Y,1),"color_rgb":list(CREASE)},
         "lid_tone_rgb":list(tone),
         "mouth_line_y":round(HEAD_TOP+1.032*HEAD_W,1),
         "eye_to_mouth_px":round(0.402*HEAD_W,1)}
    open(f"{outdir}/{slug}-eye.json","w").write(json.dumps(m,indent=2))
    print(slug,"tone",tone,"eye_y %.1f"%EYE_Y)

if __name__ == '__main__':
    outdir = sys.argv[1]
    for spec in sys.argv[2:]:
        slug, mouths = spec.split('=')
        build(slug, mouths, outdir)
