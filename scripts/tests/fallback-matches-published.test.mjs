#!/usr/bin/env node
/**
 * A fallback may only ever be a snapshot of the same dataset.
 *
 * On 22 December 2026 the live site served src/features/scholars/data/fallback.ts and
 * src/features/stories/data/fallback.ts instead of the published rows: eight hand-written scholars
 * whose slugs appear nowhere in public.scholars, and eight hand-written stories against twenty-one
 * published rows. A visitor got a complete-looking section that was a different dataset, the four
 * published imams answered 404 because the page looks its slug up in whatever list the service
 * returned, and twenty-one stories were invisible with nothing on the page saying so.
 *
 * An error page is honest. A second hand-written dataset is not, so the rule this file enforces is
 * set equality between a fallback module and the published rows it stands in for:
 *   - a slug in the fallback that is not published is an invention and fails;
 *   - a published slug missing from the fallback is content that disappears when the read fails,
 *     and it fails too, unless the baseline records the current count.
 *
 * scripts/fallback-divergence-baseline.json is the ratchet: it holds today's counts for the modules
 * that are not snapshots yet, and the test fails if any count grows. A module at zero has no entry
 * and cannot acquire one - the only way to change the numbers is to regenerate the module from the
 * rows, which is scripts/generate-published-slugs.mjs plus the same query.
 *
 * The published slugs come from scripts/published-content-slugs.generated.json, written by that
 * script. The Quality Gate has no database, so the comparison is against that file; the live
 * database job regenerates it and a difference there means the snapshot is stale.
 */
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const published = JSON.parse(readFileSync("scripts/published-content-slugs.generated.json", "utf8"));
const baseline = JSON.parse(readFileSync("scripts/fallback-divergence-baseline.json", "utf8"));

/** Every fallback module, and the published table it stands in for. */
const MODULES = {
  "src/features/articles/data/fallback.ts": "articles",
  "src/features/dua/data/fallback.ts": "duas",
  "src/features/hadith/data/fallback.ts": "hadith_books",
  "src/features/prophets/data/fallback.ts": "prophets",
  "src/features/quran/data/fallback.ts": "quran_surahs",
  "src/features/scholars/data/fallback.ts": "scholars",
  "src/features/stories/data/fallback.ts": "stories",
  "src/features/videos/data/fallback.ts": "videos",
};

/**
 * Fallback modules that carry no slug of their own, so this comparison cannot speak for them. They
 * are named here rather than left out: the directory scan below fails on any module that is in
 * neither map, so a new hand-written fallback cannot arrive without someone deciding what it is.
 */
const NOT_SLUG_IDENTIFIED = {
  "src/features/companions/data/fallback.ts":
    "companions carry id and name_ar/name_en; public.companions identifies by slug, so the mapping needs a decision before this can be compared",
  "src/features/competitions/data/fallback.ts":
    "public.competitions is empty, and the fallback holds three sample challenges with no slug",
  "src/features/poetry/data/fallback.ts":
    "poetry has no table; the fallback is the only copy and is content in its own right",
};

const slugsOf = (source) => [...source.matchAll(/slug:\s*['"]([^'"]+)['"]/g)].map((m) => m[1]);

const modulesOnDisk = readdirSync("src/features")
  .filter((feature) => {
    try {
      readFileSync(`src/features/${feature}/data/fallback.ts`);
      return true;
    } catch {
      return false;
    }
  })
  .map((feature) => `src/features/${feature}/data/fallback.ts`);

for (const file of modulesOnDisk) {
  assert.ok(
    MODULES[file] || NOT_SLUG_IDENTIFIED[file],
    `${file} is a fallback module that this test does not know about. A fallback may only be a snapshot of the published rows: map it to its table here, or record why it is not slug-identified.`,
  );
}

for (const [file, table] of Object.entries(MODULES)) {
  const fallbackSlugs = slugsOf(readFileSync(file, "utf8"));
  const tableSlugs = published[table];
  assert.ok(Array.isArray(tableSlugs) && tableSlugs.length > 0, `no published slugs recorded for ${table}`);
  const publishedSet = new Set(tableSlugs);
  const fallbackSet = new Set(fallbackSlugs);

  const invented = [...fallbackSet].filter((slug) => !publishedSet.has(slug)).sort();
  const missing = [...publishedSet].filter((slug) => !fallbackSet.has(slug)).sort();

  const allowed = baseline[table] ?? { invented: 0, missing: 0 };

  assert.ok(
    invented.length <= allowed.invented,
    `${file} carries ${invented.length} slug(s) that are not published in public.${table} (baseline ${allowed.invented}): ${invented.slice(0, 8).join(", ")}. A fallback may not invent content the database does not have.`,
  );
  assert.ok(
    missing.length <= allowed.missing,
    `${file} is missing ${missing.length} published slug(s) from public.${table} (baseline ${allowed.missing}): ${missing.slice(0, 8).join(", ")}. Those rows become invisible when the read fails, with nothing on the page saying so.`,
  );

  if (!baseline[table]) {
    assert.equal(invented.length, 0, `${file} must be an exact snapshot of public.${table}`);
    assert.equal(missing.length, 0, `${file} must be an exact snapshot of public.${table}`);
  }
}

for (const table of Object.keys(baseline)) {
  if (table === "_note") continue;
  assert.ok(
    Object.values(MODULES).includes(table),
    `the baseline names ${table}, which no fallback module maps to; delete the entry rather than leaving a ratchet nobody is held to`,
  );
}

console.log(
  `fallback-matches-published: ok (${Object.keys(MODULES).length} modules compared, ${Object.keys(baseline).length - 1} on the ratchet, ${Object.keys(NOT_SLUG_IDENTIFIED).length} named as not slug-identified)`,
);
