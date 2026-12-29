import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripComments } from "../lib/source-code.mjs";
import {
  filterIndexableSitemapRoutes,
  getSitemapShard,
  getSitemapShardCountForEntryCount,
  SITEMAP_PAGE_SIZE,
} from "../../src/lib/seo/sitemap-shards";
import { isNoindexPath, siteConfig } from "../../src/lib/site";

assert.equal(SITEMAP_PAGE_SIZE, 45_000);
assert.equal(getSitemapShardCountForEntryCount(0), 1);
assert.equal(getSitemapShardCountForEntryCount(45_000), 1);
assert.equal(getSitemapShardCountForEntryCount(45_001), 2);
assert.equal(getSitemapShardCountForEntryCount(50_000), 2);
assert.equal(getSitemapShardCountForEntryCount(90_001), 3);
assert.throws(() => getSitemapShardCountForEntryCount(-1), /non-negative safe integer/);
assert.throws(() => getSitemapShardCountForEntryCount(1.5), /non-negative safe integer/);

const entries = Array.from({ length: 90_001 }, (_, index) => "https://example.test/" + index);
assert.equal(getSitemapShard(entries, 0).length, 45_000);
assert.equal(getSitemapShard(entries, 1).length, 45_000);
assert.deepEqual(getSitemapShard(entries, 2), entries.slice(90_000));
assert.deepEqual(getSitemapShard(entries, 3), []);
assert.deepEqual(getSitemapShard(entries, -1), []);

const noindexBase = siteConfig.url;
const sitemapCandidates = [
  { url: noindexBase + "/admin/users" },
  { url: noindexBase + "/api/kids/content" },
  { url: noindexBase + "/auth/callback" },
  { url: noindexBase + "/kids/puzzle" },
  { url: noindexBase + "/kids/games/level-1" },
  { url: noindexBase + "/kids/adventures" },
  { url: noindexBase + "/stories/approved" },
  { url: "https://external.invalid/untrusted" },
];
assert.deepEqual(
  filterIndexableSitemapRoutes(sitemapCandidates, siteConfig.url, isNoindexPath).map((entry) => entry.url),
  [noindexBase + "/kids/adventures", noindexBase + "/stories/approved"],
  "sitemap filtering must apply the shared noindex policy to static and dynamic routes and reject external origins",
);


