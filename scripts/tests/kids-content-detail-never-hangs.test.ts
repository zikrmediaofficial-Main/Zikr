/**
 * The guard that the detail page's own check was not.
 *
 * `kids-game-page-budget.test.ts` asserted that a deadline constant existed and
 * that a `setTimeout` matched a regex. It never made a request that fails to
 * answer, so it would stay green with the deadline deleted, and the case it
 * claimed to cover - a content API that neither resolves nor rejects - was not
 * covered by anything.
 *
 * This test drives the loader the page calls. The transport never settles, or
 * its body never settles, and the outcome must be a state the visitor sees:
 * either the bundled copy or the page's unavailable state. The loader cannot
 * wait forever, so neither can the page.
 *
 * Every case runs under a watchdog. A guard that hangs when the behaviour it
 * guards is removed does not fail, it stalls the chain, and a stalled chain gets
 * read as an unrelated timeout.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripComments } from "../lib/source-code.mjs";
import { loadKidsContentDetail } from "../../src/lib/kids/content-detail-loader";
import { KIDS_CONTENT_DEADLINE_MS } from "../../src/lib/kids/fetch-with-deadline";

const TIMEOUT_MS = 40;
const WATCHDOG_MS = 2_000;

type Item = { id: string; title: string };

const normalize = (payload: unknown): Item | null => {
  const row = payload as { id?: unknown; title?: unknown } | null;
  if (!row || typeof row.id !== "string" || typeof row.title !== "string") return null;
  return { id: row.id, title: row.title };
};

const noOffline = () => Promise.resolve(null);
const neverOffline = () => new Promise<null>(() => {});
const noNetworkFallback = () => false;
const noStatusFallback = () => false;

function hangingFetch(): { fetchImpl: typeof fetch; signals: AbortSignal[] } {
  const signals: AbortSignal[] = [];
  const fetchImpl = ((_input: RequestInfo | URL, init?: RequestInit) => {
    if (init?.signal) signals.push(init.signal);
    return new Promise<Response>(() => {});
  }) as typeof fetch;
  return { fetchImpl, signals };
}

async function withWatchdog<T>(label: string, work: Promise<T>, limit = WATCHDOG_MS): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const watchdog = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} never settled: the deadline did not fire`)), limit);
  });
  try {
    return await Promise.race([work, watchdog]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function main() {
  // 1. A request that never settles reaches a state instead of a spinner.
  {
    const { fetchImpl, signals } = hangingFetch();
    const startedAt = Date.now();
    const outcome = await withWatchdog(
      "hanging detail request",
      loadKidsContentDetail({
        slug: "alexandria-taxi",
        normalize,
        lookupOffline: noOffline,
        offlineAllowedForNetworkError: noNetworkFallback,
        offlineAllowedForStatus: noStatusFallback,
        timeoutMs: TIMEOUT_MS,
        fetchImpl,
      }),
    );
    const elapsed = Date.now() - startedAt;
    assert.equal(outcome.status, "unavailable", "a request that never settles must end in the unavailable state");
    assert.equal((outcome as { reason?: string }).reason, "timeout", "the reason must name the deadline, not a network error");
    assert.ok(elapsed >= TIMEOUT_MS - 5, `the request must be given its full ${TIMEOUT_MS}ms, ended after ${elapsed}ms`);
    assert.equal(signals[0]?.aborted, true, "the deadline must abort the request it gave up on");
  }

  // 2. The same hang, but the bundled copy exists: the visitor gets content, not an error.
  {
    const { fetchImpl } = hangingFetch();
    const outcome = await withWatchdog(
      "hanging detail request with a bundle",
      loadKidsContentDetail({
        slug: "alexandria-taxi",
        normalize,
        lookupOffline: () => Promise.resolve({ id: "bundled", title: "Bundled copy" }),
        offlineAllowedForNetworkError: noNetworkFallback,
        offlineAllowedForStatus: noStatusFallback,
        timeoutMs: TIMEOUT_MS,
        fetchImpl,
      }),
    );
    assert.equal(outcome.status, "ok", "the bundled copy must answer when the request times out");
    assert.deepEqual(outcome.status === "ok" ? outcome.content : null, { id: "bundled", title: "Bundled copy" });
  }

  // 3. Headers arrive but the body never does. The request deadline is already
  //    spent by then, so the body needs the same guarantee.
  {
    const stalledBody = {
      ok: true,
      status: 200,
      json: () => new Promise<unknown>(() => {}),
    } as unknown as Response;
    const outcome = await withWatchdog(
      "stalled body",
      loadKidsContentDetail({
        slug: "alexandria-taxi",
        normalize,
        lookupOffline: noOffline,
        offlineAllowedForNetworkError: noNetworkFallback,
        offlineAllowedForStatus: noStatusFallback,
        timeoutMs: TIMEOUT_MS,
        fetchImpl: (() => Promise.resolve(stalledBody)) as typeof fetch,
      }),
    );
    assert.equal(outcome.status, "unavailable", "a body that never settles must end in the unavailable state");
  }

  // 4. A bundled lookup that never answers cannot hold the page either.
  {
    const { fetchImpl } = hangingFetch();
    const outcome = await withWatchdog(
      "hanging bundle lookup",
      loadKidsContentDetail({
        slug: "alexandria-taxi",
        normalize,
        lookupOffline: neverOffline,
        offlineAllowedForNetworkError: noNetworkFallback,
        offlineAllowedForStatus: noStatusFallback,
        timeoutMs: TIMEOUT_MS,
        fetchImpl,
      }),
    );
    assert.equal(outcome.status, "unavailable", "a bundled lookup that never answers must not hold the page");
  }

  // 5. A network failure still reaches the bundled copy, which is what that path is for.
  {
    const failure = new TypeError("Failed to fetch");
    const outcome = await withWatchdog(
      "network failure",
      loadKidsContentDetail({
        slug: "alexandria-taxi",
        normalize,
        lookupOffline: () => Promise.resolve({ id: "bundled", title: "Bundled copy" }),
        offlineAllowedForNetworkError: () => true,
        offlineAllowedForStatus: noStatusFallback,
        timeoutMs: TIMEOUT_MS,
        fetchImpl: (() => Promise.reject(failure)) as typeof fetch,
      }),
    );
    assert.equal(outcome.status, "ok", "a network failure must still reach the bundled copy");
  }

  // 6. A 404 is authoritative: no resurrection from an older snapshot. A 5xx is
  //    the case the bundled copy exists for.
  {
    const notFound = await withWatchdog(
      "not found",
      loadKidsContentDetail({
        slug: "alexandria-taxi",
        normalize,
        lookupOffline: () => Promise.resolve({ id: "bundled", title: "Bundled copy" }),
        offlineAllowedForNetworkError: () => true,
        offlineAllowedForStatus: (status) => status >= 500,
        timeoutMs: TIMEOUT_MS,
        fetchImpl: (() => Promise.resolve(new Response("{}", { status: 404 }))) as typeof fetch,
      }),
    );
    assert.equal(notFound.status, "unavailable", "a 404 must end in the unavailable state, not the bundled copy");

    const serverError = await withWatchdog(
      "server error",
      loadKidsContentDetail({
        slug: "alexandria-taxi",
        normalize,
        lookupOffline: () => Promise.resolve({ id: "bundled", title: "Bundled copy" }),
        offlineAllowedForNetworkError: () => true,
        offlineAllowedForStatus: (status) => status >= 500,
        timeoutMs: TIMEOUT_MS,
        fetchImpl: (() => Promise.resolve(new Response("{}", { status: 503 }))) as typeof fetch,
      }),
    );
    assert.equal(serverError.status, "ok", "a 5xx must still reach the bundled copy");
  }

  // 7. A published item is returned, and a page that has gone away writes nothing.
  {
    const published = await withWatchdog(
      "published item",
      loadKidsContentDetail({
        slug: "alexandria-taxi",
        normalize,
        lookupOffline: noOffline,
        offlineAllowedForNetworkError: noNetworkFallback,
        offlineAllowedForStatus: noStatusFallback,
        timeoutMs: TIMEOUT_MS,
        fetchImpl: (() => Promise.resolve(new Response(JSON.stringify({ id: "live", title: "Live" }), { status: 200 }))) as typeof fetch,
      }),
    );
    assert.deepEqual(published.status === "ok" ? published.content : null, { id: "live", title: "Live" });

    const controller = new AbortController();
    const { fetchImpl } = hangingFetch();
    const pending = loadKidsContentDetail({
      slug: "alexandria-taxi",
      normalize,
      lookupOffline: noOffline,
      offlineAllowedForNetworkError: noNetworkFallback,
      offlineAllowedForStatus: noStatusFallback,
      signal: controller.signal,
      timeoutMs: 10_000,
      fetchImpl,
    });
    controller.abort();
    const cancelled = await withWatchdog("cancelled page", pending);
    assert.equal(cancelled.status, "cancelled", "a page that has gone away must not write state");
  }

  // 8. A normaliser that throws is an unexpected processing error: it fails closed
  //    instead of restoring a snapshot that may be older than the data that broke it.
  {
    const outcome = await withWatchdog(
      "throwing normaliser",
      loadKidsContentDetail({
        slug: "alexandria-taxi",
        normalize: () => {
          throw new Error("unexpected row shape");
        },
        lookupOffline: () => Promise.resolve({ id: "bundled", title: "Bundled copy" }),
        offlineAllowedForNetworkError: () => true,
        offlineAllowedForStatus: () => true,
        timeoutMs: TIMEOUT_MS,
        fetchImpl: (() => Promise.resolve(new Response(JSON.stringify({ id: "live", title: "Live" }), { status: 200 }))) as typeof fetch,
      }),
    );
    assert.equal(outcome.status, "unavailable", "a normaliser that throws must end unavailable, not on a snapshot");
  }

  // 9. The page delegates to this loader, and every content request in the kids
  //    routes carries the one shared deadline. A bare fetch( here is the defect
  //    coming back.
  // The detail surface is the page plus the client component it renders. Since 2026-12-15 the
  // client was moved out of page.tsx into kids-detail-client.tsx so a registered game renders its
  // shell on first paint - the loader call and every content request moved with it. The assertion
  // is about the detail surface, not about which file it lives in, so it reads both.
  const page = stripComments(readFileSync("src/app/(ar)/kids/[slug]/page.tsx", "utf8"));
  const client = stripComments(readFileSync("src/app/(ar)/kids/[slug]/kids-detail-client.tsx", "utf8"));
  const hub = stripComments(readFileSync("src/app/(ar)/kids/page.tsx", "utf8"));
  const detail = page + "\n" + client;
  assert.ok(detail.includes("loadKidsContentDetail("), "the detail page must go through the loader this test drives");
  assert.equal((detail.match(/(?<![\w.])fetch\(/g) ?? []).length, 0, "the detail page must not call fetch directly");
  assert.equal((hub.match(/(?<![\w.])fetch\(/g) ?? []).length, 0, "the kids hub must not call fetch directly");
  assert.ok(
    client.includes("loadKidsContentDetail(") && hub.includes("KIDS_CONTENT_DEADLINE_MS"),
    "the detail surface must reach the shared deadline through the loader, and the hub must name it",
  );
  assert.ok(KIDS_CONTENT_DEADLINE_MS > 0 && Number.isFinite(KIDS_CONTENT_DEADLINE_MS), "the shared deadline must be a real number");

  // 10. With the default deadline and no override, the same hang still ends in a
  //    state. This is the case a child actually waits through.
  {
    const { fetchImpl } = hangingFetch();
    const startedAt = Date.now();
    const outcome = await withWatchdog(
      "default deadline",
      loadKidsContentDetail({
        slug: "alexandria-taxi",
        normalize,
        lookupOffline: noOffline,
        offlineAllowedForNetworkError: noNetworkFallback,
        offlineAllowedForStatus: noStatusFallback,
        fetchImpl,
      }),
      KIDS_CONTENT_DEADLINE_MS + 4_000,
    );
    const elapsed = Date.now() - startedAt;
    assert.equal(outcome.status, "unavailable", "the default deadline must end the wait");
    assert.ok(elapsed >= KIDS_CONTENT_DEADLINE_MS - 50, `the default deadline must be honoured, ended after ${elapsed}ms`);
  }

  console.log(
    "Kids detail loader check passed: a request that never settles, a body that never settles and a bundle that never answers all end in a state, a network failure still reaches the bundle, and a 404 still wins over it.",
  );
}

void main();
