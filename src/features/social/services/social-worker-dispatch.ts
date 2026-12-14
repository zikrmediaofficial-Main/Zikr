export type SocialWorkerDispatchOutcome<T> =
  | { workerDispatched: true; worker: T; error: null }
  | { workerDispatched: false; worker: null; error: unknown };

/**
 * Keep a committed queue mutation distinct from the best-effort request that
 * wakes the publisher. The scheduled workflow is configured as a fallback, but
 * its enabled state is owner-controlled; callers must not turn a saved queue
 * update into a retryable 500 when immediate dispatch fails.
 */
export async function dispatchSocialWorkerSafely<T>(
  dispatch: () => Promise<T>,
  options: { attempts?: number } = {},
): Promise<SocialWorkerDispatchOutcome<T>> {
  const attempts = Math.max(1, Math.min(3, options.attempts ?? 2));
  let lastError: unknown = null;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      return { workerDispatched: true, worker: await dispatch(), error: null };
    } catch (error) {
      lastError = error;
      // A manual publish must not depend on the scheduled publisher: retry the
      // wake-up once before giving up, so a single transient GitHub or network
      // failure does not leave a saved queue waiting for the next cron tick.
      if (attempt + 1 < attempts) {
        await new Promise((resolve) => setTimeout(resolve, 750 * (attempt + 1)));
      }
    }
  }
  return { workerDispatched: false, worker: null, error: lastError };
}

/** The message an administrator can act on; never the raw object. */
export function socialWorkerDispatchErrorText(error: unknown): string {
  const message = error instanceof Error
    ? error.message
    : typeof error === "string"
      ? error
      : "";
  return message.trim().slice(0, 300);
}
