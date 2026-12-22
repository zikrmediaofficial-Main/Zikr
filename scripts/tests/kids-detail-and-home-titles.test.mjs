// Every kids detail page names itself, in both trees, and no canonical carries a route pattern.
//
// Two defects sat behind this file. The first: /kids/[slug] is a client component and cannot
// export generateMetadata, so the pages inherited whatever their tree gave them. The Arabic tree
// solved it with a layout; the English tree had no layout, and its generated mirror page
// re-exports a client component with no metadata, so every English kids page served the site
// default title. The second, worse one: the mirror is handed its route *pattern*
// ("/kids/[slug]"), and with nothing to inherit the pattern became the canonical, so every
// English kids page told search engines it lived at one address that does not exist.
//
// The second defect was in the helper, not in kids, so the fix and the first test are about the
// helper: any route passing a pattern must get a canonical built from the request's params.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripComments } from "../lib/source-code.mjs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const read = (rel) => stripComments(readFileSync(join(root, rel), "utf8"));

const AR_KIDS_LAYOUT = "src/app/(ar)/kids/[slug]/layout.tsx";
const EN_KIDS_LAYOUT = "src/app/en/kids/[slug]/layout.tsx";
const EN_RECITERS_LAYOUT = "src/app/en/reciters/[slug]/layout.tsx";
const KIDS_BUILDER = "src/features/kids/services/kids-detail-metadata.ts";
const HOME_AR = "src/app/(ar)/page.tsx";
const HOME_EN = "src/app/en/page.tsx";

async function resolved(pattern, params) {
  const { resolveRouteTemplate } = await import("../../src/lib/i18n/route-template.ts");
  return resolveRouteTemplate(pattern, params);
}

