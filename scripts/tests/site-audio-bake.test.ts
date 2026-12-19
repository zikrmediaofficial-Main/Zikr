/**
 * /api/site-audio with the database unreachable.
 *
 * The route used to fall straight to the bundled curated catalogue, which holds only the reviewed
 * static recordings - so every asset an admin had uploaded vanished for the length of a restriction,
 * on a surface the zone's analytics show being fetched more than any other API path.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

process.env.SUPABASE_URL = "https://dead-supabase.invalid";
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://dead-supabase.invalid";
process.env.SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "test-service-role-key";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "test-anon-key";

const { getSiteAudioLibrary, getPrimarySiteAudioAssets, getSiteAudioLibraryState } = await import("../../src/features/audio/services/site-audio");

const baked = JSON.parse(readFileSync("public/offline-content/v1/site-audio-catalogue.json", "utf8")) as {
  generatedAt: string;
  rows: Array<{ id: string; kind: string; storage_path: string; is_primary: boolean }>;
};
assert.ok(baked.rows.length > 0, "the committed artefact carries rows");

const library = await getSiteAudioLibrary();
assert.ok(library.length > 0, "with the database unreachable the library still answers");

// The assets the database held are present, not just the curated ones: that is the whole defect.
for (const row of baked.rows.slice(0, 5)) {
  const found = library.find((asset) => asset.id === row.id);
  assert.ok(found, `the baked asset ${row.id} (${row.kind}) is served, not dropped for the curated catalogue`);
  assert.ok(found.url.length > 0, `${row.id} has a resolved URL rather than an empty string`);
}

// Every public kind stays usable, whichever source supplied it.
const kinds = new Set<string>(library.map((asset) => asset.kind));
for (const kind of ["adhan", "salawat", "dhikr"]) {
  assert.ok(kinds.has(kind), `${kind} is still offered with the database unreachable`);
}

// The primary assets the rest of the site reads come from the same catalogue.
const primary = await getPrimarySiteAudioAssets();
assert.ok(Object.keys(primary).length > 0, "the primary assets are served too");

console.log(`site-audio-bake: ok — ${library.length} asset(s) served from the baked catalogue with the database unreachable`);

// The source is reported, not implied: a fallback indistinguishable from success cannot be monitored.
const state = await getSiteAudioLibraryState();
assert.equal(state.source, "baked", "with the database unreachable the source says baked, so a monitor can see it");
assert.equal(state.assets.length, library.length, "and the count it reports is the count it served");
