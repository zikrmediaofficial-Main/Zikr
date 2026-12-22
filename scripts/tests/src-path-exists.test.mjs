import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * A test that reads a file by path is asserting about that file, so the path has to be real.
 *
 * On 2026-12-13 two branches turned the Quality Gate red because three tests read the kids
 * detail page by path and the page moved: the code was fine, the assertions were pointing at a
 * file that no longer held what they described. Nothing checked that those paths existed, so
 * the failure arrived in CI instead of at the commit.
 *
 * This walks every literal `src/...` path a test reads and checks it resolves. When one does
 * not, it names the file, the line, and the nearest file with the same basename, because the
 * failure that actually happens is a move rather than a deletion.
 *
 * It also prints every resolved path, which is the part that catches the harder case: a path
 * that still exists but no longer holds the code the test means. A missing-file check cannot
 * see that, and neither can this one — but a reader looking at "src/app/(ar)/kids/[slug]/page.tsx
 * -> 24 lines" can see that the test is reading a shell, which is exactly what happened.
 */
const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const TESTS_DIR = join(root, "scripts/tests");
const SCRIPTS_DIR = join(root, "scripts");

function walk(dir, out = []) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.(test\.)?(mjs|ts|js)$/.test(entry)) out.push(full);
  }
  return out;
}

const files = [...walk(TESTS_DIR), ...readdirSync(SCRIPTS_DIR).filter((f) => /\.(mjs|ts|js)$/.test(f)).map((f) => join(SCRIPTS_DIR, f))];

// Only literal arguments: readFileSync("src/..."), existsSync("src/..."), join("src/...") is
// dynamic and is skipped rather than guessed at.
const LITERAL = /\b(?:readFileSync|readdirSync|statSync)\(\s*["'`]((?:src|scripts|public|docs)\/[^"'`$]*)["'`]/g;

const byBasename = new Map();
for (const file of walk(join(root, "src"))) {
  const name = basename(file);
  if (!byBasename.has(name)) byBasename.set(name, []);
  byBasename.get(name).push(relative(root, file).split(sep).join("/"));
}

const missing = [];
const resolved = [];

// A fixture that exercises path detection has to contain paths that do not exist, or it stops
// testing the thing it exists for. So a file may be named here with the reason it is skipped, and
// the skip is printed rather than silent: a second exemption is a sentence somebody had to write.
// The other route - making the fixture strings stop looking like repo paths - was rejected on
// 2026-12-22 because a fixture with a prefix no scanner would flag tests the exemption and not the
// detection.
const EXEMPT = new Map([
  [
    "scripts/tests/source-text-guards-strip-comments.test.mjs",
    "its fixtures are invented src/ paths used to prove the comment-stripping scanner sees a source read; the paths must not exist for the test to mean anything",
  ],
]);
for (const file of files.filter((f) => !f.endsWith("src-path-exists.test.mjs")).sort()) {
  const relativePath = relative(root, file).split(sep).join("/");
  if (EXEMPT.has(relativePath)) {
    console.log(`src-path-exists: skipped ${relativePath} - ${EXEMPT.get(relativePath)}`);
    continue;
  }
  const source = readFileSync(file, "utf8");
  const lines = source.split("\n");
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    for (const match of line.matchAll(LITERAL)) {
      const literal = match[1];
      const fromRoot = join(root, literal);
      const fromTest = join(dirname(file), literal);
      const found = existsSync(fromRoot) ? fromRoot : existsSync(fromTest) ? fromTest : null;
      const where = relative(root, file).split(sep).join("/") + ":" + (index + 1);
      if (!found) {
        const sameName = byBasename.get(basename(literal)) ?? [];
        missing.push({ where, literal, sameName });
        continue;
      }
      const stat = statSync(found);
      const lineCount = stat.isFile() ? readFileSync(found, "utf8").split("\n").length : 0;
      resolved.push({ where, literal, target: relative(root, found).split(sep).join("/"), bytes: stat.size, lineCount });
    }
  }
}

if (missing.length) {
  const detail = missing
    .map((entry) => {
      const hint = entry.sameName.length ? "\n      the same name exists at: " + entry.sameName.join(", ") : "";
      return "  " + entry.where + " reads " + entry.literal + hint;
    })
    .join("\n");
  assert.fail("a test reads a path that does not exist:\n" + detail);
}

// A page that only renders one imported component is a shell, and reading it is sometimes
// exactly right: scripts/tests/favorites-links.test.ts reads the favorites shell on purpose, to
// assert that it mounts FavoritesView and stays force-static. Reading it is wrong only when the
// assertions describe content that has moved into the component, and no static check can tell
// those apart without guessing at intent. So this guard does not guess. What it does instead is
// print the file behind every literal, with its line count, which is what makes a wrong-file
// read visible: a test asserting on eleven pages of copy, reading a file of twelve lines, is
// obvious in the list below and invisible in a pass/fail.

// Print what every literal resolved to, so a reader can see the file behind each assertion.
for (const entry of resolved) {
  console.log("  " + entry.where.padEnd(52) + entry.literal + " -> " + entry.target + " (" + entry.lineCount + " lines, " + entry.bytes + " B)");
}

console.log("src-paths: ok (" + resolved.length + " literal paths across " + files.length + " test and script files all resolve)");
