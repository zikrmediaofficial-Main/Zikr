/**
 * A fetch that cannot hang.
 *
 * On 2026-12-13 the kids hub (`/kids`) awaited `/api/kids/content` with no
 * signal and no deadline. Every other outcome ended in a state: a network error
 * fell back to the bundled content, a 5xx too, a 404 showed the empty state.
 * The one outcome with no ending was a request that neither resolved nor
 * rejected, and while it waited the page sat on "Loading activities...".
 *
 * A deadline on the caller's side is not enough on its own, because it depends
 * on the transport honouring the abort. This helper settles the promise itself:
 * the race rejects at the deadline whether or not the underlying request ever
 * comes back, and it aborts the request on the way out so the connection is not
 * left open.
 *
 * The rejection is an `AbortError`, the same shape the callers already branch
 * on, so an aborted request keeps falling through to the bundled content
 * instead of being reported as a new kind of failure.
 */

/**
 * One deadline for every kids content request, because they are the same
 * request: the content API answers the hub's list and the detail page's item.
 *
 * Four seconds, not eight. The page's job is to show a child something to play,
 * and the bundled copy is good enough to show it; the deadline should be the
 * point where waiting costs more than the fallback, not a safe-looking number.
 * The earlier 4s on the detail page and 8s on the hub were two answers to one
 * question, and nobody had decided either.
 */
export const KIDS_CONTENT_DEADLINE_MS = 4_000;

function abortError(message: string): DOMException {
  return new DOMException(message, "AbortError");
}

export type FetchWithDeadlineOptions = {
  /** Milliseconds before the request is abandoned. */
  timeoutMs?: number;
  /** The caller's signal, for unmount or a page change. Forwarded, not replaced. */
  signal?: AbortSignal;
  /** Injected for tests; defaults to the global fetch. */
  fetchImpl?: typeof fetch;
};

export async function fetchWithDeadline(
  input: RequestInfo | URL,
  init: RequestInit = {},
  options: FetchWithDeadlineOptions = {},
): Promise<Response> {
  const { timeoutMs = KIDS_CONTENT_DEADLINE_MS, signal, fetchImpl = fetch } = options;

  if (signal?.aborted) throw abortError("The request was cancelled before it started.");

  const controller = new AbortController();
  const forwardAbort = () => controller.abort();
  signal?.addEventListener("abort", forwardAbort);

  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(abortError(`The request did not settle within ${timeoutMs}ms.`));
    }, Math.max(1, timeoutMs));
  });
  const cancelled = new Promise<never>((_resolve, reject) => {
    controller.signal.addEventListener(
      "abort",
      () => reject(abortError("The request was cancelled.")),
      { once: true },
    );
  });

  try {
    return await Promise.race([
      fetchImpl(input, { ...init, signal: controller.signal }),
      deadline,
      cancelled,
    ]);
  } finally {
    if (timer) clearTimeout(timer);
    signal?.removeEventListener("abort", forwardAbort);
  }
}

/**
 * The same deadline for a promise that is not a request: a response whose body
 * stalls after the headers arrived, or a bundled-content lookup that never
 * answers. The request deadline above is already spent by then, so this is the
 * second half of the same guarantee.
 */
export async function withDeadline<T>(work: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(
      () => reject(abortError(`The response did not settle within ${timeoutMs}ms.`)),
      Math.max(1, timeoutMs),
    );
  });
  try {
    return await Promise.race([work, deadline]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}
