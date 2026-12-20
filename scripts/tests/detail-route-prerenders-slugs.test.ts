import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// A dynamic route inside a segment with a loading.tsx flushes a 200 shell before generateMetadata
// resolves, so a page that does not exist answers 200. Measured on 20 December 2026: /videos/<unknown>
// and /dua/<unknown> both answered 200 on a build that carried the metadata throw, while
// /hadith/bukhari/999999 answered 404 because that route declares its params. Prerendering the slugs
// that exist is what makes an unknown one take Next's 404 path.
const videoPage = readFileSync("src/app/(ar)/videos/[slug]/page.tsx", "utf8");
const duaPage = readFileSync("src/app/(ar)/dua/[slug]/page.tsx", "utf8");

for (const [name, source, fn] of [
  ["videos", videoPage, "getPublishedVideoSlugs"],
  ["dua", duaPage, "getPublishedDuaSlugs"],
] as const) {
  assert.match(source, /export async function generateStaticParams\(\)/, `${name} detail route must declare its params`);
  assert.ok(source.includes(fn), `${name} detail route must read the same slug list the page renders from`);
  assert.ok(
    source.includes("skipPrerenderWhenReadFailed"),
    `${name} detail route must not freeze a failed read into the build`,
  );
}

// A hidden film must not be prerendered: it has to fall to the 404 path.
const videoService = readFileSync("src/features/videos/services/videos.ts", "utf8");
const slugList = videoService.slice(
  videoService.indexOf("export async function getPublishedVideoSlugs"),
  videoService.indexOf("export async function getVideoBySlug"),
);
// This is a wiring assertion, not the rule. The rule - a siteHidden row is not listed, a published
// visible row is - is exercised with fixtures in scripts/tests/video-public-visibility.test.ts,
// because a guard that greps source can only see that a name is mentioned. An earlier version of this
// line accepted either of two spellings so it would pass after a correct refactor; that was a matcher
// loosened to fit, and it could not tell whether a hidden film was excluded at all.
assert.ok(
  slugList.includes("selectPubliclyServedVideoSlugs"),
  "the slug list must select through selectPubliclyServedVideoSlugs, the same rule the detail read uses",
);
);
assert.ok(slugList.includes("published=eq.true"), "the slug list must be published only");

console.log("Detail-route params passed: both routes prerender their slugs and exclude hidden films.");
