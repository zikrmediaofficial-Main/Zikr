import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const service = readFileSync(resolve(process.cwd(), "src/features/videos/services/video-automation.ts"), "utf8");
const start = service.indexOf("export function generateYoutubeMetadata");
assert.ok(start >= 0, "generateYoutubeMetadata must exist");
const fn = service.slice(start, service.indexOf("export function generateFacebookMetadata", start));

assert.ok(
  fn.includes("fitTitle(subject ? (hookSuppressed ? subject : `${subject} | ${hook}`) : hook, 100)"),
  "the subject must lead the title so the searched phrase stays visible",
);
assert.ok(
  fn.includes("const hookSuppressed = content.titleHook === false"),
  "a row whose title is complete on its own must be able to opt out of the hook",
);
assert.ok(
  !fn.includes("fitTitle(`${pickTitleHook(request.category, request.id)} | ${request.title}`, 100)"),
  "a generic hook must not lead the title",
);
assert.ok(fn.includes("seo.hashtags.slice(0, 3)"), "only the three hashtags YouTube shows belong in the description");
assert.ok(fn.includes("const searchLine"), "the description must open with a searchable subject line");
assert.ok(
  fn.indexOf("searchLine,") < fn.indexOf("sourceSocialCaption(request)"),
  "the search line must come before the social caption",
);
console.log("YouTube search metadata contracts passed.");
