import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { shouldSuppressOfflineFallback } from "../../src/lib/data/publication-visibility-contract";

assert.equal(shouldSuppressOfflineFallback("unpublished"), true);
assert.equal(shouldSuppressOfflineFallback("unknown"), true);
assert.equal(shouldSuppressOfflineFallback("published"), false);
assert.equal(shouldSuppressOfflineFallback("missing"), false);

const helper = readFileSync("src/lib/data/publication-visibility.ts", "utf8");
assert.match(helper, /supabaseServerAdminRequest/);
assert.match(helper, /select=published&slug=eq/);
assert.match(helper, /cache: "no-store"/);
assert.match(helper, /return "unknown"/);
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

const articleService = readFileSync("src/features/articles/services/articles.ts", "utf8");
// The publication tag is what makes a publish visible; the timer that used to sit
// beside it is gone by owner decision (12 Dec), because a fetch-level revalidate sets
// the route's revalidate and an ISR route is never pre-populated at build, so the
// public pages could not reach the asset layer. The assertion is inverted rather than
// dropped: the tag must still be there, and no timer may creep back unnoticed.
assert.match(articleService, /tags: \["public-articles"\]/, "article list and detail caches must keep the invalidatable publication tag");
assert.doesNotMatch(articleService, /revalidate: \d+, tags: \["public-articles"\]/, "the publication cache must not carry a timer: it makes the route ISR and unprerenderable");
assert.match(articleService, /if \(rows\.length === 0\)/, "a successful empty published query must not reuse a stale database snapshot");
const contentActions = readFileSync("src/app/(ar)/admin/content-actions.ts", "utf8");
assert.match(contentActions, /updateTag\("public-articles"\)/, "admin publish and delete server actions must immediately invalidate public article caches");
assert.match(articleService, /if \(hasOfflineFallback\)/, "article visibility checks must run only when an offline fallback would otherwise render");

assert.match(articleService, /getDatabasePublicationStates/);
assert.match(articleService, /const longformFallbacks = candidates/);
assert.match(articleService, /matchedSlugs\.has/);
assert.match(articleService, /shouldSuppressOfflineFallback\(publicationStates\.get/);
const duaService = readFileSync("src/features/dua/services/dua.ts", "utf8");
assert.match(duaService, /databaseLookupFailed \? fallbackBase : FALLBACK_DUAS/, "successful empty dua queries must not reuse an old offline DB snapshot");
assert.match(duaService, /!databaseLookupFailed && localMatch/, "dua visibility checks must not run for arbitrary unknown slugs");

assert.equal(
  duaService.match(/getDatabasePublicationStates\(/g)?.length,
  2,
  "dua list and search fallbacks must both check canonical publication state",
);
const prophetService = readFileSync("src/features/prophets/services/prophets.ts", "utf8");
const companionService = readFileSync("src/features/companions/services/companions.ts", "utf8");
const companionDetail = companionService.slice(companionService.indexOf("export async function getCompanionBySlug"));

const companionDetailPage = readFileSync("src/app/(ar)/companions/[slug]/page.tsx", "utf8");
// Deliberate change: the detail page is prerendered at build from the published
// companion list, so it no longer renders per request. Unknown or newly
// published slugs still render on demand through dynamicParams.
assert.match(companionDetailPage, /export const dynamic = ["']force-static["']/, "companion detail must be prerendered from the published list");
assert.match(companionDetailPage, /export async function generateStaticParams/, "companion detail must enumerate its prerendered slugs");
assert.doesNotMatch(companionDetailPage, /export const revalidate = 3600/, "companion detail must not declare ISR caching while its database reads are no-store");
const companionListPage = readFileSync("src/app/(ar)/companions/page.tsx", "utf8");
// Deliberate change, 2026-12-19. The list used to be force-dynamic because its publication read
// was no-store, and every request was a Worker render plus a table read: a crawler walking this
// site at 400-500 requests a minute turned that into the bulk of the site's 504s. The gate is
// unchanged - the query still filters published=eq.true - but it is now read once a minute and
// served from cache inside that minute. A minute is the longest an entry pulled for being wrong
// can stay visible, which is the trade the publication gate is worth.
assert.doesNotMatch(companionListPage, /export const dynamic = ["']force-dynamic["']/, "companion list must not render on every request: its read is cached for the revalidate window");
assert.match(companionListPage, /export const revalidate = 60;/, "companion list revalidates every minute, not longer: an unpublished entry must disappear within a minute");
assert.doesNotMatch(companionListPage, /export const revalidate = (?!60)/, "no other revalidate window belongs on the companion list");

assert.match(companionService, /async function getDatabaseCompanions\(\): Promise<CompanionSummary\[\] \| null>/, "companion list reads must distinguish an empty result from a failed query");
const companionListRead = companionService.slice(companionService.indexOf("async function getDatabaseCompanions"), companionService.indexOf("async function filterOfflineCompanionsByPublicationState"));
assert.match(companionListRead, /published=eq\.true/, "the companion list read must still filter on publication: the gate is the query, not a later filter");
assert.match(companionListRead, /next: \{ revalidate: 60 \}/, "the companion list read must be cached for the page's own minute, so a burst costs one read rather than one per request");
assert.doesNotMatch(companionListRead, /cache: "no-store"/, "a no-store read here makes the whole route dynamic again, which is the defect this replaced");
assert.match(companionDetail, /cache: "no-store"/, "companion and story detail reads must observe current publication state and deletions");
assert.match(companionService, /async function filterOfflineCompanionsByPublicationState/);
assert.match(companionService, /getDatabasePublicationStates/);
assert.match(companionService, /candidates\.map\(\(candidate\) => candidate\.slug\)/);
assert.match(companionService, /shouldSuppressOfflineFallback\(publicationStates\.get/);
assert.match(companionService, /return filterOfflineCompanionsByPublicationState\(fallback\)/);
assert.match(companionDetail, /if \(isSupabaseConfigured\(\) && hasLocalFallback\)/, "detail fallback must be checked after both empty-success and failed database reads");
assert.doesNotMatch(companionDetail, /databaseLookupFailed/, "a failed primary read must not bypass the authoritative publication-state check");
assert.match(companionDetail, /stories: dbStories/, "a successful empty companion-story query must remain authoritative");
assert.doesNotMatch(companionDetail, /dbStories\.length \? dbStories : localStories/, "deleted companion stories must not be resurrected from a stale offline snapshot");
assert.match(companionDetail, /stories: isSupabaseConfigured\(\) \? \[\] : localStories/, "offline stories may be used only when Supabase is not configured");

assert.match(prophetService, /database !== null/, "successful empty prophet queries must be distinguished from failed queries");
assert.match(prophetService, /!databaseLookupFailed && hasLocalFallback/, "prophet visibility checks must be limited to known fallback slugs");

for (const [path, lookup] of serviceContracts) {
  const source = readFileSync(path, "utf8");
  assert.ok(source.includes(`getDatabasePublicationState(${lookup})`), `${path} must verify explicit database publication state before offline fallback`);
  assert.match(source, /shouldSuppressOfflineFallback\(publicationState\)/, `${path} must suppress fallback for unpublished or unverifiable records`);
}

console.log("Public detail-route publication visibility contracts passed.");
