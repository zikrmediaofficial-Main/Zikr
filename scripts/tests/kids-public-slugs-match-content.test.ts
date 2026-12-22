import assert from "node:assert/strict";

import { kidsContent } from "../../src/features/kids/data/content";
import { GAME_REGISTRY } from "../../src/lib/games/registry";
import { KIDS_PUBLIC_SLUGS } from "../../src/lib/kids-public-slugs";

/**
 * The kids cache is an allowlist, and this is what stops it drifting.
 *
 * /kids/<slug> is one wildcard route whose siblings include parent-dashboard, progress and
 * achievements, which render a child's own state. Refusing a public slug costs one uncached page;
 * admitting a private screen puts a child's page in a shared cache and serves it to a stranger. The
 * rule chosen on 2026-12-22 is therefore that an unrecognised slug is NOT cached and a new public
 * item earns an entry before it earns a cache.
 *
 * "Earns an entry" cannot depend on someone remembering, so it depends on this test: the list is
 * recomputed from the same bundled data the pages render from, and it fails in both directions -
 * a slug in the list that the catalogue does not have, and a catalogue slug missing from the list.
 * Adding a kids item turns the suite red until it is listed on purpose.
 */

const fromContent = new Set<string>([
  ...kidsContent.map((item) => item.slug),
  ...Object.keys(GAME_REGISTRY),
]);

assert.ok(fromContent.size > 0, "the kids catalogue must not be empty: an empty source would make every assertion below vacuous");

const listed = new Set(KIDS_PUBLIC_SLUGS);
assert.equal(listed.size, KIDS_PUBLIC_SLUGS.length, "KIDS_PUBLIC_SLUGS must not carry duplicates");

const missingFromList = [...fromContent].filter((slug) => !listed.has(slug)).sort();
const notInContent = [...listed].filter((slug) => !fromContent.has(slug)).sort();

assert.deepEqual(
  missingFromList,
  [],
  `these kids items are published in the catalogue but are not cached, so every visitor pays a render for them: ${missingFromList.join(", ")}`,
);
assert.deepEqual(
  notInContent,
  [],
  `these slugs are cached but the catalogue does not have them, so the list is claiming a page that does not exist: ${notInContent.join(", ")}`,
);

// The one that started this: a bundled item that the old six-prefix list refused.
assert.ok(listed.has("wudu-steps"), "/kids/wudu-steps is a bundled item and must be cacheable");

// And the screens that must never be in the list, whatever the catalogue grows into.
for (const privateScreen of ["parent-dashboard", "progress", "achievements", "videos"]) {
  assert.equal(
    listed.has(privateScreen),
    false,
    `${privateScreen} renders a child's own state and must never be cached, so it must never be listed`,
  );
}

console.log(`kids public slugs: ${listed.size} listed, all of them in the bundled catalogue, and no private screen among them`);
