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
 * The filters a dataset declares, as the three things the page function understands.
 *
 * A dataset declares PostgREST filter strings (`published=eq.true`, `user_id=is.null`,
 * `prophet_id=in.(a,b)`), and the walk needs them as structure now that the page is asked for by an
 * RPC rather than by a URL. Anything else is refused here rather than sent to the database to fail
 * there.
 */
export function parseFilters(filters) {
  const predicates = [];
  for (const filter of filters) {
    const index = filter.indexOf('=');
    const column = filter.slice(0, index);
    const expression = filter.slice(index + 1);
    if (column === 'select' || column === 'order') continue;
    const [op, ...rest] = expression.split('.');
    const value = rest.join('.');
    if (op === 'eq') {
      predicates.push({ column, op: 'eq', value });
    } else if (op === 'is' && value === 'null') {
      predicates.push({ column, op: 'is_null' });
    } else if (op === 'in') {
      const inner = value.replace(/^\(/, '').replace(/\)$/, '');
      const values = inner.split(',').map((entry) => entry.trim()).filter(Boolean);
      if (!values.length) throw new Error(`Offline export filter ${filter} lists no values.`);
      predicates.push({ column, op: 'in', value: values });
    } else {
      throw new Error(`Offline export cannot translate the filter ${filter}.`);
    }
  }
  return predicates;
}

/**
 * The body of one page request.
 *
 * The row comparison lives in the database function, because PostgREST's filter grammar has no
 * row-value form: the OR chain it can express is a filter scan that walks every row before the
 * page. See supabase/migrations/20261218180000_offline_export_page.sql.
 */
export function pageRequest({ table, order, predicates, after, limit }) {
  return {
    p_table: table,
    p_order: order.map(({ column }) => column),
    p_descending: order.map(({ ascending }) => !ascending),
    p_filters: predicates,
    p_after: after ? Object.fromEntries(order.map(({ column }) => [column, after[column]])) : null,
    p_limit: limit,
  };
}

/**
 * How many rows a page asks for, by how wide a row is.
 *
 * The statement timeout the export runs under is 8 s: PostgREST connects as `authenticator`
 * (statement_timeout=8s) and does `SET ROLE service_role` for the request, so the export inherits
 * the API's ceiling. Measured on 2026-12-18, a 1,000-row page of hadiths costs 1.5 s inside the
 * database and the rest of the budget goes on serialising a thousand wide rows, so a page that
 * carries thousand-character bodies sits just under the ceiling and crosses it on a cold read.
 * The walk then dies at a different table on every run - quran_ayahs on one attempt, hadiths on
 * the next - which is what a cost tuned to the limit looks like.
 *
 * So the wide datasets page at 250 and the narrow ones keep 1,000. The timeout stays where it is,
 * as a backstop that means something went wrong rather than as the normal case.
 *
 * Widths measured in production on 2026-12-18 (average row bytes, rows): hadiths 2,031 B over
 * 36,370; quran_ayahs 2,114 B over 6,236; quran_tafsir 2,577 B over 6,236. Everything else that
 * pages at all is either narrow (quran_audio, 280 B over 19,608) or small enough that one page is
 * the whole table (articles, 175 rows).
 */
export const DEFAULT_PAGE_SIZE = 1000;
export const WIDE_PAGE_SIZE = 250;
export const WIDE_TABLES = Object.freeze(['hadiths', 'quran_ayahs', 'quran_tafsir']);

export function pageSizeFor(table) {
  return WIDE_TABLES.includes(table) ? WIDE_PAGE_SIZE : DEFAULT_PAGE_SIZE;
}

/**
 * The smallest page the walk will ask for. Below this, a page that still fails is not saying the page
 * was too big: it is saying something else is wrong, and the run should fail loudly rather than keep
 * shrinking until it reads a row at a time.
 */
export const MIN_OFFLINE_PAGE_SIZE = 25;

/**
 * The page size to retry at, or null when there is no smaller size left to try.
 *
 * Two different failures reach this: the database refusing a page that crossed its statement ceiling
 * (57014), and the client giving up on a page that did not answer within the request timeout. Both
 * cost the whole run - the pack is written at the end, so one page takes the refresh down - and both
 * are answered the same way, by asking a smaller question at the same keyset position. The size is
 * not grown back afterwards: a table that needed a smaller page once will need it again a few pages
 * later, and growing back spends another timeout to learn that.
 */
export function retryPageSize(pageSize, minPageSize = MIN_OFFLINE_PAGE_SIZE) {
  if (!Number.isFinite(pageSize) || pageSize <= minPageSize) return null;
  return Math.max(minPageSize, Math.floor(pageSize / 2));
}
