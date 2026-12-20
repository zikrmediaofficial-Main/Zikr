// A row can be marked playbackSource = "master" to play our own file instead of the platform
// embed. The marker alone must never win: a dead URL under it would put a broken player where a
// working embed used to be, which is worse than the defect the marker exists to fix. So the page
// asks this module first, and only a master that actually answers plays. Anything else - a 404, a
// timeout, a page that is not a video, a host that refuses HEAD - falls back to the embed.

export const MASTER_PROBE_TIMEOUT_MS = 2000;

const VIDEO_TYPES = /^(video\/|application\/octet-stream$)/;

type Probe = { answers: boolean; status: number };

async function probe(url: string, init: RequestInit): Promise<Probe> {
  const response = await fetch(url, {
    cache: "no-store",
    signal: AbortSignal.timeout(MASTER_PROBE_TIMEOUT_MS),
    ...init,
  });
  const contentType = (response.headers.get("content-type") ?? "").trim().toLowerCase();
  const declaredLength = response.headers.get("content-length") ?? response.headers.get("content-range") ?? "";
  const answers =
    (response.ok || response.status === 206) &&
    VIDEO_TYPES.test(contentType) &&
    /\d/.test(declaredLength) &&
    Number(declaredLength.replace(/[^0-9]/g, "").slice(-12)) > 0;
  return { answers, status: response.status };
}

export async function masterAnswers(url: string): Promise<boolean> {
  try {
    const head = await probe(url, { method: "HEAD" });
    if (head.answers) return true;
    // A host that will not answer HEAD is not a dead file. One ranged byte settles it.
    if (head.status === 403 || head.status === 405 || head.status === 501) {
      const ranged = await probe(url, { method: "GET", headers: { Range: "bytes=0-0" } });
      return ranged.answers;
    }
    return false;
  } catch {
    return false;
  }
}
