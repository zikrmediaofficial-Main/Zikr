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
 * The value is set by the code that chooses, not inferred afterwards. First writer wins: the first
 * read that had to fall back is the honest label for the page, because everything after it is
 * downstream of that fallback.
 */
export type ResponseSource = "database" | "snapshot" | "local-index" | "asset" | "cache";

const store = new AsyncLocalStorage<{ source?: ResponseSource }>();

export function withResponseSource<T>(run: () => Promise<T>): Promise<T> {
  return store.run({}, run);
}

export function setResponseSource(source: ResponseSource): void {
  const slot = store.getStore();
  if (slot && slot.source === undefined) slot.source = source;
}

export function getResponseSource(): ResponseSource | undefined {
  return store.getStore()?.source;
}

export const RESPONSE_SOURCE_HEADER = "x-zikr-source";
