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

/** True the first time it is called in a session, false after. Never throws. */
export function claimChunkReload(): boolean {
  try {
    if (sessionStorage.getItem(CHUNK_RELOAD_MARKER)) return false;
    sessionStorage.setItem(CHUNK_RELOAD_MARKER, String(Date.now()));
    return true;
  } catch {
    // No storage means no way to remember the attempt, and an unremembered attempt is a loop. Refuse.
    return false;
  }
}
