import json, subprocess, sys, time, io

TOK = io.open('/tmp/ghtok').read().strip()
REPO = 'zikrmediaofficial-Main/Zikr'
HOLD = {687, 686, 542}

def api(path, method='GET', data=None):
    cmd = ['curl', '-s', '-X', method, '-H', f'Authorization: Bearer {TOK}',
           '-H', 'Accept: application/vnd.github+json',
           f'https://api.github.com/repos/{REPO}{path}']
    if data is not None:
        cmd += ['-d', json.dumps(data)]
    out = subprocess.run(cmd, capture_output=True, text=True).stdout
    try:
        return json.loads(out)
    except Exception:
        return {'_raw': out}

def gate_state(sha):
    checks = api(f'/commits/{sha}/check-runs?per_page=60')
    runs = checks.get('check_runs', [])
    gates = [c for c in runs if c['name'] == 'ZIKR / Quality Gate']
    if not gates:
        return 'missing', runs
    done = [c for c in gates if c.get('status') == 'completed']
    if not done:
        return 'pending', runs
    if any(c.get('conclusion') == 'success' for c in done):
        return 'success', runs
    if any(c.get('conclusion') == 'failure' for c in done):
        return 'failure', runs
    return 'other:' + ','.join(str(c.get('conclusion')) for c in done), runs

def other_reds(runs):
    bad = [c['name'] for c in runs if c.get('conclusion') in ('failure', 'timed_out', 'cancelled')
           and c['name'] != 'ZIKR / Quality Gate']
    return bad

def merge(n, dry=True):
    pr = api(f'/pulls/{n}')
    if pr.get('draft'):
        return f'#{n} SKIP draft'
    if pr.get('merged'):
        return f'#{n} already merged'
    if pr.get('mergeable') is False or pr.get('mergeable_state') == 'dirty':
        return f'#{n} SKIP conflict ({pr.get("mergeable_state")})'
    sha = pr['head']['sha']
    state, runs = gate_state(sha)
    if state != 'success':
        reds = other_reds(runs)
        return f'#{n} STOP gate={state} sha={sha[:8]} other_reds={reds}'
    if dry:
        return f'#{n} READY sha={sha[:8]}'
    res = api(f'/pulls/{n}/merge', 'PUT', {
        'sha': sha, 'merge_method': 'squash',
        'commit_title': pr['title'][:200] + f' (#{n})'})
    return f'#{n} merge={res.get("merged")} {str(res.get("message"))[:60]} newsha={str(res.get("sha"))[:8]}'

if __name__ == '__main__':
    dry = '--merge' not in sys.argv
    nums = [int(x) for x in sys.argv[1:] if x.isdigit()]
    for n in nums:
        if n in HOLD:
            print(f'#{n} HELD by policy')
            continue
        line = merge(n, dry=dry)
        print(line)
        if ' STOP ' in line:
            print('train stopped at first red')
            break
        time.sleep(1)
