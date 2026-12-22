"""Bounded Postgres-to-D1 mirror for the six queue/admin bookkeeping tables.

Default mode reads only updated_at deltas for the four mutable queue tables. If a table has no
watermark, that table is read fully once. video_automation_runs and video_branch_skips have no
reliable updated_at column, so they are omitted from the delta cycle and are read only when the
caller explicitly requests a full reconcile (the intended cadence is weekly).

The source is Supabase's Beta Management API read-only SQL endpoint. Supabase has not documented
whether its response bytes count toward project egress. This code measures response-body bytes and
bounds routine volume to four deltas plus two weekly full reconciles; it does not assume exemption.

No D1-only rows are deleted. D1-newer or equal-timestamp/different-content rows are reported as
conflicts and are never overwritten. Existing-row changes on the two full-only tables cannot be
directed safely without updated_at, so they are reported and left untouched until the schema fix.
"""
import argparse
import datetime as dt
import json
import re
import sys

from migrate import pg, d1, coltypes, pk_of, norm_ts, d1_columns, PG_METRICS

TABLES = [
    'video_generation_requests',
    'social_publish_queue',
    'videos',
    'content_publish_queue',
    'video_automation_runs',
    'video_branch_skips',
]
DELTA_TABLES = [
    'video_generation_requests',
    'social_publish_queue',
    'videos',
    'content_publish_queue',
]
WEEKLY_FULL_ONLY = ['video_automation_runs', 'video_branch_skips']
WATERMARK_TABLE = 'queue_mirror_watermarks'
PAGE = 400
MAX_SQL_BYTES = 55000

TS = re.compile(r'^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:[+-]\d{2}(?::?\d{2})?|Z)?$')


def canon(v):
    if v is None:
        return None
    if isinstance(v, bool):
        return 'n:1' if v else 'n:0'
    if isinstance(v, (dict, list)):
        return 'j:' + json.dumps(v, sort_keys=True, ensure_ascii=False)
    if isinstance(v, (int, float)):
        return 'n:%g' % float(v)
    s = str(v)
    if s[:1] in '{[':
        try:
            return 'j:' + json.dumps(json.loads(s), sort_keys=True, ensure_ascii=False)
        except Exception:
            pass
    if TS.match(s.strip()):
        # D1 stores mirror timestamps at millisecond precision. Normalize to UTC, then truncate
        # both source and mirror values to that common precision so sub-millisecond formatting
        # differences do not masquerade as field drift.
        return 'ts:' + iso_utc_millis(s.strip())
    try:
        if re.match(r'^-?\d+(\.\d+)?$', s.strip()):
            return 'n:%g' % float(s)
    except Exception:
        pass
    return 's:' + s


def quote_ident(value):
    return '"' + str(value).replace('"', '""') + '"'


def quote_lit(value):
    return "'" + str(value).replace("'", "''") + "'"


def parse_utc(value):
    if value is None:
        raise ValueError('timestamp is null')
    s = str(value).strip().replace(' ', 'T', 1)
    match = re.match(r'^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d+))?(Z|[+-]\d{2}(?::?\d{2})?)?$', s)
    if match:
        base, fraction, zone = match.groups()
        fraction = ('.' + (fraction + '000000')[:6]) if fraction is not None else ''
        if zone == 'Z':
            zone = '+00:00'
        elif zone and len(zone) == 3:
            zone += ':00'
        elif zone and len(zone) == 5:
            zone = zone[:3] + ':' + zone[3:]
        s = base + fraction + (zone or '')
    parsed = dt.datetime.fromisoformat(s)
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=dt.timezone.utc)
    return parsed.astimezone(dt.timezone.utc)


def iso_utc(value):
    parsed = parse_utc(value)
    return parsed.isoformat(timespec='microseconds').replace('+00:00', 'Z')


