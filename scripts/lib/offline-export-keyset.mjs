/**
 * The order a dataset is paged by, as [{ column, ascending }].
 *
 * Every dataset declares its own `order=`, and the walk has to continue exactly where the last
 * page ended, so the two are read from the same declaration rather than kept in step by hand.
 */
export function parseOrder(orderFilter) {
  const value = String(orderFilter ?? '').replace(/^order=/, '');
  return value
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const [column, direction] = part.split('.');
      return { column, ascending: (direction ?? 'asc').toLowerCase() !== 'desc' };
    });
}

/**
 * PostgREST value syntax: numbers and booleans bare, everything else quoted.
 *
 * A timestamp or a slug in an unquoted filter is a syntax error the server answers with a 400,
 * and the export would report it as a failed table rather than as a quoting bug.
 */
export function filterValue(value) {
  if (value === null || value === undefined) return 'null';
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (/^-?\d+(\.\d+)?$/.test(String(value))) return String(value);
  return `"${String(value).replace(/"/g, '\\"')}"`;
}

/**
 * The predicate that continues an ordered walk after `lastRow`.
 *
 * `(a, b, c) > (1, 2, 3)` written out in the only form PostgREST accepts:
 * a > 1 OR (a = 1 AND b > 2) OR (a = 1 AND b = 2 AND c > 3), with the comparison flipped per
 * column for a descending order.
 */
export function keysetPredicate(order, lastRow) {
  const clauses = [];
  for (let depth = 0; depth < order.length; depth += 1) {
    const equalities = order.slice(0, depth).map(({ column }) => `${column}.eq.${filterValue(lastRow[column])}`);
    const { column, ascending } = order[depth];
    const comparison = `${column}.${ascending ? 'gt' : 'lt'}.${filterValue(lastRow[column])}`;
    clauses.push([...equalities, comparison].join(','));
  }
  return `or=(${clauses.map((clause, index) => (index === 0 && !clause.includes(',') ? clause : `and(${clause})`)).join(',')})`;
}

/**
 * Every row of a table, walked by keyset rather than by OFFSET.
 *
 * It used to ask for `limit=1000&offset=N`. That is O(offset) work per page - the database has to
 * walk and discard everything before the page - so the export got slower the deeper it went and
 * died at offset 20000 on hadiths (36,370 published rows) with a statement timeout. An index made
 * that fast for one dataset today; it does not make it fast for a bigger one tomorrow, because
 * skipping rows still costs what it costs. This asks for the rows after the last one instead, so
 * every page costs the same at any depth.
 */
