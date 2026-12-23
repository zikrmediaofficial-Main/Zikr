import { AsyncLocalStorage } from "node:async_hooks";

/**
 * What answered this request, recorded where the decision was made and read on the way out.
 *
 * A page that fell back to a snapshot or a build-time index looks exactly like a page served from
 * the database: same status, same size, same markup. On the first day of the Supabase restriction
 * that ambiguity was the whole question - the site was up, and nothing said what was carrying it.
 * A byte count cannot answer it and a health counter cannot answer it for one reader's page, so the
 * answer travels with the response: x-zikr-source.
 *
 * The value is set by the code that chooses, not inferred afterwards, and the worst source any read
 * needed wins. Nothing writes when nothing fell back, and then the header is left off entirely: an
 * absent header is an honest "no fallback and no record", where a default would be a label that
 * guesses.
 */
export type ResponseSource = "database" | "snapshot" | "local-index" | "asset" | "cache";

/**
 * Ranked from best to worst. The label is the worst source any part of the page needed, not the one
 * most of it used: a page whose first read answered from the database and whose later read fell back
 * to the local index did need a fallback, and calling it "database" would be true of one read and
 * false of the page. The header's job is to answer "did this page need a fallback", and only the
 * worst source answers that.
 */
const RANK: Record<ResponseSource, number> = {
  database: 0,
  snapshot: 1,
  "local-index": 2,
  asset: 3,
  cache: 4,
};

const store = new AsyncLocalStorage<{ source?: ResponseSource }>();

export function withResponseSource<T>(run: () => Promise<T>): Promise<T> {
  return store.run({}, run);
}

export function setResponseSource(source: ResponseSource): void {
  const slot = store.getStore();
  if (!slot) return;
  if (slot.source === undefined || RANK[source] > RANK[slot.source]) slot.source = source;
}

export function getResponseSource(): ResponseSource | undefined {
  return store.getStore()?.source;
}

export const RESPONSE_SOURCE_HEADER = "x-zikr-source";