def utc_millis(value):
    parsed = parse_utc(value)
    return parsed.replace(microsecond=(parsed.microsecond // 1000) * 1000)


def iso_utc_millis(value):
    return utc_millis(value).isoformat(timespec='milliseconds').replace('+00:00', 'Z')


def local_utc_now():
    return dt.datetime.now(dt.timezone.utc).isoformat(timespec='microseconds').replace('+00:00', 'Z')


def pg_cutoff():
    rows = pg('select now() as cutoff')
    if not rows or not rows[0].get('cutoff'):
        raise SystemExit('Postgres returned no cutoff timestamp')
    return iso_utc(rows[0]['cutoff'])


def pg_table_name(table):
    return 'public.' + quote_ident(table)


def pg_rows_full(table):
    types = coltypes(table)
    cols = [c[0] for c in types]
    pk = pk_of(table)
    total = pg('select count(*) as n from %s' % pg_table_name(table))[0]['n']
    out = []
    for offset in range(0, max(total, 1), PAGE):
        sql = 'select %s from %s order by %s limit %d offset %d' % (
            ','.join(quote_ident(c) for c in cols), pg_table_name(table), quote_ident(pk), PAGE, offset)
        rows = pg(sql)
        if not rows:
            break
        out.extend(rows)
    return types, pk, out


def pg_rows_delta(table, watermark, cutoff):
    """Keyset-page only rows updated since the per-table D1 watermark."""
    types = coltypes(table)
    cols = [c[0] for c in types]
    pk = pk_of(table)
    wm = quote_lit(iso_utc(watermark))
    upper = quote_lit(iso_utc(cutoff))
    out = []
    cursor = None
    while True:
        clauses = ['%s >= %s' % (quote_ident('updated_at'), wm),
                   '%s <= %s' % (quote_ident('updated_at'), upper)]
        if cursor is not None:
            cursor_ts, cursor_pk = cursor
            clauses.append('(%s,%s) > (%s,%s)' % (
                quote_ident('updated_at'), quote_ident(pk),
                quote_lit(iso_utc(cursor_ts)), quote_lit(cursor_pk)))
        sql = 'select %s from %s where %s order by %s,%s limit %d' % (
            ','.join(quote_ident(c) for c in cols), pg_table_name(table),
            ' AND '.join(clauses), quote_ident('updated_at'), quote_ident(pk), PAGE)
        rows = pg(sql)
        if not rows:
            break
        out.extend(rows)
        if len(rows) < PAGE:
            break
        last = rows[-1]
        if last.get('updated_at') is None or last.get(pk) is None:
            raise SystemExit('Delta cursor is missing updated_at or primary key on %s' % table)
        cursor = (last['updated_at'], last[pk])
    return types, pk, out


def d1_results(sql, context):
    result = d1(sql)
    if not result.get('success'):
        raise SystemExit('D1 %s failed: %s' % (context, json.dumps(result.get('errors'))[:600]))
    batches = result.get('result') or []
    return batches[0].get('results', []) if batches else []


def d1_watermarks(tables):
    exists = d1_results(
        "select name from sqlite_master where type='table' and name=%s" % quote_lit(WATERMARK_TABLE),
        'watermark-table check')
    if not exists:
        return {}
    names = ','.join(quote_lit(t) for t in tables)
    rows = d1_results(
        'select table_name,as_of,sync_mode from %s where table_name in (%s)' % (
            quote_ident(WATERMARK_TABLE), names), 'watermark read')
    result = {}
    for row in rows:
        result[row['table_name']] = {
            'as_of': iso_utc(row['as_of']),
            'sync_mode': row.get('sync_mode') or 'unknown',
        }
    return result


def ensure_watermark_table():
    sql = ('CREATE TABLE IF NOT EXISTS %s ('
           'table_name TEXT PRIMARY KEY, as_of TEXT NOT NULL, sync_mode TEXT NOT NULL)') % quote_ident(WATERMARK_TABLE)
    result = d1(sql)
    if not result.get('success'):
        raise SystemExit('D1 watermark table creation failed: %s' % json.dumps(result.get('errors'))[:600])


def write_watermarks(updates):
    if not updates:
        return
    ensure_watermark_table()
    values = ','.join('(%s,%s,%s)' % (
        quote_lit(table), quote_lit(iso_utc(as_of)), quote_lit(mode))
        for table, as_of, mode in updates)
    sql = ('INSERT INTO %s (table_name,as_of,sync_mode) VALUES %s '
           'ON CONFLICT(table_name) DO UPDATE SET as_of=excluded.as_of,sync_mode=excluded.sync_mode') % (
               quote_ident(WATERMARK_TABLE), values)
    result = d1(sql)
    if not result.get('success'):
        raise SystemExit('D1 watermark update failed: %s' % json.dumps(result.get('errors'))[:600])


def d1_rows_full(table, pg_types):
    have = d1_columns(table)
    cols = [c[0] for c in pg_types if c[0] in have]
    pk = 'id' if 'id' in have else cols[0]
    out = []
    for offset in range(0, 20000, PAGE):
        sql = 'select %s from %s order by %s limit %d offset %d' % (
            ','.join(quote_ident(c) for c in cols), quote_ident(table), quote_ident(pk), PAGE, offset)
        rows = d1_results(sql, 'full row read for %s' % table)
        if not rows:
            break
        out.extend(rows)
        if len(rows) < PAGE:
            break
    return cols, pk, out


def d1_rows_for_ids(table, pg_types, ids):
    have = d1_columns(table)
    cols = [c[0] for c in pg_types if c[0] in have]
    pk = 'id' if 'id' in have else cols[0]
    out = []
    for start in range(0, len(ids), 100):
        chunk = ids[start:start + 100]
        inlist = ','.join(quote_lit(k) for k in chunk)
        sql = 'select %s from %s where %s in (%s)' % (
            ','.join(quote_ident(c) for c in cols), quote_ident(table), quote_ident(pk), inlist)
        out.extend(d1_results(sql, 'delta row read for %s' % table))
    return cols, pk, out


def build_diff(table, types, pk, pg_rows, d1_cols, d1_pk, d1_rows, mode, as_of):
    cmp_cols = [c[0] for c in types if c[0] in d1_cols]
    pmap = {str(r.get(pk)): r for r in pg_rows}
    dmap = {str(r.get(d1_pk)): r for r in d1_rows}
    missing = [k for k in pmap if k not in dmap]
    extra = [k for k in dmap if k not in pmap] if mode.startswith('full') else []
    changed = []
    safe_changed = []
    conflicts = []
    for key in pmap:
        if key not in dmap:
            continue
        p, d = pmap[key], dmap[key]
        fields = [c for c in cmp_cols if canon(p.get(c)) != canon(d.get(c))]
        if not fields:
            continue
        changed.append((key, fields, p, d))
        if table in DELTA_TABLES:
            try:
                pg_ts = utc_millis(p.get('updated_at'))
                d1_ts = utc_millis(d.get('updated_at'))
            except Exception:
                conflicts.append({'id':key,'reason':'no comparable updated_at','fields':fields})
                continue
            if pg_ts <= d1_ts:
                reason = 'D1 newer than Postgres' if d1_ts > pg_ts else 'equal updated_at with different content'
                conflicts.append({'id':key,'reason':reason,'fields':fields})
                continue
            safe_changed.append(key)
        else:
            # The weekly bookkeeping tables have no updated_at. Existing-row edits cannot be
            # safely directed, so the full scan reports them without overwriting them.
            conflicts.append({'id':key,'reason':'full-read-only table has no comparable updated_at','fields':fields})
    return {
        'table':table,'mode':mode,'as_of':as_of,'pg_rows':len(pg_rows),'d1_rows':len(d1_rows),
        'missing':missing,'extra':extra,'changed':changed,'safe_changed':safe_changed,
        'conflicts':conflicts,'pcols':[c[0] for c in types],'dcols':d1_cols,'cmp_cols':cmp_cols,
        'pk':pk,'dpk':d1_pk,'pmap':pmap,'dmap':dmap,'types':types,
    }


def diff_full(table, as_of, mode='full-reconcile'):
    types, pk, prows = pg_rows_full(table)
    dcols, dpk, drows = d1_rows_full(table, types)
    return build_diff(table, types, pk, prows, dcols, dpk, drows, mode, as_of)


def diff_delta(table, watermark, cutoff):
    types, pk, prows = pg_rows_delta(table, watermark, cutoff)
    dcols, dpk, drows = d1_rows_for_ids(table, types, [str(r.get(pk)) for r in prows])
    return build_diff(table, types, pk, prows, dcols, dpk, drows, 'updated_at-delta', cutoff)


def enc(v, data_type, udt):
    if v is None:
        return 'NULL'
    if udt in ('jsonb', 'json'):
        return "'" + json.dumps(v, ensure_ascii=False, separators=(',', ':')).replace("'", "''") + "'"
    if udt == '_text' or data_type == 'ARRAY':
        arr = v if isinstance(v, list) else []
        return "'" + json.dumps(arr, ensure_ascii=False).replace("'", "''") + "'"
    if udt == 'bool':
        return '1' if v else '0'
    if isinstance(v, bool):
        return '1' if v else '0'
    if isinstance(v, (int, float)):
        return str(v)
    s = iso_utc(str(v)) if udt in ('timestamptz', 'timestamp') else str(v)
    return "'" + s.replace('\x00', '').replace("'", "''") + "'"


def build_statements(table, ids, pmap, types, d1_cols, pk, max_bytes=MAX_SQL_BYTES):
    if not ids:
        return []
    type_map = {c[0]: (c[1], c[2]) for c in types}
    names = [c[0] for c in types if c[0] in d1_cols]
    head = 'INSERT INTO %s (%s) VALUES ' % (
        quote_ident(table), ','.join(quote_ident(n) for n in names))
    if table in DELTA_TABLES:
        tail = ' ON CONFLICT(%s) DO UPDATE SET %s WHERE excluded.%s > %s.%s' % (
            quote_ident(pk), ','.join('%s=excluded.%s' % (quote_ident(n), quote_ident(n)) for n in names if n != pk),
            quote_ident('updated_at'), quote_ident(table), quote_ident('updated_at'))
    else:
        # For weekly tables without updated_at, insert missing rows only. Never overwrite an
        # existing row whose last-change time cannot be compared safely.
        tail = ' ON CONFLICT(%s) DO NOTHING' % quote_ident(pk)
    statements, values, size = [], [], len(head.encode('utf-8')) + len(tail.encode('utf-8'))
    for key in ids:
        row = pmap.get(str(key))
        if row is None:
            continue
        value = '(' + ','.join(enc(row.get(n), *type_map[n]) for n in names) + ')'
        size_bytes = len(value.encode('utf-8')) + 1
        if values and size + size_bytes > max_bytes:
            statements.append(head + ','.join(values) + tail)
            values, size = [], len(head.encode('utf-8')) + len(tail.encode('utf-8'))
        values.append(value)
        size += size_bytes
    if values:
        statements.append(head + ','.join(values) + tail)
    return statements


def has_blockers(diff):
    return bool(diff['extra'] or diff['conflicts'])


def public_diff(diff):
    status_fields = [x for x in diff['changed'] if set(x[1]) - {'updated_at', 'has_script'}]
    version_fields = [x for x in diff['changed'] if not (set(x[1]) - {'updated_at', 'has_script'})]
    return {
        'table':diff['table'],'mode':diff['mode'],'as_of':diff['as_of'],
        'source_rows_scanned':diff['pg_rows'],'mirror_rows_compared':diff['d1_rows'],
        'missing':len(diff['missing']),'extra':len(diff['extra']),'changed':len(diff['changed']),
        'status_or_field_changes':len(status_fields),'version_only':len(version_fields),
        'safe_upserts':len(diff['missing'])+len(diff['safe_changed']),
        'unresolved':len(diff['conflicts']),
    }


def exact_rows_match(diff, ids):
    if not ids:
        return True
    dcols, dpk, current_rows = d1_rows_for_ids(diff['table'], diff['types'], [str(x) for x in ids])
    current = {str(r.get(dpk)):r for r in current_rows}
    cols = [c for c in diff['pcols'] if c in dcols]
    for key in ids:
        source = diff['pmap'].get(str(key))
        target = current.get(str(key))
        if source is None or target is None:
            return False
        if any(canon(source.get(c)) != canon(target.get(c)) for c in cols):
            return False
    return True


def apply_diff(diff):
    ids = list(diff['missing']) + list(diff['safe_changed'])
    statements = build_statements(diff['table'], ids, diff['pmap'], diff['types'], diff['dcols'], diff['pk'])
    for statement in statements:
        result = d1(statement)
        if not result.get('success'):
            raise SystemExit('D1 write failed on %s: %s' % (
                diff['table'], json.dumps(result.get('errors'))[:600]))
    if not exact_rows_match(diff, ids):
        raise SystemExit('D1 row verification failed on %s; watermark not advanced' % diff['table'])
    return len(ids)


def validate_tables(tables):
    unknown = [t for t in tables if t not in TABLES]
    if unknown:
        raise SystemExit('Unknown mirror table(s): ' + ', '.join(unknown))


def main(argv=None):
    parser = argparse.ArgumentParser(description='Incremental Postgres-to-D1 mirror; full reads are explicit.')
    parser.add_argument('--apply', action='store_true', help='Apply only safe Postgres-newer/missing rows and advance successful watermarks')
    parser.add_argument('--full-reconcile', action='store_true', help='Full-read selected tables; default selection is all six')
    parser.add_argument('tables', nargs='*', help='Optional table subset')
    args = parser.parse_args(argv)
    PG_METRICS['query_count'] = 0
    PG_METRICS['response_body_bytes'] = 0

    if args.full_reconcile:
        selected = args.tables or TABLES
        validate_tables(selected)
        watermarks = {}
        cutoff = pg_cutoff() if any(t in DELTA_TABLES for t in selected) else local_utc_now()
    else:
        selected = args.tables or DELTA_TABLES
        validate_tables(selected)
        forbidden = [t for t in selected if t in WEEKLY_FULL_ONLY]
        if forbidden:
            raise SystemExit('Full-read-only table(s) require --full-reconcile: ' + ', '.join(forbidden))
        watermarks = d1_watermarks(selected)
        cutoff = pg_cutoff()

    run_started = local_utc_now()
    diffs = []
    for table in selected:
        watermark = watermarks.get(table, {}).get('as_of')
        if args.full_reconcile:
            full_mode = 'full-weekly-reconcile' if table in WEEKLY_FULL_ONLY else 'full-reconcile'
            diff = diff_full(table, cutoff, full_mode)
        elif watermark is None:
            diff = diff_full(table, cutoff)
            diff['mode'] = 'full-no-watermark'
        else:
            diff = diff_delta(table, watermark, cutoff)
        diffs.append(diff)
        print(json.dumps(public_diff(diff), ensure_ascii=False), flush=True)
        for key in diff['missing'][:400]:
            print('  MISSING %s' % key, flush=True)
        for key, fields, p, drow in diff['changed'][:400]:
            print('  CHANGED %s %s' % (key, ','.join(fields)), flush=True)
        for key in diff['extra'][:400]:
            print('  EXTRA-IN-D1 %s' % key, flush=True)
        for conflict in diff['conflicts'][:400]:
            print('  CONFLICT %s %s %s' % (
                conflict['id'], conflict['reason'], ','.join(conflict['fields'])), flush=True)

    skipped_weekly = []
    if not args.full_reconcile and not args.tables:
        for table in WEEKLY_FULL_ONLY:
            skipped_weekly.append({'table':table,'mode':'weekly-full-reconcile-only','status':'skipped',
                                   'instruction':'run repair.py --full-reconcile --apply ' + table})
            print(json.dumps(skipped_weekly[-1], ensure_ascii=False), flush=True)

    blockers = [diff['table'] for diff in diffs if has_blockers(diff)]
    if args.apply and blockers:
        summary = {
            'mode':'blocked-before-write','blocked_tables':blockers,
            'upserts':{},'supabase_query_count':PG_METRICS['query_count'],
            'supabase_response_body_bytes':PG_METRICS['response_body_bytes'],
            'billing_note':'Management API egress treatment is undocumented; this run is bounded and response bytes are measured.',
        }
        print(json.dumps(summary, ensure_ascii=False), flush=True)
        return 2

    upserts = {}
    if args.apply:
        updates = []
        for diff in diffs:
            written = apply_diff(diff)
            upserts[diff['table']] = written
            # A changed row on a full-only table is unresolved and blocks that table above.
            updates.append((diff['table'], diff['as_of'], diff['mode']))
        write_watermarks(updates)

    if args.full_reconcile:
        summary_mode = 'weekly-full-reconcile' if selected and all(t in WEEKLY_FULL_ONLY for t in selected) else 'full-reconcile'
    elif any(d['mode'] == 'full-no-watermark' for d in diffs):
        summary_mode = 'full-bootstrap-apply' if args.apply else 'full-bootstrap-dry-run'
    else:
        summary_mode = 'updated_at-delta-apply' if args.apply else 'updated_at-delta-dry-run'
    summary = {
        'mode':summary_mode,
        'action':'apply' if args.apply else 'dry-run',
        'as_of':cutoff,'tables':{d['table']:public_diff(d) for d in diffs},
        'weekly_full_only_tables':WEEKLY_FULL_ONLY,'weekly_tables_skipped':skipped_weekly,
        'upserts':upserts,'watermarks_advanced':([d['table'] for d in diffs] if args.apply else []),
        'supabase_query_count':PG_METRICS['query_count'],
        'supabase_response_body_bytes':PG_METRICS['response_body_bytes'],
        'billing_note':'Management API egress treatment is undocumented; design bounds routine refresh volume to four deltas and two weekly full reconciles.',
        'run_started_at':run_started,
    }
    print(json.dumps(summary, ensure_ascii=False), flush=True)
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
