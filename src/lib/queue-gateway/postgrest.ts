/**
 * The PostgREST subset the factory actually uses, translated to SQLite.
 *
 * Why a translator instead of rewriting call sites: the generation worker alone has 34 REST call
 * sites against the queue and the publisher 18 against the ledger. Editing them all by hand in one
 * night is how a writer gets missed, and a missed writer is a silent failure at 20:00 Cairo. So the
 * calls keep their shape and the gateway translates them. The supported subset is not a guess - it
 * was enumerated from every query string in src/ and scripts/ against the boundary tables:
 *
 *   filters   col=eq.X  col=neq.X  col=in.(a,b,c)  col=gt/gte/lt/lte.X  col=is.null  col=is.true
 *             col=is.false  col=not.is.null  col=cs.{x}  col->>key=eq.X  or=(...)  and=(...)
 *   select    col,col->>key,*  (aliases via "as")
 *   order     col.asc,col2.desc
 *   paging    limit, offset
 *   writes    on_conflict=col + Prefer resolution=merge-duplicates, return=representation,
 *             count=exact
 *
 * Anything outside that subset throws rather than being silently ignored: a filter that is dropped
 * is a claim that touches the wrong row, and a wrong row here is a film published twice.
 */

export type Filter = { sql: string; params: unknown[] };

/**
 * Which database the SQL is for.
 *
 * The translator emits one shape of SQL and the dialect decides the four places where SQLite and
 * Postgres differ: how a json path is read, how array containment is tested, how "not equal" treats
 * NULL, and how a parameter is written. Keeping it a parameter rather than a second translator is
 * what makes the gateway backend-agnostic: if the direct Postgres connection survives, the same
 * code, the same boundary and the same tests serve the real tables instead of a copy.
 */
export type Dialect = 'sqlite' | 'postgres';

const RESERVED = new Set(['select', 'order', 'limit', 'offset', 'on_conflict']);

export function columnExpr(raw: string, dialect: Dialect = 'sqlite'): string {
  // col->>key is a JSON text extraction; col is a column. SQLite has one function for both,
  // Postgres has two operators and they are not interchangeable.
  const arrow = raw.split('->>');
  if (arrow.length === 2) {
    return dialect === 'postgres' ? `("${arrow[0]}"->>'${arrow[1]}')` : `json_extract("${arrow[0]}", '$.${arrow[1]}')`;
  }
  const arrowJson = raw.split('->');
  if (arrowJson.length === 2) {
    return dialect === 'postgres' ? `("${arrowJson[0]}"->'${arrowJson[1]}')` : `json_extract("${arrowJson[0]}", '$.${arrowJson[1]}')`;
  }
  return `"${raw}"`;
}

function literal(value: string): unknown {
  if (value === 'null') return null;
  if (value === 'true') return 1;
  if (value === 'false') return 0;
  return value;
}

/** One `col=op.value` term. */
export function term(rawKey: string, rawValue: string, dialect: Dialect = 'sqlite'): Filter {
  const col = columnExpr(rawKey, dialect);
  const dot = rawValue.indexOf('.');
  if (dot < 0) throw new Error(`Unsupported filter ${rawKey}=${rawValue}`);
  const op = rawValue.slice(0, dot);
  const value = rawValue.slice(dot + 1);

  switch (op) {
    case 'eq':
      return { sql: `${col} = ?`, params: [literal(value)] };
    case 'neq':
      // SQLite's IS NOT is Postgres's IS DISTINCT FROM: both are null-safe, and = would not be.
      return dialect === 'postgres'
        ? { sql: `${col} IS DISTINCT FROM ?`, params: [literal(value)] }
        : { sql: `${col} IS NOT ?`, params: [literal(value)] };
    case 'gt':
      return { sql: `${col} > ?`, params: [value] };
    case 'gte':
      return { sql: `${col} >= ?`, params: [value] };
    case 'lt':
      return { sql: `${col} < ?`, params: [value] };
    case 'lte':
      return { sql: `${col} <= ?`, params: [value] };
    case 'is': {
      if (value === 'null') return { sql: `${col} IS NULL`, params: [] };
      if (value === 'true') return { sql: `${col} = 1`, params: [] };
      if (value === 'false') return { sql: `${col} = 0`, params: [] };
      throw new Error(`Unsupported is filter ${value}`);
    }
    case 'not': {
      if (value === 'is.null') return { sql: `${col} IS NOT NULL`, params: [] };
      if (value.startsWith('like.') || value.startsWith('ilike.')) {
        const negated = value.slice(value.indexOf('.') + 1).replace(/\*/g, '%');
        const operator = value.startsWith('ilike.') && dialect === 'postgres' ? 'NOT ILIKE' : 'NOT LIKE';
        return { sql: `${col} ${operator} ?`, params: [negated] };
      }
      throw new Error(`Unsupported not filter ${value}`);
    }
    case 'like':
    case 'ilike': {
      // PostgREST spells a LIKE wildcard as '*'. The factory uses this for "every row whose
      // automation_key starts with this film's prefix", which is a duplicate check - a dropped
      // filter here would let a second row for the same film through.
      const pattern = value.replace(/\*/g, '%');
      return dialect === 'postgres'
        ? { sql: `${col} ${op === 'ilike' ? 'ILIKE' : 'LIKE'} ?`, params: [pattern] }
        : { sql: `${col} LIKE ?`, params: [pattern] };
    }
    case 'in': {
      const inner = value.replace(/^\(/, '').replace(/\)$/, '');
      const parts = splitTop(inner);
      if (parts.length === 0) return { sql: '0 = 1', params: [] };
      return { sql: `${col} IN (${parts.map(() => '?').join(',')})`, params: parts.map(literal) };
    }
    case 'cs': {
      // "contains" on a JSON array column: target_platforms=cs.{youtube}
      const inner = value.replace(/^\{/, '').replace(/\}$/, '');
      const parts = inner ? inner.split(',').filter(Boolean) : [];
      if (parts.length === 0) return { sql: '1 = 1', params: [] };
      const clauses = parts.map(() => dialect === 'postgres'
        ? `EXISTS (SELECT 1 FROM unnest(${col}) AS element WHERE element = ?)`
        : `EXISTS (SELECT 1 FROM json_each(${col}) WHERE json_each.value = ?)`);
      return { sql: clauses.join(' AND '), params: parts };
    }
    default:
      throw new Error(`Unsupported operator ${op} in ${rawKey}=${rawValue}`);
  }
}

