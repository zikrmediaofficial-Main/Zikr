import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const routePath = new URL("../../src/app/(ar)/videos/[slug]/page.tsx", import.meta.url);
const source = readFileSync(routePath, "utf8");

assert.match(source, /import \{ cache \} from ['"]react['"]/);
assert.match(source, /const loadVideo = cache\(\(slug: string\) => getVideoBySlug\(slug\)\);/);
assert.equal((source.match(/await loadVideo\(slug\)/g) ?? []).length, 2);
// The page may prerender its published slugs - that is what makes an unknown film answer 404
// instead of a 200 shell. What it may not do is build that list from the unbounded catalogue, or
// freeze a fallback into the output when the read failed at build time. The old blanket ban on
// generateStaticParams was written when the only way to get one was getVideos(), so it forbade the
// fix along with the mistake; these three assertions keep the reason and drop the ban.
assert.doesNotMatch(source, /await getVideos\(/, "the params must not come from the unbounded catalogue");
assert.match(source, /getPublishedVideoSlugs/, "the params come from the published-slug reader");
assert.match(source, /skipPrerenderWhenReadFailed/, "a read that failed at build yields no params rather than a frozen fallback");
console.log("✅ Video detail route cache/build contract passed");
