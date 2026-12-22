import subprocess, sys, os
from PIL import Image

BG = '#f7f1e3'

def label_png(text, size=46, width=1600, color='#1a1a1a'):
    out = '/tmp/_lab_%d.png' % abs(hash(text))
    markup = '<span>%s</span>' % text
    subprocess.run(['magick','-background',BG,'-fill',color,'-font','Noto-Sans-Arabic',
                    '-pointsize',str(size),'-size','%dx' % width,'pango:'+markup, out], check=True)
    return out

def build(title, bands, out_path, width=1600):
    # bands: list of (arabic_label, image_path or None)
    parts = []
    parts.append(label_png(title, size=64, width=width, color='#111'))
    for lab, img in bands:
        parts.append(label_png(lab, size=40, width=width, color='#333'))
        if img and os.path.exists(img):
            im = Image.open(img).convert('RGB')
            h = int(im.height * width / im.width)
            parts.append_im = None
            parts[-1] = (parts[-1], im.resize((width, h), Image.LANCZOS))
    # flatten
    rows = []
    for p in parts:
        if isinstance(p, tuple):
            rows.append(p[0]); rows.append(p[1])
        else:
            rows.append(p)
    imgs = [Image.open(p).convert('RGB') if isinstance(p,str) else p for p in rows]
    gap = 26
    total_h = sum(i.height for i in imgs) + gap*(len(imgs)+1)
    canvas = Image.new('RGB', (width, total_h), BG)
    y = gap
    for i in imgs:
        canvas.paste(i, (0, y)); y += i.height + gap
    canvas.save(out_path, 'PNG')
    print(out_path, canvas.size)

if __name__ == '__main__':
    pass
