/**
 * What the pack directory should contain, and what happens to anything else.
 *
 * The prune is the only place that knows the whole set of files in the pack, so it is also the only
 * place that can tell "a dataset retired" apart from "a file the app reads that no dataset declares".
 * It got that wrong twice on 2026-12-19: it deleted hadith.json, which was the point of the prune,
 * and then article-search-index.json, which broke the build and was found by a test rather than by
 * the export. A name filter cannot make that distinction, because the difference between the two
 * files is not in their names.
 *
 * So the answer is a declaration, and this is the one place that says what may live in the pack
 * directory: the files the pack carries that are not datasets say so here, with where they come from and
 * who reads them; a retired dataset says so too. A file that is none of those is not deleted quietly:
 * the prune refuses, the path check fails the gate, and the run says which file it could not place.
 *
 * Each entry also says whether the repository carries it. "May live in this directory" and "is carried
 * in the repository" are different questions - the sitemap artefact answers yes to the first and no to
 * the second - and a step that restores declared files from main must not fail on the difference.
 */
export const PACK_DIRECTORY_PREFIX = "/offline-content/v1/";

/** Files the pack carries that no dataset declares, because a build step writes them. */
export const PACK_FILES = Object.freeze({
  "kids_level_catalog.json": {
    generatedBy: "scripts/generate-kids-level-catalog.mjs",
    carriedInRepository: true,
  },
  "article-search-index.json": {
    generatedBy: "scripts/build-article-search-index.ts",
    readBy: "src/features/search/services/article-search-index.ts",
    carriedInRepository: true,
  },
  // Not pack content: the sitemap floor the route serves when a live build comes back short. It lives
  // in this directory because a static asset does not ride in the Worker handler, and the prune deletes
  // anything here it cannot place - so it has to be declared here or the next refresh removes the thing
  // Google reads. The guard that caught this was verify-pack-paths.mjs, on its first gate run.
  "sitemap-entries.json": {
    generatedBy: "scripts/bake-sitemap-entries.ts",
    readBy: "src/lib/seo/sitemap-entries.ts",
    // Committed as the short-bake baseline (#1291), so the refresh restores it from main like the two
    // above. It was false when the bake first landed, because the artefact was baked and never carried;
    // the flag follows the file, and the file is now in the repository.
    carriedInRepository: true,
  },
  // The /ramadan season schedule, baked at prebuild so the section carries the dates it knows when the
  // database cannot be read. Same reasoning as the sitemap artefact above: a static asset in this
  // directory has to be declared here or the next refresh deletes it, and it is baked rather than
  // committed, so the restore step must not try to take it from main.
  "occasion-catalogue.json": {
    generatedBy: "scripts/bake-occasion-catalogue.ts",
    readBy: "src/features/occasions/services/occasions.ts",
    // Committed with the bake, so the refresh restores it from main. The offline lane's #1304 declares
    // the same file; when it rebases onto this, it keeps this entry rather than adding a second.
    carriedInRepository: true,
  },
  // The site audio catalogue, baked at prebuild for the same reason as the two above: /api/site-audio
  // must answer with the database unreachable, and with nothing baked it could only fall back to the
  // bundled curated recordings - which silently dropped every asset an admin had uploaded.
  "site-audio-catalogue.json": {
    generatedBy: "scripts/bake-site-audio.ts",
    readBy: "src/features/audio/services/site-audio.ts",
    // False until #1287 lands, because that PR is what commits the file: the flag answers "is it
    // carried in the repository", and declaring true before the file exists would make the refresh try
    // to restore something main does not have.
    carriedInRepository: false,
  },
});

/**
 * Anything a build step bakes into the pack directory must be declared in PACK_FILES above.
 *
 * Two artefacts have now been caught by verify-pack-paths.mjs within an hour of being written - the
 * sitemap entries and then the occasion catalogue - and both times the fix was a declaration rather
 * than a loosening. This note is here so the third one is found by reading rather than by a red gate.
 */

/** Datasets this pack no longer ships. Deleting these is what the prune is for. */
export const RETIRED_DATASET_FILES = Object.freeze(["hadith.json"]);

/**
 * Which files to delete and which declared files to keep.
 *
 * `files` are the JSON filenames sitting at the top of the pack directory, `declaredPaths` are the
 * dataset paths this manifest writes, and `previousPaths` are the paths the previous manifest
 * declared. A path the previous manifest had and this one does not is a retired dataset and goes.
 *
 * Throws on a file it cannot place. That is the whole point: an export that removes something a
 * reader needs has to stop and say so, not finish green with a smaller pack.
 */
export function planPackPrune({ files, declaredPaths, previousPaths }) {
  const declared = new Set(declaredPaths);
  const remove = new Set();
  for (const path of previousPaths) {
    if (!declared.has(path)) remove.add(path);
  }

  const keep = [];
  for (const file of files) {
    if (file === "manifest.json") continue;
    if (declared.has(`${PACK_DIRECTORY_PREFIX}${file}`)) continue;
    if (Object.hasOwn(PACK_FILES, file)) {
      keep.push(file);
      continue;
    }
    if (RETIRED_DATASET_FILES.includes(file)) {
      remove.add(`${PACK_DIRECTORY_PREFIX}${file}`);
      continue;
    }
    throw new Error(
      `the pack directory holds ${file}, which is neither a dataset in this manifest nor a declared pack file. ` +
        "Declare it in PACK_FILES if a build step writes it and the app reads it, or in RETIRED_DATASET_FILES if it is a dataset this pack no longer ships. " +
        "It is not deleted quietly: deleting a file the app reads is how article-search-index.json left the pack.",
    );
  }

  return { remove: [...remove], keep };
}
