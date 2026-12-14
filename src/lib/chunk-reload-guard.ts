/**
 * One reload per session, and never a second.
 *
 * A failed chunk is not a rendering error: `reset()` re-renders the same tree and never asks the browser
 * for the missing file again, so the retry does nothing. Reloading fixes that, but only once: if the
 * reload lands on the same missing chunk, `chunkFailed` is true again on the next load, and a boundary
 * that reloads whenever it sees that condition reloads forever. One 404 becomes a storm.
 *
 * So the boundary claims the attempt before reloading. The claim lives in sessionStorage, which is the
 * right scope: a new tab gets its own retry, the same tab gets one, and a reload never gets a second.
 */
export const CHUNK_RELOAD_MARKER = "zikr:chunk-reload-attempted";

/**
 * Which chunk failed, as a stable string, or null when the message does not name one.
 *
 * The marker is keyed to this rather than to the tab, so "never the same chunk twice" is the property
 * that holds: a chunk that breaks at 2pm still gets its one automatic attempt even if a different chunk
 * broke at 9am. When the message names nothing, the caller falls back to the session key, which is the
 * older and coarser behaviour and still prevents the loop.
 */
export function chunkIdentity(error: unknown): string | null {
  const value = error as { message?: unknown; stack?: unknown } | null;
  const text = `${String(value?.message ?? "")}\n${String(value?.stack ?? "")}`;
  // A URL names the exact file the browser could not fetch, which is the best identity available.
  const url = text.match(/https?:\/\/[^\s"')]+\.(?:js|mjs|css)(?:\?[^\s"')]*)?/i);
  if (url) return url[0];
  // Some builds name the chunk by id instead.
  const byId = text.match(/Loading chunk ([^\s]+) failed/i) ?? text.match(/chunk[-_/]([A-Za-z0-9._-]+\.js)/i);
  if (byId) return byId[1];
  return null;
}

/** True the first time this chunk has been retried in this session, false after. Never throws. */
export function claimChunkReload(identity: string | null = null): boolean {
  const key = identity ? `${CHUNK_RELOAD_MARKER}:${identity}` : CHUNK_RELOAD_MARKER;
  try {
    if (sessionStorage.getItem(key)) return false;
    sessionStorage.setItem(key, String(Date.now()));
    return true;
  } catch {
    // No storage means no way to remember the attempt, and an unremembered attempt is a loop. Refuse.
    return false;
  }
}
