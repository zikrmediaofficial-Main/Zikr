#!/usr/bin/env python3
"""After merging PR #1810, prove main actually carries the files.
Reads main's tree, recomputes the local blob shas, and prints what matches and what does not."""
import json,os,subprocess,urllib.request
TOK=open('/home/sandbox/.vault/github-pat-zikr-zikrmediaofficial-contactt-427513/password').read().strip()
REPO='zikrmediaofficial-Main/Zikr'; SUB='public/video/shows/characters'; SRC='/workspace/stage'
def api(p):
    r=urllib.request.Request('https://api.github.com'+p,headers={'Authorization':'Bearer '+TOK,'Accept':'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28'})
    return json.load(urllib.request.urlopen(r,timeout=90))
main=api(f'/repos/{REPO}/git/ref/heads/main')['object']['sha']
tree=api(f'/repos/{REPO}/git/trees/{main}?recursive=1')
remote={e['path']:e['sha'] for e in tree['tree'] if e['type']=='blob'}
local=[]
for root,_,fs in os.walk(os.path.join(SRC,SUB)):
    for f in fs: local.append(os.path.join(root,f))
local.sort()
shas=subprocess.run(['git','hash-object','--']+local,capture_output=True,text=True).stdout.split()
ok=bad=miss=0; bads=[]
for p,s in zip(local,shas):
    rel=os.path.relpath(p,SRC)
    if rel not in remote: miss+=1; bads.append(('MISSING',rel))
    elif remote[rel]!=s: bad+=1; bads.append(('DIFFERS',rel))
    else: ok+=1
print(f"main {main[:7]}: {ok} of {len(local)} cast files present and identical; {miss} missing; {bad} differing")
for t,r in bads[:15]: print(' ',t,r)
