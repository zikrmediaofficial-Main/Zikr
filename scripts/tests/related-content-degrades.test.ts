/**
 * A related-content lookup that fails must cost the page its rail, not its build.
 *
 * On 2026-12-21 the static build died on a public page:
 *
 *   [relations] related content lookup failed Error [AbortError]: This operation was aborted
 *   Error occurred prerendering page "/en/videos/quran-duas-collection".
 *   Export encountered an error on /en/videos/[slug]/page: /en/videos/quran-duas-collection,
 *   exiting the build.
 *
 * One aborted read in the rail took the whole static build down, and with it every release that
 * happened to land on a slow Supabase minute. The relation rows were read, then a title read
 * aborted, and the rejection travelled out of the page's render - the title lookup was the one
 * step in the chain with no catch.
 *
 * So the tests here are about a REJECTED lookup, not an empty one. An empty result is what a
 * working lookup with no matches returns, and if the two went down the same code path this fix
 * would prove nothing: the suite would pass whether or not the rejection was handled.
 */

import assert from "node:assert/strict";
import test from "node:test";

// The admin REST client resolves these from the environment first, so the test needs no vault and
// no network: every request below is answered by the stub in globalThis.fetch.
process.env.SUPABASE_URL = "https://relations-test.supabase.co";
// Short on purpose: verify-project-integrity.mjs flags a 20+ character literal next to a
// service-role name as a possible secret, and it is right to. Nothing here is a key.
process.env.SUPABASE_SERVICE_ROLE_KEY = "fake-key-for-tests";

const { getRelatedContent } = await import("@/features/relations/services/related-content");

type FetchCall = { url: string };

const abortError = () => Object.assign(new Error("This operation was aborted"), { name: "AbortError" });

/** Capture console.error lines without printing them, so the assertions can read what was said. */
function captureErrors() {
  const lines: string[] = [];
  const original = console.error;
  console.error = (...args: unknown[]) => {
    lines.push(args.map((arg) => (arg instanceof Error ? `${arg.name}: ${arg.message}` : String(arg))).join(" "));
  };
  return { lines, restore: () => { console.error = original; } };
}

test("a rejected relation lookup returns no links and says so, instead of throwing into the page", async () => {
  const calls: FetchCall[] = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    calls.push({ url: String(input) });
    throw abortError();
  }) as typeof fetch;
  const errors = captureErrors();
  try {
    const links = await getRelatedContent("video", "quran-duas-collection");
    assert.deepEqual(links, [], "the rail is empty rather than the render throwing");
  } finally {
    errors.restore();
    globalThis.fetch = originalFetch;
  }
  assert.ok(calls.length >= 1, "the lookup really was attempted");
  assert.ok(
    errors.lines.some((line) => line.includes("DEGRADED video/quran-duas-collection")),
    `the build log must name the page that lost its rail, got: ${errors.lines.join(" | ")}`,
  );
});

test("a rejected title lookup is caught too - the step that actually took the build down", async () => {
  // The relation rows succeed here, so the chain reaches the title read and that is what rejects.
  // This is the 2026-12-21 shape, and it must end in an empty rail rather than a rejection.
  const originalFetch = globalThis.fetch;
  const calls: string[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    calls.push(url);
    if (url.includes("/rest/v1/content_relations")) {
      return new Response(JSON.stringify([
        { target_type: "article", target_slug: "dhikr-and-prayer-remembrance", relation_kind: "topic", weight: 10 },
      ]), { status: 200, headers: { "content-type": "application/json" } });
    }
    throw abortError();
  }) as typeof fetch;
  const errors = captureErrors();
  let links: unknown;
  try {
    links = await getRelatedContent("video", "quran-duas-collection");
  } finally {
    errors.restore();
    globalThis.fetch = originalFetch;
  }
  assert.deepEqual(links, [], "an unnamed edge is not rendered: the rail degrades whole");
  assert.ok(calls.some((url) => url.includes("/rest/v1/content_relations")), "the edge read was attempted");
  assert.ok(calls.some((url) => url.includes("/rest/v1/articles")), "and so was the title read that aborted");
  assert.ok(
    errors.lines.some((line) => line.includes("DEGRADED video/quran-duas-collection") && line.includes("title lookup")),
    `the log must name the lookup that failed, got: ${errors.lines.join(" | ")}`,
  );
});

test("a working lookup with no matches stays quiet: an empty rail is not a degradation", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () =>
    new Response("[]", { status: 200, headers: { "content-type": "application/json" } })) as typeof fetch;
  const errors = captureErrors();
  let links: unknown;
  try {
    links = await getRelatedContent("video", "a-video-with-no-relations");
  } finally {
    errors.restore();
    globalThis.fetch = originalFetch;
  }
  assert.deepEqual(links, []);
  assert.deepEqual(errors.lines, [], "no DEGRADED line for a page that simply has no relations");
});

test("a rejected article fallback also degrades rather than throwing", async () => {
  // No relation edges, so the chain reaches the fallback read for an unlinked article - and that
  // read aborts. Before the fix it rejected out of the page exactly like the title read did.
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    if (String(input).includes("/rest/v1/content_relations")) {
      return new Response("[]", { status: 200, headers: { "content-type": "application/json" } });
    }
    throw abortError();
  }) as typeof fetch;
  const errors = captureErrors();
  let links: unknown;
  try {
    links = await getRelatedContent("article", "dhikr-and-prayer-remembrance");
  } finally {
    errors.restore();
    globalThis.fetch = originalFetch;
  }
  assert.deepEqual(links, []);
  assert.ok(
    errors.lines.some((line) => line.includes("DEGRADED article/dhikr-and-prayer-remembrance")),
    `the fallback path must name the page too, got: ${errors.lines.join(" | ")}`,
  );
});
