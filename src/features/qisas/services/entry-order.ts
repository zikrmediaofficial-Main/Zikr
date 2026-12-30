/**
 * The order the القصص index is read in.
 *
 * The corpus lane is adding a top-level `order` to the entries, because alphabetical by slug is
 * arbitrary to a reader. The reader cannot wait for all twelve to carry it, so the field is
 * optional: an entry with an order sorts on it, an entry without one sorts by slug after the
 * ordered ones. That keeps the index stable today and lets the corpus set the order later
 * without another change here.
 *
 * Kept out of the server-only reader so the rule can be tested directly rather than through a
 * bundle read.
 */
export type OrderableEntry = { slug: string; order?: number | null };

const NO_ORDER = Number.MAX_SAFE_INTEGER;

function orderOf(entry: OrderableEntry): number {
  return typeof entry.order === "number" && Number.isFinite(entry.order) ? entry.order : NO_ORDER;
}

export function compareEntries(a: OrderableEntry, b: OrderableEntry): number {
  const byOrder = orderOf(a) - orderOf(b);
  if (byOrder !== 0) return byOrder;
  return String(a.slug).localeCompare(String(b.slug));
}

/** The index order, as a copy: the caller's array is never reordered in place. */
export function orderEntries<T extends OrderableEntry>(rows: T[]): T[] {
  return [...rows].sort(compareEntries);
}
