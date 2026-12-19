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
 * So the answer is a declaration. The files the pack carries that are not datasets say so here, with
 * where they come from and who reads them; a retired dataset says so too. A file that is none of
 * those is not deleted quietly: the prune refuses, and the run says which file it could not place.
 */
export const PACK_DIRECTORY_PREFIX = "/offline-content/v1/";

/** Files the pack carries that no dataset declares, because a build step writes them. */
export const PACK_FILES = Object.freeze({
  "kids_level_catalog.json": {
    generatedBy: "scripts/generate-kids-level-catalog.mjs",
  },
  "article-search-index.json": {
    generatedBy: "scripts/build-article-search-index.ts",
    readBy: "src/features/search/services/article-search-index.ts",
  },
});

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
