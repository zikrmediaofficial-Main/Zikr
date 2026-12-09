// Locks the Ramadan/occasions surfacing so a later catalog edit cannot quietly
// drop the season pages out of the home page, the mobile More drawer, the footer
// or the sitemap again (they were live but unlisted before 2026-12-02).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
const catalog = read("src/lib/navigation/catalog.ts");
const mobileNav = read("src/components/layout/mobile-nav.tsx");
const homePage = read("src/app/(ar)/page.tsx");
const footer = read("src/components/layout/footer.tsx");
const site = read("src/lib/site.ts");

// The seven-section structure put the season pages inside the worship section
// instead of a standalone seasons group; they must still be listed in the
// catalog so they inherit the home grid, /sections and the More drawer.
assert.match(catalog, /id: 'worship'/, "the catalog must keep the worship section");

const worshipGroup = catalog.slice(catalog.indexOf("id: 'worship'"), catalog.indexOf("id: 'know'"));
assert.ok(worshipGroup.length > 0, "the worship section must sit before the know section");
for (const href of ["/occasions", "/ramadan"]) {
  assert.ok(
    worshipGroup.includes(`href: '${href}'`),
    `${href} must live inside the worship section so it inherits the home grid, /sections and the More drawer`,
  );
}

for (const href of ["/occasions", "/ramadan"]) {
  assert.ok(homePage.includes(`href: '${href}'`), `the home page seasons band must link ${href}`);
  assert.ok(footer.includes(`"${href}"`), `the footer must link ${href}`);
  assert.ok(site.includes(`path: "${href}"`), `${href} must be in appRoutes so it reaches the sitemap`);
}

assert.ok(
  mobileNav.includes('href="/sections"'),
  "the mobile More drawer must link the /sections index, or the full section list is desktop-only",
);
assert.ok(
  !catalog.includes("href: '/duas'") && !catalog.includes("href: '/youtube'"),
  "redirect aliases must stay out of the catalog",
);

console.log("Seasons navigation contract passed.");
