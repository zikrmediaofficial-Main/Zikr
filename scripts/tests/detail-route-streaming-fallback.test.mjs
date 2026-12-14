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
assert.doesNotMatch(videoPageComponent, /\bnotFound\s*\(/,
  "video detail page component must not throw a late notFound once streaming has started");

for (const [name, source] of [["dua", duaPage]]) {
  assert.doesNotMatch(source, /from ['"]next\/navigation['"]/,
    `${name} detail route must not throw a late Next notFound boundary during streaming`);
  assert.doesNotMatch(source, /\bnotFound\s*\(/,
    `${name} detail route must render an inline not-found state`);
}
assert.match(videoPage, /if \(!video\)\s*\{\s*return\s*\(/,
  "video route must return its inline missing-content state before reading video fields");
assert.match(videoPage, /noindex:\s*true/,
  "video detail pages must remain excluded from indexing");
assert.match(duaPage, /if \(!hasPublicDuaContent\(dua\)\)\s*\{\s*return\s*\(/,
  "dua route must return its inline missing/unapproved-content state before dereferencing the dua");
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
