import json, subprocess, io, time, sys
TOK = io.open('/tmp/ghtok').read().strip()
REPO = 'zikrmediaofficial-Main/Zikr'
HOLD = {542, 686, 687}
def api(path, method='GET', data=None):
    cmd = ['curl','-s','-X',method,'-H',f'Authorization: Bearer {TOK}','-H','Accept: application/vnd.github+json',f'https://api.github.com/repos/{REPO}{path}']
    if data is not None: cmd += ['-d', json.dumps(data)]
    out = subprocess.run(cmd, capture_output=True, text=True).stdout
    try: return json.loads(out)
    except Exception: return {}
def gate(sha):
    runs = api(f'/commits/{sha}/check-runs?per_page=60').get('check_runs',[])
    gates=[c for c in runs if c['name']=='ZIKR / Quality Gate' and c.get('status')=='completed']
    others=[c['name'] for c in runs if c.get('conclusion')=='failure' and c['name']!='ZIKR / Quality Gate']
    return (any(c.get('conclusion')=='success' for c in gates) and not others), others
nums=[int(x) for x in io.open(sys.argv[1]).read().split()]
merged,conflicts,reds,skipped=[],[],[],[]
for n in nums:
    if n in HOLD: skipped.append((n,'held')); continue
    pr=None
    for attempt in range(6):
        pr = api(f'/pulls/{n}')
        if not pr or 'head' not in pr: break
        if pr.get('mergeable') is not None: break
        time.sleep(1.5)
    if not pr or 'head' not in pr: skipped.append((n,'unreadable')); continue
    if pr.get('merged') or pr.get('state')!='open': skipped.append((n,'not open')); continue
    if pr.get('draft'): skipped.append((n,'draft')); continue
    if pr.get('mergeable') is False or pr.get('mergeable_state')=='dirty':
        conflicts.append((n,'dirty')); continue
    sha=pr['head']['sha']
    ok,others=gate(sha)
    if not ok: reds.append((n, ','.join(others[:2]) or 'gate not green')); continue
    res=api(f'/pulls/{n}/merge','PUT',{'sha':sha,'merge_method':'squash','commit_title':pr['title'][:180]+f' (#{n})'})
    if res.get('merged'): merged.append((n,str(res.get('sha'))[:8]))
    else:
        m=str(res.get('message'))
        (conflicts if 'not mergeable' in m or 'conflict' in m.lower() else skipped).append((n,m[:70]))
    time.sleep(0.4)
print('MERGED',len(merged))
for n,s in merged: print('  #%d %s'%(n,s))
print('CONFLICTS',len(conflicts))
for n,s in conflicts: print('  #%d %s'%(n,s))
print('SKIPPED',len(skipped))
for n,s in skipped: print('  #%d %s'%(n,s))
print('REDS',len(reds))
for n,s in reds: print('  #%d %s'%(n,s))
