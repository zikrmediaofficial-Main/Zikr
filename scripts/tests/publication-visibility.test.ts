import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripComments } from "../lib/source-code.mjs";
import { shouldSuppressOfflineFallback } from "../../src/lib/data/publication-visibility-contract";

assert.equal(shouldSuppressOfflineFallback("unpublished"), true);
assert.equal(shouldSuppressOfflineFallback("unknown"), true);
// A lookup that FAILED is not the database deciding anything. Suppressing on silence turned one
// failed read into a dark section: measured 2026-12-20 with SUPABASE_URL at 127.0.0.1:9, every
// companion slug resolved "unknown", every candidate was dropped, and /companions answered
// {"companions":[],"unavailable":true} while videos, prophets, battles and hadith all served
// their bundled content from the same dead database.
assert.equal(shouldSuppressOfflineFallback("unreachable"), false);
assert.equal(shouldSuppressOfflineFallback("published"), false);
assert.equal(shouldSuppressOfflineFallback("missing"), false);

const helper = stripComments(readFileSync("src/lib/data/publication-visibility.ts", "utf8"));
assert.match(helper, /supabaseServerAdminRequest/);
assert.match(helper, /select=published&slug=eq/);
assert.match(helper, /cache: "no-store"/);
assert.match(helper, /return "unreachable"/);
// "unknown" still means what it always meant for a lookup that answered; only the failed one moved.
assert.doesNotMatch(helper, /return "unknown"/);
assert.match(helper, /CACHE_TTL_MS/);
assert.match(helper, /UNKNOWN_CACHE_TTL_MS/);
// The Worker leaks a module-scope in-flight promise across requests (500
// "promise was created by a request that has since ended"), so the helper must
// cache resolved values only and never hold a pending lookup.
assert.doesNotMatch(helper, /inFlightLookups/);
assert.doesNotMatch(helper, /new Map<string, Promise/);
assert.match(helper, /export async function getDatabasePublicationStates/);
assert.match(helper, /BATCH_LOOKUP_SIZE/);
assert.match(helper, /select=slug,published/);
assert.match(helper, /encodeURIComponent/);


const serviceContracts = [
  ["src/features/articles/services/articles.ts", '"articles", safeSlug'],
  ["src/features/dua/services/dua.ts", '"duas", cleanSlug'],
  ["src/features/prophets/services/prophets.ts", '"prophets", cleanSlug'],
  ["src/features/companions/services/companions.ts", '"companions", cleanSlug'],
] as const;

const articleService = stripComments(readFileSync("src/features/articles/services/articles.ts", "utf8"));
// The publication tag is what makes a publish visible; the timer that used to sit
// beside it is gone by owner decision (12 Dec), because a fetch-level revalidate sets
// the route's revalidate and an ISR route is never pre-populated at build, so the
// public pages could not reach the asset layer. The assertion is inverted rather than
// dropped: the tag must still be there, and no timer may creep back unnoticed.
assert.match(articleService, /tags: \["public-articles"\]/, "article list and detail caches must keep the invalidatable publication tag");
assert.doesNotMatch(articleService, /revalidate: \d+, tags: \["public-articles"\]/, "the publication cache must not carry a timer: it makes the route ISR and unprerenderable");
assert.match(articleService, /if \(rows\.length === 0\)/, "a successful empty published query must not reuse a stale database snapshot");
const contentActions = stripComments(readFileSync("src/app/(ar)/admin/content-actions.ts", "utf8"));
assert.match(contentActions, /updateTag\("public-articles"\)/, "admin publish and delete server actions must immediately invalidate public article caches");
assert.match(articleService, /if \(hasOfflineFallback\)/, "article visibility checks must run only when an offline fallback would otherwise render");

