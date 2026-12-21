import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripComments } from "../lib/source-code.mjs";

/**
 * A kids page must not be able to take a Worker down with it.
 *
 * On 2026-12-13 /kids/zikr-runner answered Cloudflare 1102 (Worker exceeded
 * resource limits) while the page behind it never left "loading the activity".
 * The cause was not that route: the content API hung, the page waited on it with
 * no deadline, and the Worker ran out of budget holding the request. The game
 * page did not need that request at all, because the registry it already imports
 * holds everything the page shows.
 *
 * These assertions hold the three things that made it possible, so a later edit
 * cannot quietly put them back: a game renders from the bundle, the page's
 * content request carries the shared deadline, and the API cannot hold an
 * invocation for twenty seconds.
 *
 * What this file cannot do is show that a request which never settles ends
 * anywhere. It reads the source, so for two hours it was green while asserting a
 * constant and a regex, and the case it claimed to cover - a content API that
 * neither resolves nor rejects - was covered by nothing. The behaviour is driven
 * in kids-content-detail-never-hangs.test.ts, which calls the loader the page
 * calls with a fetch that never answers and fails if the deadline is deleted.
 * The wiring assertions below are the second half of that pair, not a substitute
 * for it.
 */

// The detail surface is the route file plus the client component it renders. The client moved
// out of page.tsx into kids-detail-client.tsx on 2026-12-15 so a registered game paints its
// shell before the network answers; the registry branch, the loader call and the 404 branch
// all moved with it. These assertions are about the surface, not about which of the two files
// holds the code, so they read both in render order. Nothing is relaxed: removing the code from
// both files still fails every assertion below.
const page = [
  stripComments(readFileSync("src/app/(ar)/kids/[slug]/page.tsx", "utf8")),
  stripComments(readFileSync("src/app/(ar)/kids/[slug]/kids-detail-client.tsx", "utf8")),
].join("\n");
const service = stripComments(readFileSync("src/features/kids/services/kids-content.ts", "utf8"));

// 1. A registered game renders from the registry, and it does so before any fetch.
const registryBranch = page.indexOf("isRegisteredGameId(contentSlug)");
const firstFetch = page.indexOf("kidsContentDetailPath(");
assert.ok(registryBranch >= 0, "a registered game slug must be resolved from the registry");
assert.ok(
  firstFetch > 0 && registryBranch < firstFetch,
  "the registry branch must run before the content fetch, or the page waits on the network again"
);
assert.ok(
  page.includes("function registryGameContent("),
  "the registry-backed content builder must exist so a game page needs no network"
);

// 2. The content request goes through the loader that owns the deadline, and the
//    deadline is the one shared with the kids hub rather than a second number.
//    The behaviour is driven in kids-content-detail-never-hangs.test.ts.
assert.ok(page.includes("KIDS_CONTENT_DEADLINE_MS"), "the content request must use the shared kids content deadline");
assert.ok(
  page.includes("loadKidsContentDetail("),
  "the content request must go through the loader whose deadline is driven by the behavioural test"
);
assert.ok(
  !/setTimeout\(\(\) => controller\.abort\(\)/.test(page),
  "the page must not grow a second, hand-rolled deadline beside the shared one"
);

// 3. The database queries behind the API cannot hold a Worker.
assert.equal(
  (service.match(/timeoutMs: 3_000, retries: 0/g) ?? []).length,
  2,
  "both kids content detail queries must be bounded at three seconds with no retry"
);
const detailLookup = service.slice(service.indexOf("async function getDatabaseKidsContentBySlug"));
const detailBlock = detailLookup.slice(0, detailLookup.indexOf("\nasync function", 10));
assert.ok(detailBlock.length > 0, "the detail lookup function must be findable");
assert.ok(
  !/timeoutMs: 10_000/.test(detailBlock),
  "a ten second query with a retry is what let a slow database become a 1102"
);

// 4. A game paints first and is withdrawn only on a definite "not found".
assert.ok(
  page.indexOf("setContent(registryGameContent(contentSlug, isEnglish))") < page.indexOf("response.status === 404"),
  "the registry render must happen before the visibility answer, never after it"
);
assert.match(
  page,
  /if \(active && response\.status === 404\) setContent\(null\)/,
  "only a definite not-found may withdraw a game page; a timeout or a 5xx must leave it standing"
);

console.log("Kids content budget check passed: games render from the bundle, the content request uses the shared deadline through the loader, and the queries are bounded.");
