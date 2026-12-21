import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripComments } from "../lib/source-code.mjs";

const home = stripComments(readFileSync("src/app/(ar)/page.tsx", "utf8"));
const featuredVideos = stripComments(readFileSync("src/features/home/components/featured-videos.tsx", "utf8"));
const homeVideosApi = stripComments(readFileSync("src/app/api/home-videos/route.ts", "utf8"));
const catalog = stripComments(readFileSync("src/lib/navigation/catalog.ts", "utf8"));
const sections = stripComments(readFileSync("src/app/(ar)/sections/page.tsx", "utf8"));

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
assert.match(stripComments(readFileSync("src/lib/i18n/messages.ts", "utf8")), /"page\.page\.explore-all-sections": \{ ar: "استكشف كل أقسام ذِكر"/, "the hero route copy must stay in the catalogue");
assert.match(home, /getSectionVisibility/, "Home must consume the persisted administrator visibility settings");
assert.match(home, /getSectionDisplayOrder/, "Home must consume the persisted administrator section order");
// The hero carries the approved companion pose; the branded illustration is no
// longer the hero's only visual.
assert.match(home, /layl\/layl-companion-full-1024\.png/, "The hero must render the approved full-body companion pose, feet on the band edge");
assert.match(home, /layl\/layl-companion-full-512\.png/, "The phone band must use the 512 export, since it renders under 320px");
// He is the companion: tapping him opens the companion chat.
assert.match(home, /href="\/spiritual-ai"[\s\S]{0,400}?data-hero-avatar-slot/, "The companion figure must link to the companion chat");
assert.match(home, /aria-label=\{isEnglish \? .Open the companion chat with Layl/, "The companion link must say what it opens");
assert.match(home, /h-auto w-full max-w-\[320px\]/, "The phone band sets width only so the 1:1 layer is never cropped");
assert.match(home, /absolute bottom-\[-22px\] left-1\/2 h-\[560px\] w-\[560px\] max-w-none/, "The desktop figure is sized once and dropped 22px so the soles land on the band edge");
assert.match(home, /pointer-events-none absolute bottom-/, "Only the figure's body is clickable, never the clear canvas around it");
assert.match(home, /w-\[175px\]/, "The companion link is the figure's own width, so it sits beside the copy");
assert.match(home, /grid w-full min-w-0 max-w-6xl grid-cols-1/, "The mobile hero must use one bounded, shrinkable grid column");
assert.match(home, /w-full min-w-0 text-center lg:text-right/, "Hero copy must shrink within the mobile viewport");
assert.match(home, /flex w-full min-w-0 flex-col items-stretch/, "Hero actions must stack and fit narrow screens");
assert.match(home, /lg:grid-cols-\[minmax\(0,[\d.]+fr\)_minmax\(0,[\d.]+fr\)\]/, "Home hero must use a bounded two-column text and figure layout");
assert.match(home, /max-w-\[320px\] max-w-\[320px\]|mx-auto flex w-full max-w-\[320px\]/, "The figure column must not exceed the available mobile width");
// The hero frame is the avatar slot: the section portrait drops into it when the
// placement spec lands, and the branded illustration fills it until then.
assert.match(home, /data-hero-avatar-slot/, "The hero must expose a portrait slot so the avatar can replace the art without a redesign");
assert.match(home, /data-section-pose-slot/, "Section headers must expose a pose slot so a section portrait drops in without moving the layout");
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
// The directory reads visibility and order from the one chrome row the shell already fetched,
// so the assertions name the page's own derivation and its own filter rather than an older helper.
assert.match(sections, /sectionVisibilityFrom\(chrome\.section_visibility/, "The section directory must honor administrator visibility");
assert.match(sections, /visibility\[getCatalogItemKey\(item\.href\)\] !== false/, "The section directory must exclude the sections an administrator hid");
assert.match(sections, /sectionOrderFrom\(chrome\.section_visibility/, "The section directory must honor administrator ordering");
assert.match(sections, /orderIndex\.get\(getCatalogItemKey/, "The section directory must apply the administrator order to what it renders");
assert.match(sections, /searchParams/, "The section directory must support URL-based search and filters");

const knowGroup = catalog.slice(catalog.indexOf("id: 'know'"), catalog.indexOf("id: 'listen'"));
assert.ok(knowGroup.indexOf("href: '/stories'") < knowGroup.indexOf("href: '/scholars'"),
  "stories must appear before scholars in the know section");

// --- the restructured order, and the two defects the restructure had to fix ---
const homeInteractive = stripComments(readFileSync("src/features/home/components/home-interactive.tsx", "utf8"));
const androidCard = stripComments(readFileSync("src/components/platform/android-release-card.tsx", "utf8"));

const blockOrder = [
  'aria-label={t(locale, "page.page.home-page")}', // hero
  'id="today-heading"',
  'id="quick-start-heading"',
  'id="guided-heading"',
  'id="editorial-heading"',
  'id="seasons-heading"',
  'id="destinations-heading"',
  'id="tools-heading"',
  'id="social-heading"',
  '<AndroidReleaseCard variant="strip" />',
];
let cursor = -1;
for (const marker of blockOrder) {
  const at = home.indexOf(marker);
  assert.ok(at > cursor, `home blocks must keep the approved order; ${marker} is out of place`);
  cursor = at;
}

// One app touchpoint: the release panel used to sit second on the page, 707px of
// signing notes above every piece of content.
assert.equal((home.match(/<AndroidReleaseCard /g) || []).length, 1, "the home page carries exactly one app block");
assert.match(androidCard, /variant === "strip"/, "the home app block must be the compact strip");

// The eight-card link wall is gone; the deep pages it held live in the section
// cards and in the twelve destinations instead.
assert.ok(!home.includes("CARD_TONE_CLASSES"), "the home page must not rebuild the grouped link wall");
assert.match(home, /const DESTINATION_HREFS = \[/, "the home page must keep its deep destinations");
const destinationCount = (home.match(/^  '\/[a-z/-]+',$/gm) || []).length;
assert.ok(destinationCount >= 12, `the destination list must keep at least twelve entries (found ${destinationCount})`);

// A first visit must not meet six dashes, and it must not meet a wrong city either.
// Owner decision, 2026-12-12: a prayer-times site that silently shows a first-time reader
// a default city is showing them wrong prayer times. The panel asks for the reader's
// location instead of inventing one, so there is no default city to fall back to.
assert.ok(
  !homeInteractive.includes("DEFAULT_PRAYER_LOCATION"),
  "prayer times must not fall back to a default city",
);
assert.ok(
  !/usingDefault|loadDefaultCity/.test(homeInteractive),
  "the default-city label and loader must stay gone",
);
assert.match(
  homeInteractive,
  /if \(!found && !disposed\) chooseCurrentLocation\(\)/,
  "the panel must ask for the reader's location when nothing is saved",
);

// A video card must carry a real image, and the route must always hand one over.
// It is next/image with `unoptimized`, not a raw tag: pnpm adsense:check fails the
// gate on any raw img element in application code, and the poster's host comes from
// the video record, so the optimiser is not asked to fetch it.
assert.match(featuredVideos, /<Image[\s\S]{0,200}?unoptimized/, "the video shelf must render a real image element, unoptimised");
assert.match(homeVideosApi, /usableThumbnail\(video\)/, "the home video route must resolve a usable poster");

// The personal layer is the client's job on a prerendered page: the greeting
// comes from the clock, the reading card from the mushaf's own stored position,
// and the wird card from the wird hook. It must not add a second data path.
const personal = stripComments(readFileSync("src/features/home/components/home-personal.tsx", "utf8"));
assert.match(home, /<HomePersonal /, "Home must render the personal layer");
assert.match(personal, /from '@\/features\/quran\/services\/reading-position'/, "the personal layer reads the mushaf's own position, not a copy");
assert.match(personal, /useQuranWird/, "the personal layer reuses the wird hook rather than its own progress");
assert.doesNotMatch(personal, /localStorage/, "the personal layer must not read storage directly");
assert.doesNotMatch(personal, /fetch\(|supabase/, "the personal layer must not add a request to the most visited page");

console.log("Homepage section visibility and discovery contract passed.");
