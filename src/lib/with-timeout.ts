/**
 * Resolve with `fallback` if `promise` does not settle within `timeoutMs`.
 *
 * Promise.race leaves the losing timer pending after the request finishes. On a
 * Cloudflare Worker the isolate is reused across requests, and a promise that
 * outlives its request surfaces as "This promise was created by a request that
 * has since ended, so it can never settle". Settle once and always clear the
 * timer so nothing is left behind.
 */
export function withTimeout<T>(
  promise: Promise<T>,
  fallback: T,
  timeoutMs = 4000,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      resolve(fallback);
    }, timeoutMs);
    promise.then(
      (value) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}
