#!/usr/bin/env node
/**
 * Every pack file a script names must be a file the pack declares.
 *
 * The split of the hadith corpus into one file per book broke five readers on 2026-12-19, each found
 * by a different gate step: the app's offline loader, the Android pack builder, the tiyar feed, the
 * snapshot test, and the project integrity audit. Each one named `hadith.json` and each one failed
 * only when a refresh finally ran. Five defects, one class, and nothing in the gate was looking for
 * the class.
 *
 * So this looks for it directly: any `offline-content/v1/<file>.json` written literally in code must
 * be a path the manifest declares, or a declared pack file, or the manifest itself. It passes today,
 * and it fails the day a dataset splits while a script still names the file it used to be - which is
 * the moment the five failures happened, caught before a refresh instead of after.
 *
 * What it does not do: judge how a script reads a file it is entitled to name. A build step that
 * reads ayahs.json is not doing anything wrong while ayahs is one file; it would be caught here the
 * moment ayahs stopped being one file.
 */
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

import { PACK_FILES } from "./lib/offline-pack-prune.mjs";

// A root argument so the check can be pointed at a fixture: the proof that it fails on the shape it
// was built for has to run on every pull request, or it rots into a paragraph in a report.
const rootFlag = process.argv.indexOf("--root");
const ROOT = rootFlag === -1 ? process.cwd() : process.argv[rootFlag + 1];
const PACK_DIR = "public/offline-content/v1";

/**
 * Files that may name a pack path without it being declared.
 *
 * The rule for joining this list, so the seventh entry is a decision rather than an example: a file
 * qualifies if it DECLARES the pack, WRITES the pack, or DETECTS a retired shape. It declares when its
 * output is the set of paths that exist (the exporter, the prune declaration, the split helper); it
 * writes when it produces one of those files (the two generators); it detects when its whole purpose is
 * to tell a retired shape from the current one (the hydration plan, and nothing else so far). Reading
 * the pack is never a qualification - a reader asks the manifest, which is the whole point of the check.
 */
const ALLOWED_FILES = new Set([
  // Writes the datasets and the manifest, so it names them by construction.
  "scripts/export-offline-content.mjs",
  // Declares which files are retired and which are generated; it is the allowlist.
  "scripts/lib/offline-pack-prune.mjs",
  // Declares the per-book paths it writes.
  "scripts/lib/offline-pack-split.mjs",
  // Generates one of the declared pack files.
  "scripts/generate-kids-level-catalog.mjs",
  // Builds one of the declared pack files.
  "scripts/build-article-search-index.ts",
  // This check, which necessarily contains the pattern it searches for.
  "scripts/verify-pack-paths.mjs",
  // The one reader that must name a retired shape: planHadithHydration exists to tell a legacy
  // single-file manifest from a per-book one, so naming `hadith` is its job rather than its defect.
  "src/lib/offline-hadith-plan.ts",
]);

const SEARCH_ROOTS = ["scripts", "src", "mobile-shell", ".github/workflows"];
const LITERAL = /offline-content\/v1\/([A-Za-z0-9_.-]+\.json)/g;

/**
 * Comments out before the search, because a comment cannot read a file.
 *
 * The first version of this check failed on two mentions of hadith.json that were prose - a note in
 * check-upload-asset-sizes.mjs and one in the quality gate explaining why the file grew. A guard that
 * cannot tell a comment from a read is a guard that gets an allowlist instead of a fix, so the
 * comments come out and what is left is code.
 */
function withoutComments(text) {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:])\/\/.*$/gm, "$1")
    .replace(/^\s*#.*$/gm, "");
}

function walk(dir, out = []) {
  for (const entry of readdirSync(dir)) {
    if (entry === "node_modules" || entry === ".git") continue;
    const path = join(dir, entry);
    const info = statSync(path);
    if (info.isDirectory()) walk(path, out);
    else if (/\.(mjs|cjs|js|ts|tsx|yml|yaml|json|md)$/.test(entry)) out.push(path);
  }
  return out;
}

