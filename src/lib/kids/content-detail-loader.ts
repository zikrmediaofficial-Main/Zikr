/**
 * The kids content detail request, as a decision rather than a useEffect.
 *
 * The page used to make this decision inline, which is why its guard could only
 * read the source: there was nothing to call with a fetch that never settles.
 * This module returns an outcome for every way the request can end, including
 * the one that used to have no end.
 *
 * The outcomes and where each one lands:
 *
 *   ok          the item, painted
 *   unavailable the page's own "this activity is unavailable right now" state
 *   cancelled   the page is gone; set no state at all
 *
 * A deadline abort is not a failure of the request in the page's sense: the
 * bundled copy exists for exactly that case, so it is tried first and only an
 * empty bundle reaches `unavailable`.
 */
import { fetchWithDeadline, withDeadline, KIDS_CONTENT_DEADLINE_MS } from "./fetch-with-deadline";

export type KidsContentLoadFailure = "timeout" | "network" | "http" | "malformed";

export type KidsContentLoadOutcome<T> =
  | { status: "ok"; content: T }
  | { status: "unavailable"; reason: KidsContentLoadFailure }
  | { status: "cancelled" };

export type LoadKidsContentDetailOptions<T> = {
  slug: string;
  /** The page's row normaliser; a null return means the payload was unusable. */
  normalize: (payload: unknown) => T | null;
  /** The bundled copy, injected so this module stays free of browser storage. */
  lookupOffline: () => Promise<unknown> | unknown;
  offlineAllowedForNetworkError: (error: unknown) => boolean;
  offlineAllowedForStatus: (status: number) => boolean;
  signal?: AbortSignal;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
};

export function kidsContentDetailPath(slug: string): string {
  return `/api/kids/content/${encodeURIComponent(slug)}`;
}

function isAbort(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}

export async function loadKidsContentDetail<T>(
  options: LoadKidsContentDetailOptions<T>,
): Promise<KidsContentLoadOutcome<T>> {
  const {
    slug,
    normalize,
    lookupOffline,
    offlineAllowedForNetworkError,
    offlineAllowedForStatus,
    signal,
    timeoutMs = KIDS_CONTENT_DEADLINE_MS,
    fetchImpl,
  } = options;

  const safeNormalize = (payload: unknown): T | null => {
    try {
      return normalize(payload);
    } catch {
      return null;
    }
  };

  const fromOffline = async (reason: KidsContentLoadFailure): Promise<KidsContentLoadOutcome<T>> => {
    let snapshot: unknown = null;
    try {
      snapshot = await withDeadline(Promise.resolve().then(lookupOffline), timeoutMs);
    } catch {
      return { status: "unavailable", reason };
    }
    const content = snapshot == null ? null : safeNormalize(snapshot);
    return content ? { status: "ok", content } : { status: "unavailable", reason };
  };

  let response: Response;
  try {
    response = await fetchWithDeadline(
      kidsContentDetailPath(slug),
      { headers: { Accept: "application/json" }, cache: "no-store" },
      { timeoutMs, signal, fetchImpl },
    );
  } catch (error) {
    // A page that has gone away must not write state, and the bundled copy is
    // not a substitute for the page the visitor is on.
    if (signal?.aborted) return { status: "cancelled" };
    // The deadline is our own abort: the bundled copy answers instead.
    if (isAbort(error)) return fromOffline("timeout");
    if (offlineAllowedForNetworkError(error)) return fromOffline("network");
    return { status: "unavailable", reason: "network" };
  }

  if (!response.ok) {
    // A 404 or an authorization response is authoritative: resurrecting
    // unpublished content from an older snapshot is worse than showing nothing.
    if (offlineAllowedForStatus(response.status)) return fromOffline("http");
    return { status: "unavailable", reason: "http" };
  }

  let payload: unknown;
  try {
    payload = await withDeadline(response.json(), timeoutMs);
  } catch (error) {
    // Headers arrived but the body stalled: same deadline, same fallback.
    if (isAbort(error)) return fromOffline("timeout");
    if (offlineAllowedForNetworkError(error)) return fromOffline("malformed");
    return { status: "unavailable", reason: "malformed" };
  }

  const content = safeNormalize(payload);
  return content ? { status: "ok", content } : { status: "unavailable", reason: "malformed" };
}
