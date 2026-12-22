import subprocess, os
from PIL import Image
BG = '#f7f1e3'
W = 1400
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
        im = Image.open(D + path).convert('RGB')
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

build('ياسين', [('الكانون','yasin-canon.png'),('أربع الزوايا','yasin-turnaround.png'),
    ('التعبيرات','yasin-expressions.png'),('الوضعيات','yasin-poses.png'),
    ('أشكال البق','yasin-mouths (1).png'),('الرمشة وحركة الراس','yasin-blink-turn.png')],
    D+'SHEET-yasin.jpg')
build('عم فتحي', [('الكانون','fathi-canon.png'),('أربع الزوايا','fathi-turnaround.png'),
    ('التعبيرات','fathi-expressions.png'),('الوضعيات','fathi-poses.png'),
    ('أشكال البق','fathi-mouths.png'),('الرمشة وحركة الراس','fathi-blink-turn.png')],
    D+'SHEET-fathi.jpg')
build('عم رجب', [('الكانون','rajab-canon-front.png'),('أربع الزوايا','rajab-turnaround.png'),
    ('التعبيرات','rajab-expressions.png'),('الوضعيات','rajab-poses.png'),
    ('أشكال البق','rajab-mouths.png'),('الرمشة وحركة الراس','rajab-blink-turn.png')],
    D+'SHEET-rajab.jpg')
build('حسن', [('الكانون','hasan-canon-front.png'),('أربع الزوايا','hasan-turnaround.png'),
    ('التعبيرات','hasan-expressions.png'),('الوضعيات','hasan-poses.png'),
    ('أشكال البق','hasan-mouths.png'),('الرمشة وحركة الراس','hasan-blink-turn.png')],
    D+'SHEET-hasan.jpg')
build('الرواد - تلاتة على طربيزة واحدة، صوت واحد', [('الكانون','ruwad-canon-v3.png'),
    ('أربع الزوايا - التلاتة','ruwad-turnaround.png'),('أربع الزوايا - التاني والتالت','ruwad-turnaround-two.png'),
    ('التعبيرات - المتكلم','ruwad-expressions.png'),('الوضعيات - التلاتة','ruwad-poses.png'),
    ('أشكال البق - المتكلم','ruwad-mouths.png'),('الرمشة وحركة الراس - المتكلم','ruwad-blink-turn.png'),
    ('الرمشة - التاني والتالت','ruwad-blink-two.png')],
    D+'SHEET-ruwad.jpg')
