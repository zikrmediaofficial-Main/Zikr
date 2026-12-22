import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { stripComments } from "../lib/source-code.mjs";
import { KIDS_SECTION_LINKS } from "../../src/features/kids/data/navigation";
import { kidsContent } from "../../src/features/kids/data/content";
import { isRegisteredGameId } from "../../src/lib/games/registry";

const ids = KIDS_SECTION_LINKS.map(link => link.id);
const hrefs = KIDS_SECTION_LINKS.map(link => link.href);

assert.equal(new Set(ids).size, ids.length, "Kids navigation IDs must be unique");
assert.equal(new Set(hrefs).size, hrefs.length, "Kids navigation destinations must not be duplicated");
assert.ok(KIDS_SECTION_LINKS.length >= 8, "the common navigation must expose the major Kids pathways");

for (const link of KIDS_SECTION_LINKS) {
  assert.ok(link.labelAr.trim(), "Arabic navigation label missing: " + link.id);
  assert.ok(link.labelEn.trim(), "English navigation label missing: " + link.id);
  assert.ok(link.descriptionAr.trim(), "Arabic navigation description missing: " + link.id);
  assert.ok(link.descriptionEn.trim(), "English navigation description missing: " + link.id);
  assert.ok(link.href.startsWith("/kids"), "Kids navigation must stay within the Kids section: " + link.href);

  const directPagePath = "src/app/(ar)" + link.href + "/page.tsx";
  if (existsSync(directPagePath)) continue;

  const slug = link.href.slice("/kids/".length);
  const dynamicPageExists = existsSync("src/app/(ar)/kids/[slug]/page.tsx");
  assert.ok(dynamicPageExists, "missing direct page and Kids dynamic route for " + link.href);
  assert.ok(
    isRegisteredGameId(slug) || kidsContent.some(item => item.slug === slug),
    "dynamic Kids destination must resolve to a registered game or known content record: " + link.href,
  );
}

const sectionNavigation = stripComments(readFileSync("src/features/kids/components/kids-section-navigation.tsx", "utf8"));
assert.ok(sectionNavigation.includes("isRegisteredGameId(routeSlug)"), "Kids route highlighting must use the canonical own-property game ID validator");
assert.ok(!sectionNavigation.includes("routeSlug in GAME_REGISTRY"), "Kids route highlighting must not accept inherited registry properties");

// The detail surface is the route file plus the client component it renders. The client moved
// out of page.tsx into kids-detail-client.tsx on 2026-12-15 so a registered game paints its
// shell before the network answers; the registry branch, the loader call and the 404 branch
// all moved with it. These assertions are about the surface, not about which of the two files
// holds the code, so they read both in render order. Nothing is relaxed: removing the code from
// both files still fails every assertion below.
const detail = [
  stripComments(readFileSync("src/app/(ar)/kids/[slug]/page.tsx", "utf8")),
  stripComments(readFileSync("src/app/(ar)/kids/[slug]/kids-detail-client.tsx", "utf8")),
].join("\n");
assert.ok(detail.includes("Object.keys(GAME_REGISTRY).length"), "Kids detail recommendations must derive the game count from the canonical registry");
assert.ok(detail.includes("registeredGameCount"), "Kids detail recommendations must display the live registry count");
assert.ok(!detail.includes("Browse all 12 games") && !detail.includes("الألعاب الـ12"), "Kids detail recommendations must not contain a stale 12-game count");

const layout = stripComments(readFileSync("src/app/(ar)/kids/layout.tsx", "utf8"));
assert.ok(layout.includes("KidsSectionNavigation"), "the shared navigation must be rendered across Kids routes");

const landing = stripComments(readFileSync("src/app/(ar)/kids/page.tsx", "utf8"));
assert.ok(
  landing.includes("Object.keys(GAME_REGISTRY).length"),
  "the landing page game count must come from the canonical registry, not a stale hard-coded number",
);

const gameCatalog = stripComments(readFileSync("src/features/kids/components/games/games-index.tsx", "utf8"));
for (const contract of ["matchesAge", "matchesDuration", "matchesCategory", "skillAr", "skillEn", "normalizeKidsGameSearch"]) {
  assert.ok(gameCatalog.includes(contract), "game catalog must preserve age/category/duration/skill discovery: " + contract);
}

console.log("Kids navigation passed: localized labels, unique live destinations, canonical game count, and discoverability filters are consistent.");
