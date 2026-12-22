/**
 * Bake the sitemap entries into public/offline-content/v1/sitemap-entries.json.
 *
 * The route (src/app/sitemap.ts) is force-dynamic with a six-hour cache, so every expiry rebuilds the
 * entries from about thirteen database reads. Inside the Supabase window from 21 December to 6 January
 * the database answers less than it should, and a short sitemap is worse than a stale one: Google reads
 * it as pages removed. So the entries are baked at build time and the route serves the artefact when a
 * live build throws or comes back materially short. The route documents the floor rule; this script
 * produces what it falls back to.
 *
 * Two rules this script holds, both learned the hard way on this repo:
 *
 * 1. A SHORT BAKE NEVER OVERWRITES A GOOD ARTEFACT. If the database gives back materially fewer entries
 *    than the file already holds, the file is kept, both counts are logged, and the build goes green.
 *    Failing the build here would stop a deploy for a reason that has nothing to do with the change
 *    being deployed - the same shape as the ffmpeg and ffprobe failures of 19 December - and writing the
 *    short list would silently delete most of the sitemap. Keeping the previous file is the only option
 *    that is wrong in neither direction.
 *
 * 2. IT WRITES THE SAME BUILDER THE ROUTE USES. Both call buildSitemapEntries in
 *    src/lib/seo/sitemap-entries.ts. A bake that reimplemented the queries would drift from the route
 *    and nobody would notice until the day the artefact was the only thing serving.
 *
 * Usage: node --conditions=react-server --import tsx scripts/bake-sitemap-entries.ts
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { buildSitemapEntries, BAKED_SITEMAP_PATH, type BakedSitemap } from "../src/lib/seo/sitemap-entries";
import { SITEMAP_FLOOR_RATIO } from "../src/lib/seo/sitemap-floor";
import { contentTypesWithoutUrls } from "../src/lib/seo/sitemap-content-types";

const OUT = path.join("public", BAKED_SITEMAP_PATH);

function readExisting(): BakedSitemap | null {
  if (!existsSync(OUT)) return null;
  try {
    const parsed = JSON.parse(readFileSync(OUT, "utf8")) as BakedSitemap;
    return Array.isArray(parsed.entries) ? parsed : null;
  } catch {
    return null;
  }
}

const previous = readExisting();

/**
 * A bake that throws must not stop a deploy. During a database outage the build would then fail for a
 * reason that has nothing to do with the change being deployed - the same shape as the ffmpeg and
 * ffprobe failures of 19 December - so the failure is logged with its message and the build continues
 * with whatever artefact is already there.
 */
let entries: Awaited<ReturnType<typeof buildSitemapEntries>>;
try {
  entries = await buildSitemapEntries();
} catch (error) {
  console.log(
    `[bake-sitemap] the build threw, so nothing was written and the previous artefact${previous ? ` (${previous.entries.length} entries)` : " (none)"} is kept: ${error instanceof Error ? error.message : String(error)}`,
  );
  process.exit(0);
}

const captured = entries.length;
const kept = previous?.entries.length ?? 0;
const floor = Math.floor(kept * SITEMAP_FLOOR_RATIO);

if (kept > 0 && captured < floor) {
  console.log(
    `[bake-sitemap] kept the previous artefact: this bake captured ${captured} entries against ${kept} already written, below the floor of ${floor}. The file is unchanged, the build continues, and the next healthy bake replaces it.`,
  );
  process.exit(0);
}

if (captured === 0) {
  console.log(
    `[bake-sitemap] kept the previous artefact: this bake captured 0 entries${kept > 0 ? ` against ${kept} already written` : ""}. An empty sitemap is worse than none, so nothing was written.`,
  );
  process.exit(0);
}

// A TOTAL IS NOT A COVERAGE. The floor above asks whether the bake is short overall; it cannot see
// that one published type produced nothing, because a type with a thousand entries missing still
// leaves the total above any floor. On 22 December the sitemap carried zero /videos/ URLs while 120
// films were published and every count in this script was healthy.
//
// This is fatal where a short bake is not, and the difference is what each one can mean. A short bake
// is a database that answered less than it should - keeping the previous artefact is right. A
// declared type with zero URLs after a successful build is either a builder that stopped emitting it
// or a read that failed and was turned into an empty array, and both are defects that must not be
// written into the artefact a crawler reads. Nothing is written here, so the previous artefact stands.
const urls = entries.map((entry) => entry.url);
const missingTypes = contentTypesWithoutUrls(urls);
if (missingTypes.length > 0) {
  console.error(
    `[bake-sitemap] ::error::this bake produced no URL for ${missingTypes.map((entry) => `${entry.type} (${entry.urlPrefix})`).join(", ")}. ` +
      `A published content type with zero URLs is a builder omission or a failed read rendered as an empty list, not a short bake. ` +
      `Nothing was written: the previous artefact (${kept} entries) stands.`,
  );
  process.exit(1);
}

const baked: BakedSitemap = {
  generatedAt: new Date().toISOString(),
  count: captured,
  entries,
};

mkdirSync(path.dirname(OUT), { recursive: true });
const text = JSON.stringify(baked);
writeFileSync(OUT, text);
console.log(
  `[bake-sitemap] wrote ${OUT}: ${captured} entries, ${(text.length / 1024).toFixed(1)} KB${kept > 0 ? ` (previous: ${kept})` : ""}.`,
);
