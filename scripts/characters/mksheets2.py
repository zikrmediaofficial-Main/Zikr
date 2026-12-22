import subprocess, os
from PIL import Image
BG = '#f7f1e3'
W = 1400
S = '/workspace/stage/public/video/shows/characters/'
D = '/downloads/'

def label(text, size=44, color='#222'):
    out = '/tmp/lab_%d.png' % abs(hash(text))
    subprocess.run(['magick','-background',BG,'-fill',color,'-font','Noto-Sans-Arabic',
                    '-pointsize',str(size),'-size','%dx' % W,'pango:<span>%s</span>' % text, out], check=True)
    return Image.open(out).convert('RGB')

def build(title, bands, out):
    rows = [label(title, size=58, color='#111')]
    for lab, path in bands:
        rows.append(label(lab, size=42))
        im = Image.open(path).convert('RGB')
        h = int(im.height * W / im.width)
        rows.append(im.resize((W, h), Image.LANCZOS))
    gap = 22
    H = sum(r.height for r in rows) + gap*(len(rows)+1)
    c = Image.new('RGB', (W, H), BG)
    y = gap
    for r in rows:
        c.paste(r, (0, y)); y += r.height + gap
    c.save(out, 'JPEG', quality=86, optimize=True)
    print(out, c.size, os.path.getsize(out)//1024, 'KB')

chars = [
 ('ياسين','yasin','yasin-canon.png','ياسين'),
 ('عم فتحي','fathi','fathi-canon.png','عم فتحي'),
 ('عم رجب','rajab','rajab-canon-front.png','عم رجب'),
 ('حسن','hasan','hasan-canon-front.png','حسن'),
]
for name, slug, canon, title in chars:
    d = S+slug+'/'
    build(title, [
        ('الكانون', d+canon),
        ('أربع الزوايا', d+slug+'-turnaround.png'),
        ('التعبيرات', d+slug+'-expressions.png'),
        ('الوضعيات', d+slug+'-poses.png'),
        ('أشكال البق (ست حالات)', f'{D}{slug}-mouths-v3.png'),
        ('الرمشة وحركة الراس', d+slug+'-blink-turn.png'),
    ], f'{D}SHEET-{slug}.jpg')