const manifest = JSON.parse(readFileSync(join(ROOT, PACK_DIR, "manifest.json"), "utf8"));
const declared = new Set(Object.values(manifest.datasets ?? {}).map((definition) => definition.path));
const declaredPackFiles = new Set(Object.keys(PACK_FILES).map((file) => `/offline-content/v1/${file}`));
const known = new Set([...declared, ...declaredPackFiles, "/offline-content/v1/manifest.json"]);

const offenders = [];
for (const root of SEARCH_ROOTS) {
  // A fixture does not have every root, and a check that throws on a missing directory is a check that
  // cannot be pointed at one.
  if (!existsSync(join(ROOT, root))) continue;
  for (const file of walk(join(ROOT, root))) {
    const rel = relative(ROOT, file).replace(/\\/g, "/");
    if (ALLOWED_FILES.has(rel)) continue;
    if (rel.startsWith("scripts/tests/")) continue;
    const text = withoutComments(readFileSync(file, "utf8"));
    for (const match of text.matchAll(LITERAL)) {
      const path = `/offline-content/v1/${match[1]}`;
      if (known.has(path)) continue;
      const line = text.slice(0, match.index).split("\n").length;
      offenders.push(`${rel}:${line} names ${path}, which the pack does not declare`);
    }
  }
}

// A path is only half of it. The fifth failure was not a path: scripts/verify-project-integrity.mjs
// demanded a bare `hadith` DATASET entry - a name used as a key, with no .json anywhere - so a check
// that reads only paths would have passed that file the day before it failed the gate.
//
// A dataset name is a key, so the two shapes it takes are checked: an object literal whose variable is
// named for datasets (the hardcoded list that failed), and a literal member access on `datasets`. Both
// are precise, which matters because "hadith" is also a content kind, a category, a voice and a store
// name in this repository, and a check that flagged the word would flag ninety files and be turned off.
const DATASET_LIST = /(?:const|let|var)\s+([A-Za-z_$][\w$]*[Dd]atasets[A-Za-z_$\w$]*)\s*=\s*\{([\s\S]*?)\n\};/g;
// `manifest.datasets.<name>` or `datasets["<name>"]`. A bare `datasets.map` is an array method on
// something a caller happened to name datasets, and flagging it is how a check gets switched off.
const DATASET_MEMBER = /(?:[Mm]anifest[A-Za-z_$]*)\.datasets\??\.([A-Za-z_$][\w$]*)|\bdatasets\??\[\s*["']([A-Za-z_$][\w$]*)["']\s*\]/g;

for (const root of SEARCH_ROOTS) {
  // A fixture does not have every root, and a check that throws on a missing directory is a check that
  // cannot be pointed at one.
  if (!existsSync(join(ROOT, root))) continue;
  for (const file of walk(join(ROOT, root))) {
    const rel = relative(ROOT, file).replace(/\\/g, "/");
    if (ALLOWED_FILES.has(rel)) continue;
    if (rel.startsWith("scripts/tests/")) continue;
    const text = withoutComments(readFileSync(file, "utf8"));
    for (const list of text.matchAll(DATASET_LIST)) {
      for (const key of list[2].matchAll(/^\s*["']?([A-Za-z_$][\w$]*)["']?\s*:/gm)) {
        const name = key[1];
        if (!manifest.datasets?.[name]) {
          const line = text.slice(0, list.index).split("\n").length;
          offenders.push(`${rel}:${line} lists dataset ${name} in ${list[1]}, which the manifest does not declare`);
        }
      }
    }
    for (const member of text.matchAll(DATASET_MEMBER)) {
      const name = member[1] ?? member[2];
      if (!manifest.datasets?.[name]) {
        const line = text.slice(0, member.index).split("\n").length;
        offenders.push(`${rel}:${line} reads dataset ${name} by name, which the manifest does not declare`);
      }
    }
  }
}

if (offenders.length) {
  console.error("❌ A script names a pack file the manifest does not declare:");
  for (const offender of offenders) console.error(`  - ${offender}`);
  console.error(
    "Either read the path from the manifest, or - if the file is generated rather than exported - declare it in PACK_FILES.",
  );
  process.exit(1);
}

console.log(
  `✅ Every pack path named in code is declared: ${declared.size} datasets, ${declaredPackFiles.size} generated files.`,
);
