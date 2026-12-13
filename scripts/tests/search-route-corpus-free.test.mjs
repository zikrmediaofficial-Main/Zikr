import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

/**
 * The search route must not reach the bundled corpus.
 *
 * It used to read and parse tens of megabytes of JSON on a cold isolate before it
 * could answer, which is what killed invocations at the edge. This guard reads the
 * import graph of the module the route calls, rather than a number maintained by
 * hand.
 */

const CORPUS_SERVICES = [
  "features/articles/services",
  "features/hadith/services",
  "features/quran/services",
  "features/dua/services",
  "features/prophets/services",
  "features/stories/services",
  "features/scholars/services",
  "features/companions/services",
  "features/content-library/services",
];

const service = readFileSync("src/features/search/services/search.ts", "utf8");

// Static imports only. A dynamic import is evaluated when it is called, which is
// the whole point of the fallback being written that way.
const staticImports = [...service.matchAll(/^\s*import\s[^;]*?from\s+"([^"]+)";/gm)].map((match) => match[1]);

for (const specifier of staticImports) {
  for (const corpus of CORPUS_SERVICES) {
    assert.ok(
      !specifier.includes(corpus),
      `search.ts statically imports ${specifier}: the search route must not pull the bundled corpus into its module graph`,
    );
  }
}

assert.match(service, /await import\("\.\/legacy-search"\)/, "the corpus path must be a dynamic import");
assert.match(service, /mapPublicSearchRows\(rows\)/, "the indexed path must still map RPC rows");

console.log("Search route stays free of the bundled corpus.");
