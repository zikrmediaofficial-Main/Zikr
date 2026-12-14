import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * A component that can speak two languages has to be told which one.
 *
 * OpenStreetMapAttribution takes a locale and defaults to Arabic. The prayer-times page
 * rendered it without a locale, so the English page carried the Arabic map credit. The
 * default is what made it invisible: nothing looked wrong in the source.
 *
 * The rule: a component whose `locale` prop has a literal default (so silence means a
 * language) must be given one at every call site. A component that infers the language
 * from its own content is not in scope: ContentGuide reads its title, and is right to.
 */
const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const SRC = join(root, "src");

function walk(dir, out = []) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.tsx$/.test(entry)) out.push(full);
  }
  return out;
}

const files = walk(SRC);
const localised = new Set();
for (const file of files) {
  const source = readFileSync(file, "utf8");
  for (const match of source.matchAll(/export function ([A-Z][\w]*)\s*\(\s*\{([^}]*)\}/g)) {
    if (/\blocale\s*=\s*"/.test(match[2])) localised.add(match[1]);
  }
}

const offenders = [];
for (const file of files) {
  const source = readFileSync(file, "utf8");
  for (const name of localised) {
    for (const match of source.matchAll(new RegExp("<" + name + "([^>]*)>", "g"))) {
      if (!/\blocale\s*=/.test(match[1])) offenders.push(relative(root, file) + ": <" + name + "> without a locale");
    }
  }
}

assert.deepEqual(offenders, [], "a locale-aware component is rendered without a locale:\n  " + offenders.join("\n  "));
console.log("locale-aware-components: ok (" + localised.size + " locale-aware components are told their locale)");
