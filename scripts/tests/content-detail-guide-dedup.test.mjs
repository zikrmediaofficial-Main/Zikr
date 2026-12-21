import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripComments } from "../lib/source-code.mjs";

const editorial = stripComments(readFileSync("src/components/content/editorial-depth.tsx", "utf8"));
const expansion = stripComments(readFileSync("src/components/content/content-expansion.tsx", "utf8"));
const utility = stripComments(readFileSync("src/components/content/editorial-utility-depth.tsx", "utf8"));

assert.match(editorial, /normalized === '\/about' \|\| normalized === '\/contact'/);
assert.ok(editorial.includes("if (normalized === '/' || normalized === '/about' || normalized === '/contact') return null;"), "the homepage must not render duplicate editorial guide blocks");
assert.ok(expansion.includes("  '/': referencesOnly(["), "the homepage keeps the sources aside and no guide");
assert.ok(!expansion.includes("'دليل البدء'"), "the homepage getting-started guide stays removed");
assert.ok(!expansion.includes("'Getting started'"), "the English homepage guide stays removed");
assert.ok(editorial.includes("const dedicatedUtilityGuideRoutes = new Set(["));
assert.ok(editorial.includes("if (dedicatedUtilityGuideRoutes.has(normalized)) return null;"));
for (const route of ["/prayer-times", "/qibla", "/tasbeeh", "/wird/memorization", "/wird"]) {
  assert.ok(utility.includes("'" + route + "':"), "the route must keep its specialized utility guide: " + route);
}

assert.match(expansion, /'\/about'.*'\/privacy'.*'\/terms'/);
assert.match(editorial, /const specializedDetailPrefixes = \[/);
assert.match(editorial, /if \(hasSpecializedDetailGuide && !staticKidsRoutes\.has\(normalized\)\) return null/);
assert.match(editorial, /'\/kids\/games'/, "static Kids landing pages retain the generic Kids guide");
assert.match(editorial, /'\/kids\/parent-dashboard'/, "the parent dashboard retains its existing guide");

const [landingGuides, detailGuides] = expansion.split("const DETAIL_CONTENT");
assert.equal(landingGuides.match(/'\/library': page\(/g)?.length, 1, "the articles shelf has one landing guide");
assert.equal(landingGuides.match(/'\/library\/knowledge': page\(/g)?.length, 1, "the knowledge shelf has a separate landing guide");

for (const prefix of ["/quran", "/hadith", "/dua", "/prophets", "/companions", "/scholars", "/library", "/stories", "/videos", "/kids/videos", "/library/knowledge"]) {
  const expected = "'" + prefix + "': page(";
  assert.ok(
    detailGuides.includes(expected),
    "the expanded content layer must provide a focused guide for " + prefix,
  );
}

assert.match(expansion, /EXISTING_DEDICATED_GUIDE_ROUTES/);
assert.match(expansion, /const STATIC_KIDS_GUIDE_ROUTES = new Set\(/);
assert.match(expansion, /if \(STATIC_KIDS_GUIDE_ROUTES\.has\(path\)\) return null/);
assert.match(expansion, /'\/kids\/videos': page\(/);
assert.match(expansion, /'تفاصيل فيديو الأطفال'/);

console.log("Detail-guide deduplication contract passed.");
