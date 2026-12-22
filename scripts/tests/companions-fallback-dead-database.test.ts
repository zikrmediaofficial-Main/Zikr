/**
 * The companions section with the database unreachable.
 *
 * Measured on 2026-12-20 with SUPABASE_URL at 127.0.0.1:9: getPublishedCompanions returned 0 rows and
 * getPublishedCompanionsState answered {"companions":[],"unavailable":true} - the section told the
 * reader the biographies were unavailable for the whole restriction, while videos, prophets, battles
 * and hadith served their bundled content from the same dead database. The bundled catalogue was
 * there the whole time; a failed publication-state lookup resolved every slug to "unknown", and
 * "unknown" suppressed the fallback.
 *
 * This asserts the behaviour the restriction depends on, and it asserts it the only way that counts:
 * by pointing every Supabase entry point at a host that does not resolve, then asking the service.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

process.env.SUPABASE_URL = "https://dead-supabase.invalid";
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://dead-supabase.invalid";
process.env.SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "test-service-role-key";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "test-anon-key";

const { getPublishedCompanions, getPublishedCompanionsState, getCompanionBySlug } = await import(
  "../../src/features/companions/services/companions"
);
const { shouldSuppressOfflineFallback } = await import(
  "../../src/lib/data/publication-visibility-contract"
);

// The contract: silence is not a decision.
assert.equal(shouldSuppressOfflineFallback("unreachable"), false, "a failed lookup must not suppress the fallback");
assert.equal(shouldSuppressOfflineFallback("unpublished"), true, "the database saying unpublished still suppresses");
assert.equal(shouldSuppressOfflineFallback("unknown"), true, "an answer without the slug still suppresses");

const listing = await getPublishedCompanionsState();
assert.equal(listing.unavailable, false, "the section is not unavailable when the bundled catalogue can answer");
assert.ok(listing.companions.length > 0, `the listing carries rows with the database dead; got ${listing.companions.length}`);
for (const companion of listing.companions) {
  assert.ok(companion.slug, "every row has a slug");
  assert.ok(companion.name_ar, `${companion.slug} has an Arabic name`);
}

const rows = await getPublishedCompanions();
assert.deepEqual(
  rows.map((row) => row.slug),
  listing.companions.map((row) => row.slug),
  "the listing and the state answer from the same catalogue",
);

const slug = listing.companions[0].slug;
const detail = await getCompanionBySlug(slug);
assert.ok(detail, `the detail route answers for ${slug} with the database dead`);
assert.equal(detail?.slug, slug);

// The story fallback, asserted by behaviour rather than by the shape of the source.
//
// services/companions.ts used to return `stories: isSupabaseConfigured() ? [] : localStories`, and a
// source-text guard in publication-visibility.test.ts pinned exactly that line. The rule was written
// when "configured" and "reachable" were the same thing; they are not, and under the restriction a
// configured-but-unreachable database is the normal state, so that rule emptied every companion page.
// The contract is: a FAILED read falls back to the bundle, a SUCCESSFUL answer stays authoritative.
// This is the first half, measured on a database that does not resolve.
const bundledStories: Array<{ id: string; companion_id: string }> = JSON.parse(
  readFileSync("public/offline-content/v1/companion_stories.json", "utf8"),
);
const withStories = listing.companions.find((row) =>
  bundledStories.some((story) => story.companion_id === row.id),
);
assert.ok(withStories, "the bundled catalogue carries a companion with bundled stories, or this proves nothing");
const detailWithStories = await getCompanionBySlug(withStories.slug);
const expectedStoryIds = bundledStories
  .filter((story) => story.companion_id === withStories.id)
  .map((story) => story.id)
  .sort();
const servedStoryIds = (detailWithStories?.stories ?? []).map((story) => story.id).sort();
assert.deepEqual(
  servedStoryIds,
  expectedStoryIds,
  `${withStories.slug}: a failed story read must serve the bundle, and exactly it`,
);

console.log(
  `companions fallback: ${listing.companions.length} rows with the database unreachable, unavailable=false, detail ${slug} answers, ${withStories.slug} serves ${servedStoryIds.length} bundled stories`,
);
