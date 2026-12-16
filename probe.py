import re, io, sys

def vis(h):
    b = re.sub(r'<script.*?</script>', '', h, flags=re.S)
    t = re.sub(r'<[^>]+>', ' ', b)
    return re.sub(r'\s+', ' ', t).strip()

path = sys.argv[1]
h = io.open(path, encoding='utf-8', errors='replace').read()
t = vis(h)
i = t.find('منصة إسلامية')
print("bytes=%d visible=%d footer_at=%s" % (len(h), len(t), i if i > 0 else 'none'))
runs = re.findall(r'[\u0600-\u06FF][\u0600-\u06FF\s\.\,\:\؛\؟0-9]{60,}', h)
print("arabic runs >=60 chars anywhere (incl. scripts):", len(runs))
for r in runs[:2]:
    print("   ", r.strip()[:150])
print("has hadith marker:", 'حدثنا' in h)
print("next_f chunks:", h.count('self.__next_f'))
