import json, subprocess, sys, io

def sh(cmd):
    return subprocess.run(cmd, shell=True, capture_output=True, text=True).stdout.strip()

prs = json.load(io.open('/tmp/openprs.json'))
if isinstance(prs, dict):
    prs = prs.get('pulls', [])
pr_by_ref = {}
for p in prs:
    pr_by_ref[p['head']['ref']] = p

branches = [b for b in sh("git for-each-ref --format='%(refname:short)' refs/remotes/origin").split('\n')
            if b and not b.endswith('/HEAD')]
rows = []
for b in branches:
    name = b.replace('origin/', '')
    date = sh(f"git log -1 --format='%cs' {b}")
    counts = sh(f"git rev-list --count --left-right origin/main...{b}")
    try:
        behind, ahead = [int(x) for x in counts.split()]
    except Exception:
        behind, ahead = -1, -1
    subject = sh(f"git log -1 --format='%s' {b}")[:80]
    pr = pr_by_ref.get(name)
    rows.append({
        'name': name, 'date': date, 'ahead': ahead, 'behind': behind,
        'subject': subject,
        'pr': pr['number'] if pr else None,
        'pr_title': (pr['title'][:70] if pr else ''),
        'pr_draft': bool(pr.get('draft')) if pr else None,
    })

rows.sort(key=lambda r: r['date'], reverse=True)
print("total branches:", len(rows))
print()
print("=== WITH AN OPEN PR ===")
for r in rows:
    if r['pr']:
        print(f"{r['name']:<46} {r['date']}  +{r['ahead']}/-{r['behind']}  PR#{r['pr']}{' draft' if r['pr_draft'] else ''}  {r['pr_title']}")
print()
print("=== NO OPEN PR ===")
for r in rows:
    if not r['pr']:
        print(f"{r['name']:<46} {r['date']}  +{r['ahead']}/-{r['behind']}  {r['subject']}")