assert.match(articleService, /getDatabasePublicationStates/);
assert.match(articleService, /const longformFallbacks = candidates/);
assert.match(articleService, /matchedSlugs\.has/);
assert.match(articleService, /shouldSuppressOfflineFallback\(publicationStates\.get/);
const duaService = stripComments(readFileSync("src/features/dua/services/dua.ts", "utf8"));
assert.match(duaService, /databaseLookupFailed \? fallbackBase : FALLBACK_DUAS/, "successful empty dua queries must not reuse an old offline DB snapshot");
assert.match(duaService, /!databaseLookupFailed && localMatch/, "dua visibility checks must not run for arbitrary unknown slugs");

assert.equal(
  duaService.match(/getDatabasePublicationStates\(/g)?.length,
  2,
  "dua list and search fallbacks must both check canonical publication state",
);
const prophetService = stripComments(readFileSync("src/features/prophets/services/prophets.ts", "utf8"));
const companionService = stripComments(readFileSync("src/features/companions/services/companions.ts", "utf8"));
const companionDetail = companionService.slice(companionService.indexOf("export async function getCompanionBySlug"));

const companionDetailPage = stripComments(readFileSync("src/app/(ar)/companions/[slug]/page.tsx", "utf8"));
// Deliberate change: the detail page is prerendered at build from the published
// companion list, so it no longer renders per request. Unknown or newly
// published slugs still render on demand through dynamicParams.
assert.match(companionDetailPage, /export const dynamic = ["']force-static["']/, "companion detail must be prerendered from the published list");
assert.match(companionDetailPage, /export async function generateStaticParams/, "companion detail must enumerate its prerendered slugs");
assert.doesNotMatch(companionDetailPage, /export const revalidate = 3600/, "companion detail must not declare ISR caching while its database reads are no-store");
const companionListPage = stripComments(readFileSync("src/app/(ar)/companions/page.tsx", "utf8"));
assert.match(companionListPage, /export const dynamic = ["']force-dynamic["']/, "companion list must render dynamically because publication verification uses no-store reads");
assert.doesNotMatch(companionListPage, /export const revalidate = 3600/, "companion list must not declare ISR caching while its database read is no-store");

assert.match(companionService, /async function getDatabaseCompanions\(\): Promise<CompanionSummary\[\] \| null>/, "companion list reads must distinguish an empty result from a failed query");
assert.match(companionService.slice(companionService.indexOf("async function getDatabaseCompanions"), companionService.indexOf("async function filterOfflineCompanionsByPublicationState")), /cache: "no-store"/, "companion list publication reads must not serve stale cached rows");
assert.match(companionDetail, /cache: "no-store"/, "companion and story detail reads must observe current publication state and deletions");
assert.match(companionService, /async function filterOfflineCompanionsByPublicationState/);
assert.match(companionService, /getDatabasePublicationStates/);
assert.match(companionService, /candidates\.map\(\(candidate\) => candidate\.slug\)/);
assert.match(companionService, /shouldSuppressOfflineFallback\(publicationStates\.get/);
// The property: the bundled fallback is filtered through the database publication state. Whether
// the call is the function's return expression or the value it returns is a spelling the service is
// free to change - the listing now reports availability alongside the rows, so it is assigned first.
assert.match(companionService, /filterOfflineCompanionsByPublicationState\(fallback\)/);
assert.match(companionDetail, /if \(isSupabaseConfigured\(\) && hasLocalFallback\)/, "detail fallback must be checked after both empty-success and failed database reads");
assert.doesNotMatch(companionDetail, /databaseLookupFailed/, "a failed primary read must not bypass the authoritative publication-state check");
assert.match(companionDetail, /stories: dbStories/, "a successful empty companion-story query must remain authoritative");
assert.doesNotMatch(companionDetail, /dbStories\.length \? dbStories : localStories/, "deleted companion stories must not be resurrected from a stale offline snapshot");
// The story fallback is asserted by behaviour, not by this line's spelling: see
// scripts/tests/companions-fallback-dead-database.test.ts, which runs the service against a
// database that does not resolve and requires the bundled stories to be served. A source-text
// match here could only see the shape of the code, and the shape it pinned - `configured ? [] :
// localStories` - emptied every companion page while the database was configured and unreachable.

assert.match(prophetService, /database !== null/, "successful empty prophet queries must be distinguished from failed queries");
assert.match(prophetService, /!databaseLookupFailed && hasLocalFallback/, "prophet visibility checks must be limited to known fallback slugs");

for (const [path, lookup] of serviceContracts) {
  const source = readFileSync(path, "utf8");
  assert.ok(source.includes(`getDatabasePublicationState(${lookup})`), `${path} must verify explicit database publication state before offline fallback`);
  assert.match(source, /shouldSuppressOfflineFallback\(publicationState\)/, `${path} must suppress fallback for unpublished or unverifiable records`);
}

console.log("Public detail-route publication visibility contracts passed.");