// The entries are built in lib/seo/sitemap-entries and served by the route; these assertions are about
// what the builder does, not about which file holds it. Both are read so the guard follows the code
// when it moves between them, as it did on 19 December when the sitemap bake gave the builder a second
// caller. The last assertion below is about the route itself and still fails if the route loses it.
const sitemapSource = [stripComments(readFileSync("src/lib/seo/sitemap-entries.ts", "utf8")), stripComments(readFileSync("src/app/sitemap.ts", "utf8"))].join("\n");
const shardRouteSource = stripComments(readFileSync("src/app/sitemap-content/[id]/route.ts", "utf8"));
const indexRouteSource = stripComments(readFileSync("src/app/(ar)/sitemap-index.xml/route.ts", "utf8"));
assert.match(sitemapSource, /filterIndexableSitemapRoutes\([\s\S]*uniqueRoutes\(\[\.\.\.staticRoutes, \.\.\.dynamicRoutes\]\)/);
assert.match(sitemapSource, /item\.type === ["']story["'][\s\S]*item\.metadata\?\.age_appropriate === true/);
assert.match(sitemapSource, /getSitemapShardCountForEntryCount\(entries\.length\)/);
assert.match(sitemapSource, /getSitemapShard\(await getSitemapEntries\(\), 0\)/);
assert.doesNotMatch(sitemapSource, /SITEMAP_URL_LIMIT|slice\(0,\s*50_000\)/);
assert.match(shardRouteSource, /getSitemapShard\(allEntries, id\)/);
assert.doesNotMatch(shardRouteSource, /SITEMAP_PAGE_SIZE\s*=/);
assert.match(indexRouteSource, /getSitemapShardCountForEntryCount\(entries\.length\)/);
assert.match(indexRouteSource, /sitemap-content\/\$\{id\}\.xml/);
const storiesServiceSource = stripComments(readFileSync("src/features/stories/services/stories.ts", "utf8"));
assert.match(storiesServiceSource, /new Map<number, \{ data: Story\[\]; timestamp: number \}>/);
assert.match(storiesServiceSource, /cachedStories\.get\(safeLimit\)/);
assert.match(storiesServiceSource, /Math\.min\(1000, Math\.floor\(limit\) \|\| 1\)/);
assert.match(storiesServiceSource, /limit=\$\{safeLimit\}/);
const articleServiceSource = stripComments(readFileSync("src/features/articles/services/articles.ts", "utf8"));
assert.match(articleServiceSource, /Math\.min\(1000, Math\.trunc\(limit\)\)/);
const duaServiceSource = stripComments(readFileSync("src/features/dua/services/dua.ts", "utf8"));
assert.match(duaServiceSource, /Math\.min\(1000, Math\.trunc\(limit\)\)/);
const libraryServiceSource = stripComments(readFileSync("src/features/content-library/services/content-library.ts", "utf8"));
assert.match(libraryServiceSource, /Math\.min\(1000, Math\.trunc\(limit\)\)/);
const scholarsServiceSource = stripComments(readFileSync("src/features/scholars/services/scholars.ts", "utf8"));
assert.match(scholarsServiceSource, /&limit=1000&order=created_at\.desc/);
assert.match(sitemapSource, /getStories\(1000\)/);
const storyDetailLookup = storiesServiceSource.slice(storiesServiceSource.indexOf("export async function getStoryBySlug"));
assert.match(storyDetailLookup, /getStories\(1000\)/, "story detail lookup must cover every story admitted to the sitemap catalogue");
assert.match(sitemapSource, /getDuas\(undefined, 1000, ["']ar["']\)/);
assert.match(sitemapSource, /getPublicContentLibrary\(1000\)/);
assert.match(sitemapSource, /getArticles\(undefined, 1000, ["']ar["']\)/);

const llmsSource = stripComments(readFileSync("src/app/(ar)/llms.txt/route.ts", "utf8"));
assert.match(llmsSource, /siteConfig\.url\.replace/);
assert.match(llmsSource, /Public sitemap index: \$\{SITE_URL\}\/sitemap-index\.xml/);
assert.doesNotMatch(llmsSource, /Public sitemap: \$\{SITE_URL\}\/sitemap\.xml/);
assert.doesNotMatch(llmsSource, /https:\/\/zikrmediaofficial\.vercel\.app/);

const robotsSource = stripComments(readFileSync("src/app/robots.ts", "utf8"));
assert.ok(
  robotsSource.includes('sitemap: `${baseUrl}/sitemap-index.xml`'),
  "robots.txt must advertise the sitemap index so every generated shard is discoverable",
);
assert.ok(
  !robotsSource.includes('sitemap: `${baseUrl}/sitemap.xml`'),
  "robots.txt must not advertise only the first URL shard as the complete sitemap",
);
const adminSeoSource = stripComments(readFileSync("src/app/(ar)/admin/seo/page.tsx", "utf8"));
assert.ok(
  adminSeoSource.includes('href="/sitemap-index.xml"'),
  "the admin SEO surface must link to the complete sitemap index, not only shard zero",
);
assert.doesNotMatch(
  adminSeoSource,
  /href="\/sitemap\.xml"/,
  "the admin SEO surface must not advertise the first sitemap shard as the complete index",
);


const libraryAdminSource = stripComments(readFileSync("src/features/admin/components/content-library-panel.tsx", "utf8"));
const kidsAdminActionsSource = stripComments(readFileSync("src/app/(ar)/admin/kids/actions.ts", "utf8"));
const managedContentActionsSource = stripComments(readFileSync("src/app/(ar)/admin/content-actions.ts", "utf8"));
assert.doesNotMatch(sitemapSource, /let sitemapCache/, "sitemap entries must not be held in a per-instance cache that ignores content mutations");
assert.match(sitemapSource, /getHadithBooks\(["']ar["']\)/, "sitemap generation must not depend on the requesting user locale");
assert.match(sitemapSource, /getDuas\(undefined, 1000, ["']ar["']\)/, "sitemap generation must use a deterministic locale");
assert.equal((libraryServiceSource.match(/tags: \["public-content-library"\]/g) || []).length, 2, "both public library reads must be invalidatable after moderation");
assert.match(libraryAdminSource, /updateTag\(["']public-content-library["']\)/, "library mutations must invalidate cached public library reads");
for (const [name, source] of [["library", libraryAdminSource], ["Kids", kidsAdminActionsSource], ["managed content", managedContentActionsSource]]) {
  assert.match(source, /revalidatePath\(["']\/sitemap\.xml["']\)/, name + " mutations must revalidate the sitemap route");
  assert.match(source, /revalidatePath\(["']\/sitemap-index\.xml["']\)/, name + " mutations must revalidate the sitemap index");
  assert.match(source, /revalidatePath\(["']\/sitemap-content\/\[id\]["'],\s*["']page["']\)/, name + " mutations must revalidate sitemap shards");
}
// A route move must not quietly make a public page unindexable through its new parent.
// /tawasheeh is blocked as a section; /tawasheeh/poetry is a public editorial page and must
// stay indexable, and the sitemap must list it.
assert.equal(isNoindexPath("/tawasheeh"), true, "the tawasheeh section itself stays noindex");
assert.equal(isNoindexPath("/tawasheeh/poetry"), false, "the poetry page under it must stay indexable");
assert.equal(isNoindexPath("/wird"), true, "wird stays noindex");
assert.equal(isNoindexPath("/wird/plan"), true, "an auth-gated plan page under wird stays noindex");

console.log("Sitemap shard sizing, indexing, locale determinism, and content invalidation contracts passed.");