/** Split on commas that are not inside parentheses or braces. */
export function splitTop(input: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let current = '';
  for (const char of input) {
    if (char === '(' || char === '{') depth += 1;
    if (char === ')' || char === '}') depth -= 1;
    if (char === ',' && depth === 0) {
      out.push(current);
      current = '';
      continue;
    }
    current += char;
  }
  if (current) out.push(current);
  return out.map((part) => part.trim()).filter(Boolean);
}

/** `or=(a.eq.1,b.is.null)` and `and=(...)`, recursively. */
function group(raw: string, joiner: 'OR' | 'AND', dialect: Dialect = 'sqlite'): Filter {
  const inner = raw.replace(/^\(/, '').replace(/\)$/, '');
  const parts = splitTop(inner);
  const clauses: string[] = [];
  const params: unknown[] = [];
  for (const part of parts) {
    const nestedOr = /^or\((.*)\)$/.exec(part);
    const nestedAnd = /^and\((.*)\)$/.exec(part);
    const eq = part.indexOf('=');
    let piece: Filter;
    if (nestedOr) piece = group(nestedOr[1], 'OR', dialect);
    else if (nestedAnd) piece = group(nestedAnd[1], 'AND', dialect);
    else if (eq > 0) piece = term(part.slice(0, eq), part.slice(eq + 1), dialect);
    else {
      // Inside or=(...)/and=(...), PostgREST writes `col.op.value` with no '='. Split at the first
      // dot that follows the column: `scheduled_at.is.null`, `metadata->>key.eq.x`.
      const dot = part.indexOf('.');
      if (dot < 0) throw new Error(`Unsupported group term ${part}`);
      piece = term(part.slice(0, dot), part.slice(dot + 1), dialect);
    }
    clauses.push(piece.sql);
    params.push(...piece.params);
  }
  if (clauses.length === 0) return { sql: '1 = 1', params: [] };
  return { sql: `(${clauses.join(` ${joiner} `)})`, params };
}

export type ParsedQuery = {
  dialect: Dialect;
  table: string;
  select: string[];
  where: Filter;
  order: string[];
  limit: number | null;
  offset: number | null;
  onConflict: string[];
};

