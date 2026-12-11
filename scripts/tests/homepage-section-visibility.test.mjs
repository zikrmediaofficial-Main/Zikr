import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const home = readFileSync("src/app/(ar)/page.tsx", "utf8");
const featuredVideos = readFileSync("src/features/home/components/featured-videos.tsx", "utf8");
const homeVideosApi = readFileSync("src/app/api/home-videos/route.ts", "utf8");
const catalog = readFileSync("src/lib/navigation/catalog.ts", "utf8");
const sections = readFileSync("src/app/(ar)/sections/page.tsx", "utf8");

assert.match(home, /const visibleGroups = SITE_CATALOG/, "Home must render the canonical catalogue");
assert.match(homeVideosApi, /getVideos\(undefined, 4\)/, "Home must surface recent published videos from the canonical video service");
assert.match(home, /<FeaturedVideos /, "Home must render the featured video shelf");
assert.match(homeVideosApi, /force-dynamic/, "The home video list must stay uncached so Kids publication changes apply at once");
assert.match(home, /showFeaturedVideos[\s\S]*?isSectionVisible\('\/videos'\)/, "Featured videos must obey section visibility and homepage settings");
assert.match(featuredVideos, /featured-videos-heading/, "Home must include a dedicated published video shelf");
// The hero copy now lives in the bilingual catalogue: the page must use the key
// and the catalogue must carry the Arabic, so the route stays and the string is
// translated rather than deleted.
assert.match(home, /t\(locale, "page\.page\.explore-all-sections"\)/, "Hero must include a clear route to section discovery");
assert.match(readFileSync("src/lib/i18n/messages.ts", "utf8"), /"page\.page\.explore-all-sections": \{ ar: "استكشف كل أقسام ذِكر"/, "the hero route copy must stay in the catalogue");
assert.match(home, /getSectionVisibility/, "Home must consume the persisted administrator visibility settings");
assert.match(home, /getSectionDisplayOrder/, "Home must consume the persisted administrator section order");
assert.match(home, /HomeHeroArt/, "Home hero must include its branded illustration (inlined SVG component)");
assert.match(home, /grid w-full min-w-0 max-w-6xl grid-cols-1/, "The mobile hero must use one bounded, shrinkable grid column");
assert.match(home, /w-full min-w-0 text-center lg:text-right/, "Hero copy must shrink within the mobile viewport");
assert.match(home, /flex w-full min-w-0 flex-col items-stretch/, "Hero actions must stack and fit narrow screens");
assert.match(home, /aspect-\[9\/10\]/, "Hero artwork frame must match the SVG source aspect ratio");
assert.match(home, /relative mx-auto w-full min-w-0 max-w-\[320px\]/, "Hero artwork wrapper must not exceed the available mobile width");
assert.match(home, /lg:grid-cols-\[minmax\(0,1\.08fr\)_minmax\(300px,0\.92fr\)\]/, "Home hero must use a responsive text and image layout");
// The frame's shadow is themed: it followed the dark palette, then the light one.
assert.match(home, /shadow-\[0_28px_90px_rgba\([^\]]+\)\]/, "Home hero illustration must have a dedicated visual frame");
// The plan's home order replaced the old quick-action strip with the daily-tools
// and guided-path card groups, so the assertion follows the groups that exist now.
assert.match(home, /bySectionOrder\(DAILY_TOOLS\.filter/, "Daily tools must follow the administrator display order");
assert.match(home, /bySectionOrder\(GUIDED_PATHS\.filter/, "Guided paths must follow the administrator display order");
assert.match(home, /isSectionVisible\(item\.href\)/, "Home category previews must exclude hidden sections");
assert.match(home, /showPrayerTimes !== false && isSectionVisible\('\/prayer-times'\)/, "Prayer times must respect both homepage settings and section visibility");
assert.match(home, /social-heading/, "Home must provide an official social-channel discovery section");
assert.match(home, /safeSocialUrl/, "Homepage external social links must be HTTPS and host-validated");
assert.match(home, /group\.items\s*\.filter/, "Home must only render enabled catalogue routes");
assert.match(home, /group\.items\.slice\(0,\s*3\)/, "Home must keep each group preview compact and link to the full directory");
// The restructure replaced the old 9 groups with seven sections; about, contact and
// faq now live in the footer rather than the catalogue.
const sectionIds = [...catalog.matchAll(/^    id: '([a-z]+)',/gm)].map((m) => m[1]);
assert.deepEqual(
  sectionIds,
  ['read', 'remember', 'worship', 'know', 'listen', 'kids', 'mine'],
  'the catalogue must keep the seven sections in their approved order',
);
assert.match(sections, /getSectionVisibility/, "The section directory must honor administrator visibility");
assert.match(sections, /getSectionDisplayOrder/, "The section directory must honor administrator ordering");
assert.match(sections, /searchParams/, "The section directory must support URL-based search and filters");

const knowGroup = catalog.slice(catalog.indexOf("id: 'know'"), catalog.indexOf("id: 'listen'"));
assert.ok(knowGroup.indexOf("href: '/stories'") < knowGroup.indexOf("href: '/scholars'"),
  "stories must appear before scholars in the know section");

console.log("Homepage section visibility and discovery contract passed.");
