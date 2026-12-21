/**
 * Where a published film's master lives, recorded in the same write that publishes it.
 *
 * On 2026-12-21 the catalog was measured by requesting every published film's master: 21 of them
 * returned 404, every one a Cloudinary copy, and 53 published rows recorded no master at all. The
 * 21 were repairable only because their file names still carried the publicId, and the repair needed
 * a match by name and then by size - which is the cost of recording a url and nothing else.
 *
 * So a master is recorded as four facts: the url, the host that serves it, the sha of its bytes and
 * its size. The host is what says whether a dead url is a host that went away or a file that did; the
 * sha is what says two files are the same film without trusting a name.
 *
 * `recordedAt` is written at the moment of the write, never reconstructed later.
 */

export type MasterRecord = {
  url: string;
  /** The host serving the file, lowercased, e.g. "github.com". Empty when the url will not parse. */
  host: string;
  /** The sha256 of the file's bytes, when one was taken at upload. Null when it was not. */
  sha256: string | null;
  bytes: number | null;
  recordedAt: string;
};

const SHA256_HEX = /^[0-9a-f]{64}$/;

/**
 * Build the record for one master. Returns null when there is no url to record, because a record
 * with no url is worse than no record: it reads as "the master is known" and is not.
 */
export function masterRecordFor(input: {
  url: unknown;
  sha256?: unknown;
  bytes?: unknown;
  recordedAt?: string;
}): MasterRecord | null {
  const url = typeof input.url === "string" ? input.url.trim() : "";
  if (!url) return null;
  let host = "";
  try {
    host = new URL(url).host.toLowerCase();
  } catch {
    host = "";
  }
  const sha = typeof input.sha256 === "string" && SHA256_HEX.test(input.sha256.trim().toLowerCase())
    ? input.sha256.trim().toLowerCase()
    : null;
  const size = Number(input.bytes);
  return {
    url,
    host,
    sha256: sha,
    bytes: Number.isFinite(size) && size > 0 ? size : null,
    recordedAt: typeof input.recordedAt === "string" && input.recordedAt ? input.recordedAt : new Date().toISOString(),
  };
}
