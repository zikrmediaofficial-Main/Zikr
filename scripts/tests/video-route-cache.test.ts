import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const routePath = new URL("../../src/app/(ar)/videos/[slug]/page.tsx", import.meta.url);
const source = readFileSync(routePath, "utf8");

assert.match(source, /import \{ cache \} from ['"]react['"]/);
assert.match(source, /const loadVideo = cache\(\(slug: string\) => getVideoBySlug\(slug\)\);/);
// The read goes through readVideo, which is the boundary that turns the service's honest
// ServiceError into the unavailable card instead of letting it render the 500 page. loadVideo stays
// the cached reader underneath, and every call site - metadata, the page, and the English title the
// mirror asks for - goes through the boundary, or one of them can throw its way back to a 500.
// This was pinned at exactly 2 call sites while there were two. The property is what the pin was
// for, so it is asserted directly: a third call site that skipped the boundary would still fail.
assert.ok((source.match(/await readVideo\(slug\)/g) ?? []).length >= 2, "every call site reads through the boundary");
assert.equal((source.match(/await loadVideo\(slug\)/g) ?? []).length, 1, "the boundary is the only direct reader of the cached loader");
assert.match(source, /const readVideo = |async function readVideo\(/, "the boundary exists");
assert.match(source, /await loadVideo\(slug\)/, "the boundary still reads through the cached loader");
// The page may prerender its published slugs - that is what makes an unknown film answer 404
// instead of a 200 shell. What it may not do is build that list from the unbounded catalogue, or
// freeze a fallback into the output when the read failed at build time. The old blanket ban on
// generateStaticParams was written when the only way to get one was getVideos(), so it forbade the
// fix along with the mistake; these three assertions keep the reason and drop the ban.
assert.doesNotMatch(source, /await getVideos\(/, "the params must not come from the unbounded catalogue");
assert.match(source, /getPublishedVideoSlugs/, "the params come from the published-slug reader");
assert.match(source, /skipPrerenderWhenReadFailed/, "a read that failed at build yields no params rather than a frozen fallback");
console.log("✅ Video detail route cache/build contract passed");
