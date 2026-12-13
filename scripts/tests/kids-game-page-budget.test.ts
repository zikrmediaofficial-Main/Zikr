import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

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
 * cannot quietly put them back: a game renders from the bundle, the page has a
 * deadline, and the API cannot hold an invocation for twenty seconds.
 */

const page = readFileSync("src/app/(ar)/kids/[slug]/page.tsx", "utf8");
const service = readFileSync("src/features/kids/services/kids-content.ts", "utf8");

// 1. A registered game renders from the registry, and it does so before any fetch.
const registryBranch = page.indexOf("isRegisteredGameId(contentSlug)");
const firstFetch = page.indexOf("/api/kids/content/");
assert.ok(registryBranch >= 0, "a registered game slug must be resolved from the registry");
assert.ok(
  firstFetch > 0 && registryBranch < firstFetch,
  "the registry branch must run before the content fetch, or the page waits on the network again"
);
assert.ok(
  page.includes("function registryGameContent("),
  "the registry-backed content builder must exist so a game page needs no network"
);

// 2. The content request has a deadline, and the deadline is cleared.
assert.ok(page.includes("CONTENT_DEADLINE_MS"), "the content request needs a deadline constant");
assert.match(
  page,
  /setTimeout\(\(\) => controller\.abort\(\), CONTENT_DEADLINE_MS\)/,
  "the content request must abort itself at the deadline"
);
assert.ok(page.includes("clearTimeout(deadline)"), "the deadline timer must be cleared when the request settles");
// The helper was called `useBundledContent`, which eslint reads as a React hook and refuses to
// see called from a plain async function. It is a render helper, so it is named as one; the
// assertion is about the two fallback call sites, not about the name.
assert.ok(
  (page.match(/await renderFromBundledContent\(\)/g) ?? []).length >= 2,
  "an aborted request must fall back to bundled content, not return silently"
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

console.log("Kids content budget check passed: games render from the bundle, the request has a deadline, and the queries are bounded.");
