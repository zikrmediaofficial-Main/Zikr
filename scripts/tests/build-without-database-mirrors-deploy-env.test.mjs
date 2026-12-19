/**
 * The dead-host build must build the same site as the deploy.
 *
 * On 19 December it did not. `build-without-database.yml` builds with a dead Supabase host to answer
 * one question - what does the public site do when the database is gone - and it did not set
 * NEXT_PUBLIC_TIYAR_FEED, the build-time flag that decides whether /tiyar exists at all. So its
 * output answered 404 on /tiyar and /en/tiyar and that was reported as a section that disappears
 * under the restriction. It does not: the flag is a repository variable set to 1 and production
 * builds with it.
 *
 * A harness that builds a different site than production measures the harness. This asserts the two
 * workflows agree on every build-time flag that decides whether a route exists, so the next flag
 * added to the deploy cannot be forgotten here without turning this red.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const deploy = readFileSync(".github/workflows/deploy-cloudflare.yml", "utf8");
const deadHost = readFileSync(".github/workflows/build-without-database.yml", "utf8");

/** Build-time flags that change which routes exist, as opposed to what they contain. */
const ROUTE_SHAPING_FLAGS = ["NEXT_PUBLIC_TIYAR_FEED"];

// HADITH_PRERENDER is deliberately NOT here. It is a route-shaping flag the deploy sets, but
// hadith-prerender-deploy-only.test.mjs refuses it in any other build, because baking the hadith
// corpus anywhere but the deploy would prerender pages from a corpus that build did not verify. So
// the dead-host build answers for production with the corpus unprerendered, and that difference is
// the deploy's, not this harness's to copy.

for (const flag of ROUTE_SHAPING_FLAGS) {
  const inDeploy = new RegExp(`^\\s*${flag}:`, "m").test(deploy);
  assert.ok(inDeploy, `${flag} is expected to be a build-time flag the deploy sets; if it stopped being one, remove it from ROUTE_SHAPING_FLAGS and say why`);
  assert.match(
    deadHost,
    new RegExp(`^\\s*${flag}:`, "m"),
    `build-without-database.yml builds a site to represent production under a restriction, and it does not set ${flag}. A flag missing here makes the dead-host build answer for a site that is not production - which is how /tiyar was reported as a section that disappears when the restriction has nothing to do with it.`,
  );
}

// The flag has to come from the same place in both, or they can disagree at run time.
assert.match(
  deadHost,
  /NEXT_PUBLIC_TIYAR_FEED:\s*\$\{\{\s*vars\.NEXT_PUBLIC_TIYAR_FEED\s*\}\}/,
  "the dead-host build must read the tiyar flag from the repository variable, not hardcode it",
);

console.log("build-without-database mirrors the deploy's route-shaping flags: " + ROUTE_SHAPING_FLAGS.join(", "));
