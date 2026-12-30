#!/usr/bin/env node
/**
 * Write public/_redirects from the mushaf index.
 *
 * The surah reader is retired: every /quran/{surah} link lands on the Mushaf page that opens
 * that surah, and the Worker emits that redirect today from
 * src/app/(ar)/quran/[surah]/page.tsx and its English twin. Measured on 2026-12-12: 100
 * requests to /settings moved the Worker invocation counter by 101, and 100 requests to a
 * redirect the asset layer answers moved it by zero. So a redirect in this file costs nothing
 * at the Worker, and the same 100 requests through the page cost 100 invocations.
 *
 * Generated, never typed. 114 surahs, each with a numeric id and a slug, each with the page it
 * opens, and an English mirror under /en. A hand-typed table is 114 chances at sending a
 * reader to the wrong page, and the page is the one thing a reader would notice.
 *
 * Every rule is an exact path. /quran/{surah}/{ayah} is a real page in both trees and must
 * keep being served, so nothing here may carry a splat or a placeholder.
 *
 * 307, not 308. The status is the only part of this file that is a promise rather than a
 * mapping: a browser keeps a 308 for as long as it likes, and these are exactly the URLs that
 * could become real surah pages again. The edge saving does not depend on the status code, so
 * the honest one is the one that can be changed in a deploy.
 */
import { readFileSync, writeFileSync } from "node:fs";

const BUNDLE = "content/mushaf/bundle.json";
const OUT = "public/_redirects";

const { index } = JSON.parse(readFileSync(BUNDLE, "utf8"));
const surahs = index?.surahs;
if (!Array.isArray(surahs) || surahs.length !== 114) {
  console.error(`::error::${BUNDLE} carries ${surahs?.length ?? 0} surahs, expected 114; refusing to write a partial redirect table`);
  process.exit(1);
}

// Companion aliases. A companion whose database slug differs from the slug the static map
// spells is served twice: the row answers the canonical address, and the offline bundle
// answers the other with an older biography and no stories. The row is canonical, so the
// alias is a 301 here rather than a second page at the Worker.
//
// 301, not 307: unlike the surah addresses these are not expected to become pages again, and
// a permanent redirect is the honest statement about an address that will never be served.
const COMPANION_ALIASES = [
  ["/companions/abu-hurayrah", "/companions/abu-huraira"],
  ["/companions/umar-ibn-al-khattab", "/companions/umar-ibn-khattab"],
  ["/companions/khalid-ibn-al-walid", "/companions/khalid-ibn-walid"],
];

// Retired addresses that were declared in next.config.ts and therefore answered by the Worker.
//
// Measured 2026-12-29: /en/lessons and /en/lessons/fiqh each answered 308 with cfWorker;dur=1 in the
// response timing, which is one invocation per redirect for an address that has no page behind it.
// The comment above those rules already said they "answer as static rules at the edge: no Worker
// invocation, no CPU, no cache entry" - they did not, because a rule in next.config is a rule the
// Worker runs. This list is that sentence made true.
//
// 308, not 301: these are permanent in next.config today and changing the status while moving the
// rule would be two changes in one line. The lessons splat is safe because the English lessons tree
// does not exist - there is no page for /en/lessons/<track> to shadow.
const EDGE_REDIRECTS = [
  ["/en/lessons", "/lessons", 308],
  ["/youtube", "/videos", 308],
  ["/en/youtube", "/en/videos", 308],
];

// Dynamic rules go LAST. Cloudflare's own guidance is "static redirects should appear before
// dynamic redirects", and its parser enforces it the hard way: once it meets a rule with a splat
// or a placeholder, every rule after it counts as dynamic too, against a ceiling of 100. This file
// put /en/lessons/* at line 17, ahead of 456 exact surah rules, and the deploy failed with
// "Maximum number of dynamic _redirects rules limit of 100 exceeded" naming line 117 - the 101st
// rule after the splat. The 459-rule file with no splat deployed fine an hour earlier. Keep every
// splat and placeholder below all the exact paths.
const DYNAMIC_REDIRECTS = [
  ["/en/lessons/*", "/lessons/:splat", 308],
];


