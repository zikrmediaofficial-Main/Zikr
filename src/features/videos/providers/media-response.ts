/**
 * The User-Agent our own media fetches send.
 *
 * The public host answers 403 to curl's default, python-requests, Go-http-client and node's default
 * User-Agent, and 200/307 to anything else including custom strings - measured 2026-12-31 against
 * https://zikrmediaofficial.dpdns.org/admin, which is the same edge rule. A fetch that omits the
 * header is refused for a reason that has nothing to do with the file, and the caller reads that
 * refusal as "the media is gone", which is how a healthy film gets set back to pending.
 */
export const ZIKR_MEDIA_FETCH_USER_AGENT = "zikr-media/1.0 (+https://zikrmediaofficial.dpdns.org)";

export const MAX_PROVIDER_VIDEO_BYTES = 50 * 1024 * 1024;

export async function readBoundedMediaResponse(
  response: Response,
  maxBytes = MAX_PROVIDER_VIDEO_BYTES,
): Promise<Uint8Array> {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1) {
    throw new Error("Media response byte limit must be a positive safe integer.");
  }

  const contentLength = response.headers.get("content-length");
  if (contentLength !== null) {
    const declaredBytes = Number(contentLength);
    if (!Number.isSafeInteger(declaredBytes) || declaredBytes < 0) {
      await response.body?.cancel().catch(() => undefined);
      throw new Error("Media response returned an invalid Content-Length.");
    }
    if (declaredBytes > maxBytes) {
      await response.body?.cancel().catch(() => undefined);
      throw new Error("Media response exceeds the configured byte limit.");
    }
  }

  if (!response.body) throw new Error("Media response has no readable body.");
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel().catch(() => undefined);
        throw new Error("Media response exceeds the configured byte limit.");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const result = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return result;
}
