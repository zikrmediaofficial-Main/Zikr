import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// The bundled content-library mapping lives in the fallback module now; the route
// itself only maps index rows.
const indexed = readFileSync("src/features/search/services/search.ts", "utf8");
const bundled = readFileSync("src/features/search/services/legacy-search.ts", "utf8");
assert.match(bundled, /getPublicContentLibrary\(1000, "ar"\)/);
assert.match(bundled, /type: "content"/);
assert.match(bundled, /href: "\/content\/" \+ item\.slug/);
assert.match(indexed, /mapPublicSearchRows\(rows\)/);

const contentRoute = readFileSync("src/app/(ar)/library/knowledge/[slug]/page.tsx", "utf8");
assert.match(contentRoute, /getPublicContentBySlug/);

console.log("Public search content-library mapping and fallback contracts passed.");
