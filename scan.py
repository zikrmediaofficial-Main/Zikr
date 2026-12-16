import json, subprocess, io, collections

TOK = io.open('/tmp/ghtok').read().strip()
REPO = 'zikrmediaofficial-Main/Zikr'

def api(path):
    out = subprocess.run(['curl', '-s', '-H', f'Authorization: Bearer {TOK}',
                          '-H', 'Accept: application/vnd.github+json',
                          f'https://api.github.com/repos/{REPO}{path}'],
                         capture_output=True, text=True).stdout
    try:
        return json.loads(out)
    except Exception:
        return {}

prs = json.load(io.open('/tmp/o1.json')) + json.load(io.open('/tmp/o2.json'))
buckets = collections.Counter()
detail = []
for p in prs:
    n = p['number']; sha = p['head']['sha']
    if p.get('draft'):
        buckets['draft'] += 1; detail.append((n, 'draft', p['title'][:50])); continue
    checks = api(f'/commits/{sha}/check-runs?per_page=60').get('check_runs', [])
    gates = [c for c in checks if c['name'] == 'ZIKR / Quality Gate']
    done = [c for c in gates if c.get('status') == 'completed']
    others_red = [c['name'] for c in checks if c.get('conclusion') == 'failure' and c['name'] != 'ZIKR / Quality Gate']
    if any(c.get('conclusion') == 'success' for c in done):
        if others_red:
            buckets['gate green, other red'] += 1; detail.append((n, 'other-red', ','.join(others_red[:2])))
        else:
            buckets['ready'] += 1; detail.append((n, 'ready', p['title'][:50]))
    elif any(c.get('conclusion') == 'failure' for c in done):
        buckets['gate red'] += 1; detail.append((n, 'red', p['title'][:50]))
    elif done:
        buckets['skipped/other'] += 1; detail.append((n, 'skip', p['title'][:50]))
    else:
        buckets['no gate yet'] += 1; detail.append((n, 'pending', p['title'][:50]))

print('open PRs scanned:', len(prs))
for k, v in buckets.most_common():
    print(f'  {k:22s} {v}')
print()
print('READY TO MERGE NOW:')
for n, tag, t in sorted(detail):
    if tag == 'ready':
        print(f'  #{n} {t}')
print()
print('GATE RED (needs a person):')
for n, tag, t in sorted(detail):
    if tag in ('red', 'other-red'):
        print(f'  #{n} [{tag}] {t}')
