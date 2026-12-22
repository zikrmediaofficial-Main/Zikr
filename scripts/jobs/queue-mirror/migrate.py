import json,subprocess,sys,re,time,urllib.request
from urllib.parse import urlsplit
PAT=open('/home/sandbox/.vault/zikr-supabase-personal-access-token-new-06daf1/password').read().strip()
CF=open('/home/sandbox/.vault/cloudflare-zikr-api-token-761f1b/password').read().strip()
ACCT='c5e28f5162f5ab81b66d765d0f19047d'; DB='148404f8-686e-49b0-bdf1-f885377c1e41'
# Management API egress accounting is undocumented; count response bytes and keep refresh volume bounded.
PG_METRICS={'query_count':0,'response_body_bytes':0}

def _record_pg_response(url, raw):
    if urlsplit(url).netloc == 'api.supabase.com':
        PG_METRICS['query_count'] += 1
        PG_METRICS['response_body_bytes'] += len(raw)

def _post(url, body, headers):
    req=urllib.request.Request(url, data=json.dumps(body).encode(), headers=headers, method='POST')
    try:
        with urllib.request.urlopen(req, timeout=180) as r:
            raw=r.read()
            _record_pg_response(url,raw)
            return json.loads(raw.decode())
    except urllib.error.HTTPError as e:
        raw=e.read()
        _record_pg_response(url,raw)
        detail=raw.decode(errors='replace')[:600]
        raise SystemExit('HTTP %s from %s: %s'%(e.code,url.split('/')[2],detail))

def pg(sql):
    # Beta read-only Management API query path, usable while project PostgREST is 402-restricted.
    # Supabase has not documented whether its response bytes count toward egress; response bytes
    # are measured and the mirror is bounded to four deltas plus two weekly full reconciles.
    return _post('https://api.supabase.com/v1/projects/zqtssvlvmkzeeyqghqfk/database/query/read-only',
                 {'query':sql}, {'Authorization':'Bearer '+PAT,'Content-Type':'application/json'})

def d1(sql):
    return _post(f'https://api.cloudflare.com/client/v4/accounts/{ACCT}/d1/database/{DB}/query',
                 {'sql':sql}, {'Authorization':'Bearer '+CF,'Content-Type':'application/json'})

TS=re.compile(r'^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})(\.\d+)?([+-]\d{2}(:?\d{2})?|Z)?$')
def norm_ts(v):
    m=TS.match(v.strip())
    if not m: return v
    date,t,frac,tz=m.group(1),m.group(2),m.group(3) or '.0',m.group(4)
    ms=(frac[1:]+'000')[:3]
    return f"{date}T{t}.{ms}Z"

def lit(v,coltype):
    if v is None: return 'NULL'
    if isinstance(v,bool): return '1' if v else '0'
    if coltype in ('jsonb','json','ARRAY'):
        return "'"+json.dumps(v,ensure_ascii=False,separators=(',',':')).replace("'","''")+"'"
    if isinstance(v,(int,float)): return str(v)
    if isinstance(v,(dict,list)): return "'"+json.dumps(v,ensure_ascii=False,separators=(',',':')).replace("'","''")+"'"
    s=str(v)
    if coltype=='ts': s=norm_ts(s)
    s=s.replace('\x00','').replace("'","''")
    return "'"+s+"'"

def coltypes(table):
    r=pg("select column_name, data_type, udt_name from information_schema.columns where table_schema='public' and table_name='%s' order by ordinal_position"%table)
    return [(c['column_name'], c['data_type'], c['udt_name']) for c in r]

def pk_of(table):
    escaped=table.replace("'","''")
    r=pg("select a.attname from pg_catalog.pg_index i join pg_catalog.pg_class c on c.oid=i.indrelid join pg_catalog.pg_attribute a on a.attrelid=i.indrelid and a.attnum=any(i.indkey) where i.indisprimary and c.relnamespace='public'::pg_catalog.regnamespace and c.relname='%s' limit 1"%escaped)
    return r[0]['attname'] if r else 'id'

def migrate(table, cols, order=None, page=1500, verbose=True):
    order=order or pk_of(table)
    """cols: list of (name, coltype). Copies every row from Postgres into D1."""
    names=[c[0] for c in cols]
    total=pg("select count(*) as n from public.%s"%table)[0]['n']
    done=0
    while done<total:
        rows=pg("select %s from public.%s order by %s limit %d offset %d"%(','.join('"%s"'%n for n in names),table,order,page,done))
        if not rows: break
        stmts=[]; batch=[]
        for row in rows:
            batch.append('('+','.join(lit(row.get(n),c[1]) for n,c in zip(names,cols))+')')
        # split into statements under ~90KB
        cur=[]; size=0
        for b in batch:
            blen=len(b.encode('utf-8'))+1
            if size+blen>60000 and cur:
                stmts.append(cur); cur=[]; size=0
            cur.append(b); size+=blen
        if cur: stmts.append(cur)
        for s in stmts:
            sql="INSERT OR REPLACE INTO %s (%s) VALUES %s"%(table,','.join(names),','.join(s))
            r=d1(sql)
            if not r.get('success'):
                raise SystemExit('D1 insert failed for %s: %s'%(table,json.dumps(r.get('errors'))[:800]))
        done+=len(rows)
        if verbose: print(f"  {table}: {done}/{total}",flush=True)
    got=d1("select count(*) as n from %s"%table)['result'][0]['results'][0]['n']
    print(f"{table}: source={total} d1={got} {'OK' if got==total else 'MISMATCH'}",flush=True)
    return total,got

def d1_columns(table):
    r=d1("select name from pragma_table_info('%s')"%table)
    return {x['name'] for x in r['result'][0]['results']}

if __name__=='__main__':
    table=sys.argv[1]
    have=d1_columns(table)
    ct=[c for c in coltypes(table) if c[0] in have]
    skipped=[c[0] for c in coltypes(table) if c[0] not in have]
    if skipped: print('  columns not in D1 (skipped):', ', '.join(skipped))
    migrate(table,ct)
