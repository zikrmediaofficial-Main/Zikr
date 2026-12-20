import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const videoPage = readFileSync("src/app/(ar)/videos/[slug]/page.tsx", "utf8");
const duaPage = readFileSync("src/app/(ar)/dua/[slug]/page.tsx", "utf8");
const videoService = readFileSync("src/features/videos/services/videos.ts", "utf8");

// The property is "no notFound throw after the response starts streaming", not "this file
// never mentions notFound". The video route answers 404 by throwing from generateMetadata,
// which resolves before streaming begins; the page component keeps the inline state so a
// throw can never land mid-stream. Check the page component, not the file's imports.
const videoPageComponentAt = videoPage.indexOf("export default async function");
assert.ok(videoPageComponentAt > 0, "video detail page must keep a page component");
const videoMetadata = videoPage.slice(0, videoPageComponentAt);
const videoPageComponent = videoPage.slice(videoPageComponentAt);
assert.match(videoMetadata, /if \(!video\)\s*\{\s*(?:\/\/[^\n]*\n\s*)*notFound\(\)/,
  "video detail must decide its 404 in generateMetadata, before the response starts streaming");
// Measured on 20 December 2026: the metadata-only throw did not set the status. A slug that does
// not exist at all answered 200 with the inline card, and so did ten films hidden by
// metadata.siteHidden - while /hadith, /companions and /prophets, whose pages throw for themselves,
// answered 404. Ten soft 404s are ten thin pages for a crawler to index. So the component throws
// too, in its first guard, before it produces any output: the property this test protects is "no
// notFound after the response starts streaming", and a throw in the opening guard is not late.
assert.match(videoPageComponent, /if \(!video\) \{\s*(?:\/\/[^\n]*\n\s*)*notFound\(\);/,
  "video detail page must throw its 404 in the opening guard, before any output");
assert.equal((videoPageComponent.match(/notFound\(\);/g) || []).length, 1,
  "the component must throw once, in that guard, and nowhere later");

// The dua route was the second soft 404: it answered 200 with an inline card and a noindex hint,
// which a crawler reads as a real page. It now throws in both the metadata phase and its opening
// guard, the same way the video route does.
const duaComponentAt = duaPage.indexOf("export default async function");
assert.ok(duaComponentAt > 0, "dua detail page must keep a page component");
const duaMetadata = duaPage.slice(0, duaComponentAt);
const duaComponent = duaPage.slice(duaComponentAt);
assert.match(duaMetadata, /if \(!hasPublicDuaContent\(dua\)\) notFound\(\);/,
  "dua detail must decide its 404 in generateMetadata, before the response starts streaming");
assert.match(duaComponent, /if \(!hasPublicDuaContent\(dua\)\) \{\s*notFound\(\);\s*\}/,
  "dua detail page must throw its 404 in the opening guard, before any output");
assert.equal((duaComponent.match(/notFound\(\);/g) || []).length, 1,
  "the dua component must throw once, in that guard, and nowhere later");
// The inline missing-content state is gone: it was what made a missing page answer 200. The
// guard above now asserts the throw that replaced it.
assert.doesNotMatch(videoPage, /الفيديو غير موجود/,
  "the inline missing-content card must not come back - it answered 200 to crawlers");
assert.match(videoPage, /noindex:\s*true/,
  "video detail pages must remain excluded from indexing");
assert.doesNotMatch(duaPage, /if \(!hasPublicDuaContent\(dua\)\)\s*\{\s*return\s*\(/,
  "the dua inline missing-content state must not come back - it answered 200 to crawlers");
assert.match(duaPage, /noindex:\s*!hasPublicDuaContent\(dua\)/,
  "missing or unapproved dua details must remain noindex");
const videoBySlug = videoService.slice(
  videoService.indexOf("export async function getVideoBySlug"),
  videoService.indexOf("function hasPassedKidsVideoQa"),
);
// The number moved from 8000 to 5000 when the request path took the 5s budget; the two
// properties did not. `no-store` is what makes the read fresh after moderation, and the retry is
// what stops a transient failure becoming an error page on a detail route. Neither of those is
// about Worker budget, so neither moved: worst case is 10 seconds inside one invocation instead
// of 16, and a stale read after a moderation change still cannot be served from a cache.
assert.match(videoBySlug, /timeoutMs:\s*5000,\s*retries:\s*1,\s*cache:\s*["']no-store["']/,
  "video-by-slug Supabase lookup must bypass stale caches after moderation with a bounded timeout and one retry");
assert.doesNotMatch(videoBySlug, /next:\s*\{\s*revalidate:/,
  "video-by-slug lookup must not retain a positive Next data-cache lifetime after moderation");

console.log("✅ Dynamic content detail routes render missing-content states without late streaming notFound throws");
