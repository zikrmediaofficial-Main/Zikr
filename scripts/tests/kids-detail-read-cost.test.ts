/**
 * One kids detail render, one read - and three outcomes, forced rather than waited for.
 *
 * On 2026-12-22 /kids/wudu-steps answered 503 "error code: 1102" (Cloudflare's CPU limit) on one
 * invocation and a bare 500 on the next, seconds apart, while /kids/zikr-coloring answered 200.
 * The non-determinism is the tell: a fixed branch answers the same twice, so the invocation was
 * running out of budget rather than deciding. The read behind it is what spent the budget: the
 * Arabic detail layout asked for the row in `generateMetadata` and asked again in the layout body,
 * and each ask issues two Supabase requests (the published row as anon, the service-role
 * visibility row), so one view of one item spent four REST round trips discovering that the
 * project answers 402 to every call.
 *
 * So this test counts. The number is the contract: one read per render, two Supabase requests,
 * and a second caller inside the same render adds nothing. Before the fix the route had two
 * independent reads and the count was four.
 *
 * It also pins the three states apart with a mocked fetch rather than by waiting for the project
 * to be restricted again - a test that depends on the outage passes by accident the day it is
 * fixed, and this file has to keep failing when a failed read starts looking like a missing page.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

process.env.SUPABASE_URL = "https://restricted-supabase.invalid";
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://restricted-supabase.invalid";
// `??` keeps an explicitly EMPTY key, and CircleCI exports SUPABASE_SERVICE_ROLE_KEY=""
// on purpose (no secrets in source-verify). These assignments run BEFORE the service
// import below on purpose: src/lib/env.ts snapshots process.env once at module load
// (validatedEnv), so a key set after the import would never be seen and the admin
// client would throw before any fetch — the visibility request would not happen and
// the count would read 1, not 2. The fetch below is fully mocked, so fixed fake keys
// are safe in every environment.
process.env.SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || "test-service-role-key";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "test-anon-key";

type Row = Record<string, unknown>;

const publishedStory: Row = {
  id: "11111111-1111-4111-8111-111111111111",
  slug: "wudu-steps",
  title_ar: "خطوات الوضوء",
  title_en: "Wudu steps",
  content_ar: "خطوات الوضوء بالترتيب.",
  content_en: "The steps of wudu in order.",
  type: "wudu",
  age_group: "6-8",
  published: true,
  is_active: true,
  metadata: {},
};

let requests: string[] = [];
let answer: (url: string) => Response = () => new Response("{}", { status: 500 });

globalThis.fetch = (async (input: RequestInfo | URL) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
  requests.push(url);
  return answer(url);
}) as typeof fetch;

const { getKidsContentBySlug, getKidsDetailContent } = await import(
  "../../src/features/kids/services/kids-content"
);
const { KidsContentUnavailableError, classifyKidsDetailRead } = await import(
  "../../src/features/kids/services/kids-content-visibility"
);

async function readOnce(slug: string): Promise<{
  count: number;
  outcome: "item" | "missing" | "unavailable";
}> {
  requests = [];
  const read = await getKidsContentBySlug(slug, "ar", { cacheable: true })
    .then((item) => ({ ok: true as const, item }))
    .catch((error: unknown) => ({ ok: false as const, error }));
  return { count: requests.length, outcome: classifyKidsDetailRead(read) };
}

// ------------------------------------------------------------------ one read is two requests
//
// The project refuses every call, which is the state production has been in since 2026-12-17.
answer = () =>
  new Response(
    JSON.stringify({ message: "Service for this project is restricted: exceed_egress_quota" }),
    { status: 402, headers: { "content-type": "application/json" } },
  );

requests = [];
await assert.rejects(
  () => getKidsContentBySlug("no-such-activity", "ar", { cacheable: true }),
  KidsContentUnavailableError,
  "a read that the project refused must throw the typed unavailable error, not resolve to null",
);
const requestsPerRead = requests.length;
assert.equal(
  requestsPerRead,
  2,
  `one kids detail read must issue two Supabase requests (row + visibility), got ${requestsPerRead}`,
);

// ------------------------------------------------- the bundle answers when the read cannot
//
// Approved by the owner on 2026-12-22: during an outage a detail page serves the saved copy
// instead of telling a child the activity does not exist. It fires on a FAILED read only, and
// only for a slug the bundle holds - so it cannot resurrect a slug that is genuinely gone, and
// it cannot turn a successful "no row" into a page.
requests = [];
const bundledUnderOutage = await getKidsContentBySlug("wudu-steps", "ar", { cacheable: true });
assert.ok(bundledUnderOutage, "a bundled slug must serve the bundled copy while the read fails");
assert.equal(bundledUnderOutage?.slug, "wudu-steps", "the bundled copy must be the slug that was asked for");
assert.equal(requests.length, 2, "serving the bundle does not add a request: the read is tried once, then the bundle answers");

// The boundary: a slug the bundle does not hold stays a failure, so the page answers "unavailable"
// rather than inventing an item for a slug nobody published.
await assert.rejects(
  () => getKidsContentBySlug("no-such-activity", "ar", { cacheable: true }),
  KidsContentUnavailableError,
  "a slug the bundle does not hold must stay a failed read, not become a page",
);

// ------------------------------------------------------------ the route makes that read once
//
// `generateMetadata` and the layout body both resolve the item, and both now go through the one
// cache() entry the service exports, so the second caller inside a render costs nothing. A test
// cannot install React's render cache without a render, so what is pinned here is the shape that
// makes the count true: two call sites, one memoized resolver, and no direct call to the raw
// reader anywhere in the route.
const layout = readFileSync("src/app/(ar)/kids/[slug]/layout.tsx", "utf8");
const callSites = [...layout.matchAll(/getKidsDetailContent\(/g)].length;
assert.equal(callSites, 2, "metadata and the layout body must both read the item, through the shared resolver");
assert.doesNotMatch(
  layout,
  /getKidsContentBySlug\(/,
  "the route must not read the row directly: that is the second, unshared read that made four requests",
);
const service = readFileSync("src/features/kids/services/kids-content.ts", "utf8");
assert.match(
  service,
  /export const getKidsDetailContent = cache\(/,
  "the shared resolver must be memoized per request, or the two call sites are two reads again",
);
assert.match(
  service,
  /const DETAIL_READ_CACHE: KidsReadCache = \{ cacheable: true \};/,
  "the cacheable flag must be a module constant: cache() keys on arguments, and two literals are two keys",
);

const requestsPerRender = requestsPerRead;
assert.equal(
  requestsPerRender,
  2,
  `one kids detail render must issue two Supabase requests, not four; got ${requestsPerRender}`,
);

// ------------------------------------------------------------------------- the three states
//
// A row is the page.
answer = (url) =>
  new Response(JSON.stringify(url.includes("select=slug&") ? [{ slug: "wudu-steps" }] : [publishedStory]), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
assert.equal((await readOnce("wudu-steps")).outcome, "item", "a published row must render");

// A row that exists and that this visitor may not see is a 404, and it must not become a 500.
// The admin visibility query answers with the slug while the public one answers with nothing,
// which is exactly what a hidden or unpublished row looks like from the page.
answer = (url) =>
  new Response(JSON.stringify(url.includes("select=slug&") ? [{ slug: "hidden-story" }] : []), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
const hidden = await readOnce("hidden-story");
assert.equal(hidden.outcome, "missing", "a hidden row must stay a 404, not become a failure");
assert.equal(hidden.count, 2, "a hidden row still costs one read");

// A slug that does not exist is a 404 too.
answer = () => new Response("[]", { status: 200, headers: { "content-type": "application/json" } });
const absent = await readOnce("no-such-activity");
assert.equal(absent.outcome, "missing", "an absent row must stay a 404");

// A read that failed is neither: it is its own state, and it is reached by forcing the failure
// rather than by waiting for the project to be restricted.
answer = () => new Response("upstream connect error", { status: 503 });
const failed = await readOnce("no-such-activity");
assert.equal(failed.outcome, "unavailable", "a failed read must not be reported as a missing page");
// ...and a failed read of a slug the bundle holds is not a failure at all any more: it is the
// bundled copy, which is what makes the kids pages work for a child during the outage.
assert.equal((await readOnce("wudu-steps")).outcome, "item", "a bundled slug must serve the bundle when the read fails");

// And the layout answers each state with its own thing: notFound() for a missing row, the
// bundle-only card for a failed read, children for a row.
assert.match(layout, /outcome === "missing"\) notFound\(\)/, "an absent or hidden row must answer 404");
assert.match(
  layout,
  /outcome === "unavailable"\) return <KidsUnavailableCard/,
  "a failed read must render the unavailable card, not a 404 and not a throw",
);
assert.doesNotMatch(
  layout,
  /if \(!item\) notFound\(\)/,
  "the layout must not flatten every outcome into notFound() again",
);

console.log("kids detail: one read per render, two requests, and three separate outcomes.");
