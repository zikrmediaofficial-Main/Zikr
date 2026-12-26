import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(path, "utf8");
const catalog = read("src/lib/navigation/catalog.ts");
const contentService = read("src/features/site-content/services/site-content.ts");
const sectionsApi = read("src/app/api/admin/sections/route.ts");
const adminSections = read("src/app/(ar)/admin/sections/sections-client.tsx");
const shell = read("src/components/layout/site-shell.tsx");
const navbar = read("src/components/layout/navbar.tsx");
const mobileNav = read("src/components/layout/mobile-nav.tsx");
const footer = read("src/components/layout/footer.tsx");
const home = read("src/app/(ar)/page.tsx");
const directory = read("src/app/(ar)/sections/page.tsx");
const videos = read("src/app/(ar)/videos/page.tsx");
const socialAdmin = read("src/app/(ar)/admin/social/social-client.tsx");

assert.match(catalog, /export function getCatalogItemKey/, "all section controls must use one stable route key");
assert.match(catalog, /id: 'community'/, "the canonical catalog must include community/support paths");
assert.match(contentService, /export async function getSectionVisibility/, "public pages must be able to read saved visibility settings");
assert.match(contentService, /export async function getSectionDisplayOrder/, "public pages must be able to read saved display order");
assert.match(contentService, /defaultOrder/, "legacy settings must fall back to a complete catalog order");

assert.match(sectionsApi, /CATALOG_ITEMS\.map/, "the admin API must derive visibility keys from the canonical catalog");
assert.match(sectionsApi, /normalizeOrder/, "the admin API must validate and normalize order data");
assert.match(sectionsApi, /value: \{ visibility, order \}/, "visibility and order must be persisted together");
assert.match(sectionsApi, /revalidateTag\('site-setting:section_visibility'/, "saving visibility/order must invalidate the public setting cache");
// revalidateTag retires Next's data cache and nothing else. The pages the Worker stored are keyed
// on the D1 version token, so a save that does not bump it leaves the cached directory serving the
// previous navigation until the TTL expires - which is what it did before this change.
assert.match(sectionsApi, /bumpD1CacheVersion/, "a section save must move the D1 page-cache token");
assert.ok(
  sectionsApi.indexOf("value: { visibility, order }") < sectionsApi.indexOf("const cache = await bumpPublicPageCacheVersion()"),
  "the token must move after the settings are stored, not before them",
);
assert.match(sectionsApi, /cacheBumped/, "the save must report whether the page cache was retired");
assert.match(adminSections, /cacheBumped === false/, "the admin screen must say when the save landed but the page cache did not retire");

assert.match(adminSections, /SITE_CATALOG\.flatMap/, "the admin screen must list every canonical section, not a stale subset");
assert.match(adminSections, /moveSection/, "the admin screen must expose ordering controls");
assert.match(adminSections, /JSON\.stringify\(\{ visibility: enabled, order \}\)/, "the admin screen must save visibility and ordering together");

// The shell must still load the saved visibility and order once for shared navigation. It now
// takes them from the one chrome read (getChromeSettings) instead of asking for the
// section_visibility row twice, so the assertion names the read rather than the two helpers.
assert.match(shell, /getChromeSettings/, "the site shell must load the chrome settings once, including section visibility");
assert.match(shell, /sectionVisibilityFrom\(/, "the site shell must derive visibility from the shared setting read");
assert.match(shell, /sectionOrderFrom\(/, "the site shell must derive section order from the shared setting read");
assert.match(shell, /<Navbar[^>]*hiddenHrefs=\{hiddenHrefs\}[^>]*sectionOrder=\{sectionOrder\}/, "desktop and mobile navigation must receive saved settings");
assert.match(shell, /hiddenHrefs=\{hiddenHrefs\} sectionOrder=\{sectionOrder\}/, "the footer must receive saved settings");

assert.match(navbar, /!hidden\.has\(link\.href\)/, "disabled top navigation links must not render");
assert.match(navbar, /getCatalogItemKey/, "desktop ordering must use canonical route keys");
assert.match(mobileNav, /hiddenHrefSet\.has\(item\.href\)/, "disabled links must be removed from the mobile drawer");
assert.match(mobileNav, /sectionOrderIndex/, "mobile drawer links must respect saved order");
assert.match(mobileNav, /visibleBottomLinks/, "disabled routes must also be removed from mobile quick navigation");
assert.match(footer, /visibleSectionLinks/, "footer section links must honor visibility");
assert.match(footer, /visibleToolLinks/, "footer tool links must honor visibility");
assert.match(footer, /sortLinks/, "footer sections/tools must honor saved ordering");

assert.match(home, /visibleGroups = SITE_CATALOG/, "homepage must render the shared catalog");
assert.match(home, /isSectionVisible\(item\.href\)/, "homepage cards must honor visibility");
assert.match(home, /orderIndex/, "homepage cards must honor saved ordering");
assert.match(home, /social-heading/, "homepage must contain social discovery");
assert.match(home, /safeSocialUrl/, "homepage social destinations must validate HTTPS and allowed hosts");

assert.match(directory, /searchParams/, "public section directory must support server-rendered search and filters");
// The directory now takes visibility and order from the one chrome read instead of asking for
// the section_visibility row itself, so the assertion names the read it uses and the filter it
// still applies. The behaviour it guards - disabled sections omitted - is the visibleGroups /
// isSectionVisible filter below, which is unchanged.
assert.match(directory, /getChromeSettings/, "public section directory must take visibility from the shared chrome read");
assert.match(directory, /sectionVisibilityFrom\(/, "public section directory must derive visibility from that read");
assert.match(directory, /visibility\[getCatalogItemKey\(item\.href\)\] !== false/, "public section directory must omit sections the stored visibility hides");
assert.match(directory, /orderIndex\.get\(getCatalogItemKey/, "public section directory must order by the saved order, taken from the shared chrome read");

assert.match(videos, /instagramUrl/, "media hub must read Instagram");
assert.match(videos, /xUrl/, "media hub must read X");
assert.match(videos, /resolveOfficialSocialUrl/, "media hub must validate official social URLs");

// The control room has three faces: the queue and the published list live on the
// publishing face, analytics keeps its own, and linking is the third.
assert.match(socialAdmin, /activeView === "analytics"/, "social admin must retain the separate analytics workspace");
assert.match(socialAdmin, /activeView === "publishing"/, "social admin must retain the publishing workspace");
assert.match(socialAdmin, /activeView === "linking"/, "social admin must retain the account-linking workspace");
assert.match(socialAdmin, /<h2 className="text-lg font-bold text-brand-cream">ملخص الطابور<\/h2>/, "the publishing face must keep the queue summary");
assert.match(socialAdmin, /الفيديوهات المنشورة/, "the publishing face must keep the published-post list");
assert.match(socialAdmin, /videoApproval\?\.approved === true/, "unapproved child videos must remain blocked from publishing");

console.log("Section visibility/order, public navigation, social discovery and admin safeguards contract passed.");
