// A copy string that looks like a template is shown to the reader exactly as written.
//
// On 2026-12-13 the Arabic reciters page rendered the literal text "{text.loading}" to readers,
// because its copy object held `loading: '{text.loading}'` and nothing substituted it. The English
// side of the same object was written out, so the defect only existed in Arabic, and only a reader
// looking at that page in Arabic would ever see it. No test, no gate, and no type check can see a
// string that is merely the wrong words.
//
// So this fails on the shape: a quoted string whose whole value is a {placeholder}. JSX references
// like {text.loading} are fine and are how the copy is meant to be used.

import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const ROOTS = ["src"];
const PLACEHOLDER = /["'`]\{text\.[a-zA-Z0-9_.]+\}["'`]/;

function walk(dir) {
  const out = [];
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    const stat = statSync(path);
    if (stat.isDirectory()) {
      if (entry === "node_modules" || entry.startsWith(".")) continue;
      out.push(...walk(path));
    } else if (/\.(tsx?|jsx?)$/.test(entry)) {
      out.push(path);
    }
  }
  return out;
}

test("no copy string is a raw template placeholder", () => {
  const offenders = [];
  for (const root of ROOTS) {
    for (const file of walk(root)) {
      const source = readFileSync(file, "utf8");
      source.split("\n").forEach((line, index) => {
        if (PLACEHOLDER.test(line)) offenders.push(`${file}:${index + 1} ${line.trim()}`);
      });
    }
  }
  assert.deepEqual(offenders, [], `a quoted {placeholder} is shown to the reader as written:\n${offenders.join("\n")}`);
});

test("the pattern this guards against is the one that shipped", () => {
  // Proves the matcher itself works, so a passing run means something.
  assert.ok(PLACEHOLDER.test("    loading: '{text.loading}',"), "the shipped shape must be caught");
  assert.ok(!PLACEHOLDER.test("    loading: 'جارٍ تحميل القراء…',"), "real copy must not be caught");
  assert.ok(!PLACEHOLDER.test("  <p>{text.loading}</p>"), "a JSX reference must not be caught");
});