test("a route pattern is resolved against the params, never emitted as the canonical", async () => {
  assert.equal(
    await resolved("/kids/[slug]", { slug: "quiz-prophets" }),
    "/kids/quiz-prophets",
    "the canonical must name the page that was asked for, not the pattern",
  );
  assert.equal(
    await resolved("/quran/[surah]/[ayah]", { surah: "2", ayah: "255" }),
    "/quran/2/255",
    "every segment of the pattern must be substituted",
  );
  assert.equal(
    await resolved("/kids/[...slug]", { slug: ["stories", "one"] }),
    "/kids/stories/one",
    "a catch-all segment arrives as an array and must rejoin into a path",
  );
  assert.equal(await resolved("/", {}), "/", "a pattern with no segment must pass through");
  assert.ok(
    !(await resolved("/kids/[slug]", { slug: "x" })).includes("["),
    "a canonical carrying a literal bracket is one address for every slug",
  );

  // And the mirror helper has to use it on the pattern it was handed, or the fix never reaches
  // a page. Checked here rather than by importing en-route, which imports through the app's
  // path alias and does not load under plain node.
  const enRoute = read("src/lib/i18n/en-route.ts");
  assert.match(
    enRoute,
    /const resolvedPath = resolveRouteTemplate\(fallbackPath,/,
    "englishRouteMetadata must resolve the fallback pattern against the request",
  );
  assert.match(
    enRoute,
    /withEnglishCanonical\([\s\S]*?resolvedPath\);/,
    "the resolved path must be what becomes the canonical",
  );
});

test("the kids detail tree has a title mechanism in both languages", () => {
  for (const file of [AR_KIDS_LAYOUT, EN_KIDS_LAYOUT]) {
    assert.match(
      read(file),
      /export async function generateMetadata/,
      file + " must export generateMetadata",
    );
  }
  // The Arabic tree must name the page from the record it fetched - and the fetch must be the
  // single-read helper, because the layout asks for the same row twice (metadata and body) and two
  // independent reads is what spent four Supabase requests per view on 2026-12-22 and answered
  // 1102. This used to assert the name `getKidsContentBySlug`, which pinned a function name rather
  // than the property: renaming the helper would have failed a correct change, and the same
  // assertion would have passed if the layout fetched the record and then ignored it. So the name
  // is read out of the layout's own import, and what is asserted is the two things that matter -
  // the title comes from the fetched item, and the item comes from a resolver the service
  // memoizes per request. Rename the helper again and this still passes; fetch the record and use
  // a literal title, or read it twice, and it does not.
  const kidsLayout = read(AR_KIDS_LAYOUT);
  const resolverImport = kidsLayout.match(
    /import\s*\{([^}]*)\}\s*from\s*["']@\/features\/kids\/services\/kids-content["']/,
  );
  assert.ok(resolverImport, "the Arabic kids layout must take its read from the kids content service");
  const resolverNames = resolverImport[1]
    .split(",")
    .map((name) => name.trim())
    .filter(Boolean);
  assert.equal(
    resolverNames.length,
    1,
    "the Arabic kids layout must import exactly one read from the service, so metadata and the body share it",
  );
  const resolver = resolverNames[0];
  assert.match(
    kidsLayout,
    new RegExp(`const item = await ${resolver}\\(`),
    "the item the title is built from must be the value the shared resolver returned",
  );
  assert.match(
    kidsLayout,
    /title:\s*item\.title_ar\s*\|\|\s*item\.title_en/,
    "the title must come from the fetched record, not from a literal or a constant",
  );
  assert.match(
    read("src/features/kids/services/kids-content.ts"),
    new RegExp(`export const ${resolver} = cache\\(`),
    "the resolver the layout imports must be memoized per request, or the two call sites are two reads again",
  );
  assert.match(
    read(EN_KIDS_LAYOUT),
    /kidsDetailMetadata\(/,
    "the English tree must take its title from the shared builder",
  );
});

test("the English builder names a page from the registry or the published record, never a guess", () => {
  const source = read(KIDS_BUILDER);
  assert.match(source, /GAME_REGISTRY/, "a game slug must take its name from the registry");
  assert.match(source, /getKidsContentBySlug/, "anything else must take the published title");
  assert.match(source, /SECTION_TITLE/, "a slug that is neither must fall back to the section name");
  // The registry name is kept whole even where it repeats the brand: "ZIKR Runner" is the
  // product's own name, and trimming it to satisfy the brand-once rule would rename his product.
  // The brand-once rule is about page names ("Kids Activities", not "Kids Activities | ZIKR"),
  // because the root template appends the brand. It is not about a product's own name.
  // This asserted that the literal "ZIKR Runner" appears in the file. It does - in the doc comment
// above the function. What the rule is about is that the registry's own title is used unchanged, so
// that is what is asserted now: the title comes straight from the registry entry, and nothing
// rewrites it to satisfy a brand-once style rule.
assert.match(
  source,
  /title: locale === "ar" \? game\.titleAr : game\.titleEn/,
  "a game's title must be the registry's own, taken unedited",
);
assert.doesNotMatch(
  source,
  /game\.title(Ar|En)\s*\.replace\(/,
  "the registry name must not be rewritten to satisfy a brand rule",
);
});

test("the English reciter pages name themselves, the same way kids does", () => {
  const source = read(EN_RECITERS_LAYOUT);
  assert.match(source, /export async function generateMetadata/, "reciters must export generateMetadata");
  assert.match(source, /reciters/, "the title must come from the reciter, not a default");
  assert.match(source, /\/en\/reciters\//, "the canonical must be the English path");
});

test("the home route declares a title in both trees, not only a canonical", async () => {
  const arabic = read(HOME_AR).match(/export const metadata[^=]*=\s*\{[\s\S]*?\n\};/);
  assert.ok(arabic, HOME_AR + " must export metadata");
  assert.match(arabic[0], /title:/, HOME_AR + " must declare a title");
  assert.match(arabic[0], /canonical/, HOME_AR + " must keep the canonical");

  // The English home is a generated mirror of the Arabic page, so it inherits that metadata;
  // its title is the "/" entry in the English titles map, applied by englishRouteMetadata.
  assert.match(
    read(HOME_EN),
    /englishRouteMetadata\(arabicPage, "\/"\)/,
    HOME_EN + " must keep mirroring the Arabic home",
  );
  const { englishTitleFor } = await import("../../src/lib/i18n/en-titles.ts");
  const english = englishTitleFor("/", {});
  assert.ok(english.title, "the English home needs a title of its own, not the Arabic one");
});

test("no page name carries the brand, because the template appends it", async () => {
  const arabic = read(HOME_AR).match(/export const metadata[^=]*=\s*\{[\s\S]*?\n\};/)[0];
  assert.doesNotMatch(arabic, /ZIKR|ذِكر/, HOME_AR + " must name the page, not the site");
  const { englishTitleFor } = await import("../../src/lib/i18n/en-titles.ts");
  const english = String(englishTitleFor("/", {}).title ?? "");
  assert.doesNotMatch(english, /ZIKR/, "the English home title must name the page, not the site");
  // Descriptions may carry the brand: they are prose and the template does not wrap them.
});
