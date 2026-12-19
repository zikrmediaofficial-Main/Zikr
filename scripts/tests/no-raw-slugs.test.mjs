import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * A slug is an address, not a label.
 *
 * The English hadith hub printed each collection's route slug under its name:
 * "abudawud", "ahmad", "ibnmajah". Nobody reads a URL segment on purpose; it is the kind
 * of thing that ships because the card had a gap and the slug was already in scope.
 *
 * The rule: a slug may appear in an href, a key or a data attribute, never as the text a
 * reader sees. Checked here across every page component so the next card cannot do it.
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

// `{something.slug}` sitting between tags is rendered text. The same expression inside an
// attribute (href={...}, key={...}) is an address and is fine.
const RENDERED_SLUG = />\s*\{[A-Za-z_$][\w$]*(?:\.[\w$]+)*\.slug\s*\}\s*</g;

const offenders = [];
for (const file of walk(SRC)) {
  // The admin tables show slugs on purpose: an operator needs the address of the row they
  // are editing. The rule is about reader-facing pages.
  if (relative(SRC, file).startsWith("app/(admin)/admin/") || relative(SRC, file).includes("/admin/")) continue;
  const source = readFileSync(file, "utf8");
  for (const match of source.matchAll(RENDERED_SLUG)) {
    offenders.push(relative(root, file) + ": " + match[0].trim());
  }
}

assert.deepEqual(
  offenders,
  [],
  "a route slug is rendered as reader-facing text:\n  " + offenders.join("\n  "),
);

console.log("no-raw-slugs: ok (no page prints a route slug as a label)");