export function parsePath(path: string, dialect: Dialect = 'sqlite'): ParsedQuery {
  const clean = path.replace(/^\/?rest\/v1\//, '').replace(/^\//, '');
  const [table, search = ''] = clean.split('?');
  if (!/^[a-z_][a-z0-9_]*$/i.test(table)) throw new Error(`Invalid table ${table}`);
  const params = new URLSearchParams(search);

  const clauses: Filter[] = [];
  let select: string[] = ['*'];
  let order: string[] = [];
  let limit: number | null = null;
  let offset: number | null = null;
  let onConflict: string[] = [];

  for (const [key, value] of params.entries()) {
    if (key === 'select') {
      select = splitTop(value).map((entry) => {
        // "col->>key as alias" is not used today; if it appears, keep the alias and refuse the rest.
        const as = /^(.+?)\s+as\s+([a-z_][a-z0-9_]*)$/i.exec(entry);
        if (as) return `${columnExpr(as[1], dialect)} AS "${as[2]}"`;
        if (entry === '*') return '*';
        return columnExpr(entry, dialect);
      });
      continue;
    }
    if (key === 'order') {
      order = splitTop(value).map((entry) => {
        const [col, dir] = entry.split('.');
        return `${columnExpr(col, dialect)} ${dir === 'desc' ? 'DESC' : 'ASC'}`;
      });
      continue;
    }
    if (key === 'limit') { limit = Number(value); continue; }
    if (key === 'offset') { offset = Number(value); continue; }
    if (key === 'on_conflict') { onConflict = value.split(','); continue; }
    if (key === 'or') { clauses.push(group(value, 'OR', dialect)); continue; }
    if (key === 'and') { clauses.push(group(value, 'AND', dialect)); continue; }
    if (RESERVED.has(key)) continue;
    clauses.push(term(key, value, dialect));
  }

  const where: Filter = clauses.length
    ? {
        sql: clauses.map((clause) => clause.sql).join(' AND '),
        params: clauses.flatMap((clause) => clause.params),
      }
    : { sql: '1 = 1', params: [] };

  return { dialect, table, select, where, order, limit, offset, onConflict };
}

export function buildSelect(query: ParsedQuery, countOnly = false): { sql: string; params: unknown[] } {
  const cols = countOnly ? 'count(*) AS n' : query.select.join(', ');
  let sql = `SELECT ${cols} FROM "${query.table}" WHERE ${query.where.sql}`;
  const params = [...query.where.params];
  if (!countOnly) {
    if (query.order.length) sql += ` ORDER BY ${query.order.join(', ')}`;
    if (query.limit !== null) sql += ` LIMIT ${Math.max(0, Math.floor(query.limit))}`;
    if (query.offset !== null) sql += ` OFFSET ${Math.max(0, Math.floor(query.offset))}`;
  }
  return { sql, params };
}

export function buildInsert(
  query: ParsedQuery,
  rows: Record<string, unknown>[],
  primaryKey: string,
  upsert: boolean,
  /**
   * PostgREST's `Prefer: resolution=ignore-duplicates`: insert the row, or leave the one that is
   * already there alone, without failing. It is not upsert - nothing is overwritten - and it is not
   * a plain insert either, because a second writer inside the same window is the normal case this
   * header exists for (the slot scheduler writes one dispatch row per slot per date).
   */
  ignoreDuplicates = false,
): { sql: string; params: unknown[] } {
  if (rows.length === 0) throw new Error('Empty insert');
  const columns = Object.keys(rows[0]);
  for (const row of rows) {
    if (Object.keys(row).length !== columns.length) throw new Error('Rows in one insert must share columns');
  }
  const tuple = `(${columns.map(() => '?').join(',')})`;
  const params = rows.flatMap((row) => columns.map((col) => row[col] ?? null));
  let sql = `INSERT INTO "${query.table}" (${columns.map((c) => `"${c}"`).join(',')}) VALUES ${rows.map(() => tuple).join(',')}`;
  if (upsert) {
    const target = query.onConflict.length ? query.onConflict : [primaryKey];
    const updates = columns.filter((col) => !target.includes(col)).map((col) => `"${col}" = excluded."${col}"`);
    sql += ` ON CONFLICT (${target.map((c) => `"${c}"`).join(',')}) ${updates.length ? `DO UPDATE SET ${updates.join(', ')}` : 'DO NOTHING'}`;
  } else if (ignoreDuplicates) {
    // No conflict target on purpose: the caller said "this row, or the one already holding the key",
    // and naming one key would only cover that key. Postgres and SQLite both accept the bare form.
    sql += ' ON CONFLICT DO NOTHING';
  }
  sql += ' RETURNING *';
  return { sql, params };
}

export function buildUpdate(query: ParsedQuery, patch: Record<string, unknown>): { sql: string; params: unknown[] } {
  const columns = Object.keys(patch);
  if (columns.length === 0) throw new Error('Empty update');
  const sql = `UPDATE "${query.table}" SET ${columns.map((c) => `"${c}" = ?`).join(', ')} WHERE ${query.where.sql} RETURNING *`;
  return { sql, params: [...columns.map((c) => patch[c] ?? null), ...query.where.params] };
}

export function buildDelete(query: ParsedQuery): { sql: string; params: unknown[] } {
  return { sql: `DELETE FROM "${query.table}" WHERE ${query.where.sql} RETURNING *`, params: [...query.where.params] };
}


/**
 * Postgres numbers its parameters; SQLite does not. The translator builds with '?' throughout and
 * this rewrites them in order at the last moment, so there is exactly one place that knows the
 * difference and no builder has to carry an index.
 */
export function toPostgresParams(sql: string): string {
  let index = 0;
  return sql.replace(/\?/g, () => `$${(index += 1)}`);
}
