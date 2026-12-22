/**
 * The guard the kids hub was missing.
 *
 * `/kids` paints three feeds: the content list, the video feed and the written
 * posts. On 2026-12-13 the content list was awaited with no signal and no
 * deadline, so a request that neither resolved nor rejected left the page on
 * "Loading activities..." with nothing coming to end it. Every other outcome
 * already had an ending; the hang did not.
 *
 * This test drives the deadline with a fetch that never settles. It is not a
 * reading of the source: it calls the helper the page calls, with a transport
 * that refuses to answer, and asserts that the promise rejects inside the
 * deadline instead of waiting forever.
 *
 * The cases run under a watchdog on purpose. A guard that hangs when the thing
 * it guards is removed does not fail, it stalls the chain, and a stalled chain
 * is read as an unrelated timeout. The watchdog turns that into a failure that
 * names this file.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripComments } from "../lib/source-code.mjs";
import { fetchWithDeadline, KIDS_CONTENT_DEADLINE_MS } from "../../src/lib/kids/fetch-with-deadline";

const TIMEOUT_MS = 40;
const WATCHDOG_MS = 2_000;

async function withWatchdog<T>(label: string, work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const watchdog = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} never settled: the deadline did not fire`)), WATCHDOG_MS);
  });
  try {
    return await Promise.race([work, watchdog]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function hangingFetch(): { fetchImpl: typeof fetch; signals: AbortSignal[] } {
  const signals: AbortSignal[] = [];
  const fetchImpl = ((_input: RequestInfo | URL, init?: RequestInit) => {
    if (init?.signal) signals.push(init.signal);
    return new Promise<Response>(() => {});
  }) as typeof fetch;
  return { fetchImpl, signals };
}

async function main() {
  // 1. A fetch that never settles rejects at the deadline, and it aborts the request.
  {
    const { fetchImpl, signals } = hangingFetch();
    const startedAt = Date.now();
    const error = await withWatchdog(
      "hanging fetch",
      fetchWithDeadline("/api/kids/content", { cache: "no-store" }, { timeoutMs: TIMEOUT_MS, fetchImpl }).then(
        () => null,
        (reason: unknown) => reason,
      ),
    );
    const elapsed = Date.now() - startedAt;
    assert.ok(error instanceof DOMException, `a hung request must reject with a DOMException, got ${String(error)}`);
    assert.equal((error as DOMException).name, "AbortError", "the rejection must be the AbortError the pages branch on");
    assert.ok(elapsed >= TIMEOUT_MS - 5, `the request must be given its full ${TIMEOUT_MS}ms, rejected after ${elapsed}ms`);
    assert.ok(elapsed < WATCHDOG_MS, `the deadline must fire well before the watchdog, rejected after ${elapsed}ms`);
    assert.equal(signals.length, 1, "the deadline must hand the request an abort signal");
    assert.equal(signals[0].aborted, true, "the deadline must abort the request it gave up on");
  }

  // 2. A transport failure is passed through unchanged, so the bundled-content fallback still triggers.
  {
    const failure = new TypeError("Failed to fetch");
    const fetchImpl = (() => Promise.reject(failure)) as typeof fetch;
    const error = await withWatchdog(
      "rejected fetch",
      fetchWithDeadline("/api/kids/content", {}, { timeoutMs: TIMEOUT_MS, fetchImpl }).then(
        () => null,
        (reason: unknown) => reason,
      ),
    );
    assert.equal(error, failure, "a network error must reach the caller as the same error, not a deadline");
  }

  // 3. A response that does arrive is returned as it came.
  {
    const response = new Response("[]", { status: 200 });
    const fetchImpl = (() => Promise.resolve(response)) as typeof fetch;
    const settled = await withWatchdog(
      "resolved fetch",
      fetchWithDeadline("/api/kids/content", {}, { timeoutMs: TIMEOUT_MS, fetchImpl }),
    );
    assert.equal(settled, response, "a settled response must pass through untouched");
  }

  // 4. A caller abort (unmount, page change) ends the wait too.
  {
    const { fetchImpl } = hangingFetch();
    const controller = new AbortController();
    const pending = fetchWithDeadline("/api/kids/content", {}, {
      timeoutMs: 10_000,
      signal: controller.signal,
      fetchImpl,
    }).then(
      () => null,
      (reason: unknown) => reason,
    );
    controller.abort();
    const error = await withWatchdog("caller abort", pending);
    assert.ok(error instanceof DOMException && (error as DOMException).name === "AbortError", "a cancelled page must reject as an abort");
  }

  // 5. An already-aborted caller never starts the request.
  {
    const { fetchImpl, signals } = hangingFetch();
    const controller = new AbortController();
    controller.abort();
    const error = await withWatchdog(
      "pre-aborted caller",
      fetchWithDeadline("/api/kids/content", {}, { timeoutMs: TIMEOUT_MS, signal: controller.signal, fetchImpl }).then(
        () => null,
        (reason: unknown) => reason,
      ),
    );
    assert.ok(error instanceof DOMException && (error as DOMException).name === "AbortError", "an aborted caller must not reach fetch");
    assert.equal(signals.length, 0, "an aborted caller must not open a request");
  }

  // 6. The default deadline is finite, so no call can opt out by omitting it.
  assert.ok(Number.isFinite(KIDS_CONTENT_DEADLINE_MS) && KIDS_CONTENT_DEADLINE_MS > 0, "the default deadline must be a real number of milliseconds");

  // 7. The hub routes every feed through it. A new bare `fetch(` here is the defect coming back.
  const hub = stripComments(readFileSync("src/app/(ar)/kids/page.tsx", "utf8"));
  const bareFetches = hub.match(/(?<![\w.])fetch\(/g) ?? [];
  assert.equal(
    bareFetches.length,
    0,
    `every feed on the kids hub must carry a deadline; found ${bareFetches.length} bare fetch( call(s)`,
  );
  const guarded = hub.match(/fetchWithDeadline\(/g) ?? [];
  assert.equal(guarded.length, 3, `the hub paints three feeds and each must be guarded, found ${guarded.length}`);
  assert.ok(
    hub.includes("KIDS_CONTENT_DEADLINE_MS"),
    "the hub must share the one kids content deadline instead of naming its own",
  );

  console.log(
    "Kids hub feed deadline check passed: a fetch that never settles rejects inside its deadline, a network error still reaches the bundled content, and all three hub feeds are guarded.",
  );
}

void main();
