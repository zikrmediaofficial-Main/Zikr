#!/usr/bin/env node
/**
 * Turn the clay-series manifests into the sha -> manifest table the publish path resolves against.
 *
 * The manifests are build-time files under scripts/, and a Worker cannot read that directory at runtime, so
 * the admin placement route could not tell which manifest a finished film was built from. It asked a person
 * to type the path instead, and a hand-typed path is a field that gets filled with the nearest-looking
 * manifest - a false pass. This generates a typed module from the manifests themselves: the tie between a
 * film and its manifest is the film's sha256, which is evidence, not a string somebody chose.
 *
 * A manifest with no film_sha256 is listed with null. It cannot resolve a film, which is honest: a guessed
 * hash would tie a film to cards nobody checked it against.
 *
 *   node scripts/generate-clay-manifest-index.mjs          # write the module
 *   node scripts/generate-clay-manifest-index.mjs --check  # fail if it is out of date
 */
import { readFileSync, readdirSync, writeFileSync } from "node:fs";

const DIRECTORY = "scripts/clay-series/manifests";
const OUTPUT = "src/features/videos/data/clay-manifest-index.generated.ts";
const check = process.argv.includes("--check");

const entries = readdirSync(DIRECTORY)
  .filter((name) => name.endsWith(".json"))
  .sort()
  .map((name) => {
    const manifestPath = `${DIRECTORY}/${name}`;
    let filmSha256 = null;
    try {
      const parsed = JSON.parse(readFileSync(manifestPath, "utf8"));
      const value = typeof parsed.film_sha256 === "string" ? parsed.film_sha256.trim().toLowerCase() : "";
      if (/^[a-f0-9]{64}$/.test(value)) filmSha256 = value;
    } catch {
      filmSha256 = null;
    }
    return { manifestPath, filmSha256 };
  });

const body = entries.map((entry) => `  {\n    "manifestPath": ${JSON.stringify(entry.manifestPath)},\n    "filmSha256": ${entry.filmSha256 === null ? "null" : JSON.stringify(entry.filmSha256)},\n  },`).join("\n");

const contents = `/**
 * Generated from ${DIRECTORY}/*.json by scripts/generate-clay-manifest-index.mjs. Do not edit by hand.
 *
 * The manifests are the source of truth; this module exists so the placement route can tie a finished film
 * to the manifest it was built from at runtime, where a Worker cannot read the build directory.
 * scripts/tests/clay-manifest-index.test.ts compares this file to the directory and names the manifest that
 * drifted, and the generator's --check mode fails a build where they disagree.
 */
export type ClayManifestEntry = {
  manifestPath: string;
  /** The sha256 of the film this manifest builds, or null when no film sha is recorded for it. */
  filmSha256: string | null;
};

export const CLAY_MANIFEST_DIRECTORY = "${DIRECTORY}";

export const CLAY_MANIFESTS: ClayManifestEntry[] = [
${body}
];
`;

let current = null;
try {
  current = readFileSync(OUTPUT, "utf8");
} catch {
  current = null;
}

if (check) {
  if (current !== contents) {
    console.error(`${OUTPUT} is out of date. Run: node scripts/generate-clay-manifest-index.mjs`);
    process.exit(1);
  }
  console.log(`clay-manifest-index: ${entries.length} manifest(s), up to date`);
} else {
  writeFileSync(OUTPUT, contents);
  const resolvable = entries.filter((entry) => entry.filmSha256).length;
  console.log(`clay-manifest-index: wrote ${entries.length} manifest(s), ${resolvable} with a film sha`);
}