// Admin addresses that were deleted as duplicates, answered at the edge instead.
//
// /admin/library, /admin/editorial, /admin/video/qa and the six others were pages whose whole
// body was redirect(): they answered 200, they cost a Worker invocation, and they appeared in the
// route inventory as pages that render nothing. The owner's instruction was to delete the
// duplicate page and keep its address working, which is what this list is: one exact rule per
// retired address, answered before the Worker runs.
//
// 301, not 307: these addresses will not become pages again. The page they named is a tab of a
// page that already exists, and the tab is the canonical address from now on.
const ADMIN_RETIRED = [
  ["/admin/audio/adhan", "/admin/site-audio"],
  ["/admin/editorial", "/admin/content?tab=editorial"],
  ["/admin/kids/analytics", "/admin/analytics?tab=kids"],
  ["/admin/library", "/admin/content?tab=library"],
  ["/admin/omnis/growth", "/admin/analytics?tab=growth"],
  ["/admin/omnis/video-pipeline", "/admin/video"],
  ["/admin/video/clips", "/admin/video/library?tab=clips"],
  ["/admin/video/performance", "/admin/video/quality?tab=performance"],
  ["/admin/video/qa", "/admin/video/quality?tab=checks"],
  ["/admin/video/studio/curated", "/admin/video/library?tab=curated"],
];

const pairs = [...ADMIN_RETIRED.map(([from, to]) => [from, to, 301]), ...EDGE_REDIRECTS];
for (const surah of surahs) {
  if (!Number.isInteger(surah.id) || !Number.isInteger(surah.page) || !surah.slug) {
    console.error(`::error::surah ${JSON.stringify(surah)} is missing an id, a slug or a page; refusing to write a partial redirect table`);
    process.exit(1);
  }
  if (surah.page < 1 || surah.page > 604) {
    console.error(`::error::surah ${surah.id} opens page ${surah.page}, outside the 604 pages of the mushaf`);
    process.exit(1);
  }
  for (const prefix of ["", "/en"]) {
    // The numeric URL and the slug URL both exist in the wild: the sitemap and search results
    // use the number, the reading lists and shared links use the slug.
    pairs.push([`${prefix}/quran/${surah.id}`, `${prefix}/mushaf/${surah.page}`, 307]);
    pairs.push([`${prefix}/quran/${surah.slug}`, `${prefix}/mushaf/${surah.page}`, 307]);
  }
}

for (const [from, to] of COMPANION_ALIASES) {
  pairs.push([from, to, 301]);
}

for (const rule of DYNAMIC_REDIRECTS) {
  pairs.push(rule);
}

const header = `# Generated by scripts/generate-surah-redirects.mjs from content/mushaf/bundle.json
# and the companion alias list in that script.
# Do not edit by hand: run the generator.
#
# Cloudflare evaluates this file at the edge, before the Worker runs. A redirect answered here
# costs no Worker invocation. Measured 2026-12-12: 100 requests to a page route moved the
# invocation counter by 101; 100 requests to a path this file answers moved it by 0.
#
# No rule may shadow a page. /quran/{surah}/{ayah} is a real page in both trees, so the surah
# rules carry no splat and no placeholder. The one splat is /en/lessons/*, where the English tree
# has no pages at all: every address under it is a redirect and nothing can be shadowed.
#
# The companion rules are 301: one address per companion, and the alias is an address the
# database does not have. The retired admin rules come first and are 301 for the same reason: the
# page they named is gone for good, and a tab of another page is its canonical address now. The edge
# rules are 308, matching the next.config entries they replace, so a browser keeps its method and a
# crawler keeps its signal.
#
# ORDER MATTERS TO CLOUDFLARE, NOT JUST TO MATCHING. A rule with a splat or a placeholder makes
# every rule after it count as dynamic, and a file may hold 100 of those. So every dynamic rule is
# emitted last, after all 456 exact surah paths and the companion aliases. Adding one at the top
# fails the deploy with "Maximum number of dynamic _redirects rules limit of 100 exceeded" and a
# line number hundreds of lines below the rule that caused it.
`;

writeFileSync(
  OUT,
  `${header}${pairs.map(([from, to, status]) => `${from} ${to} ${status}`).join("\n")}\n`,
  "utf8",
);
console.log(
  `wrote ${pairs.length} pairs to ${OUT}: ${ADMIN_RETIRED.length} retired admin addresses, ${EDGE_REDIRECTS.length} edge redirects, ${surahs.length * 4} surah addresses, ${COMPANION_ALIASES.length} companion aliases and ${DYNAMIC_REDIRECTS.length} dynamic rule(s) last`,
);
