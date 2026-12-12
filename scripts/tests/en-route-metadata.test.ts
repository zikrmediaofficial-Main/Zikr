import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import type { Metadata } from "next";
import { ENGLISH_TITLES, englishTitleFor } from "../../src/lib/i18n/en-titles";
import {
  englishRouteMetadata,
  withEnglishCanonical,
  type RouteProps,
} from "../../src/lib/i18n/en-route";

const base: Metadata = {
  title: "الأحاديث النبوية",
  description: "وصف",
  alternates: { canonical: "/hadith" },
  robots: { index: true, follow: true },
  openGraph: { title: "الأحاديث النبوية", description: "وصف" },
};

// Canonical moves to the English path; the hreflang pair is declared.
const english = withEnglishCanonical(base, "/hadith");
assert.equal(english.alternates?.canonical, "/en/hadith");
assert.deepEqual(english.alternates?.languages, {
  ar: "/hadith",
  en: "/en/hadith",
  "x-default": "/hadith",
});

// Everything the Arabic page declared survives.
assert.equal(english.title, base.title);
assert.equal(english.description, base.description);
assert.deepEqual(english.robots, base.robots);
assert.deepEqual(english.openGraph, base.openGraph);

// Absolute canonicals keep their path and gain the prefix.
assert.equal(
  withEnglishCanonical({ alternates: { canonical: "https://example.com/quran/2?x=1" } }, "/quran")
    .alternates?.canonical,
  "/en/quran/2",
);

// Home maps to the bare English root, not /en/.
assert.equal(withEnglishCanonical({ alternates: { canonical: "/" } }, "/").alternates?.canonical, "/en");
assert.equal(withEnglishCanonical({}, "/").alternates?.canonical, "/en");

// A page without metadata falls back to the mirror's own path.
assert.equal(withEnglishCanonical({}, "/faq").alternates?.canonical, "/en/faq");

// generateMetadata inherits the Arabic page's own generator.
const fromGenerator = await englishRouteMetadata(
  {
    generateMetadata: async (props: RouteProps) => ({
      title: (await props.params)?.slug ? "dynamic" : "static",
      alternates: { canonical: "/articles/hello" },
    }),
  },
  "/articles/[slug]",
)({ params: Promise.resolve({ slug: "hello" }) });
assert.equal(fromGenerator.alternates?.canonical, "/en/articles/hello");
assert.equal(fromGenerator.alternates?.languages?.ar, "/articles/hello");

// A static metadata export is reused as-is apart from the canonical pair.
const fromStatic = await englishRouteMetadata({ metadata: base }, "/hadith")({});
assert.equal(fromStatic.title, base.title);
assert.equal(fromStatic.alternates?.canonical, "/en/hadith");

// A page with neither export still yields a usable English canonical.
const fromNothing = await englishRouteMetadata({}, "/privacy")({});
assert.equal(fromNothing.alternates?.canonical, "/en/privacy");

// ---------------------------------------------------------------------------------------
// Coverage: no English route may serve an Arabic document title.
//
// The three reported defects were one instance each of the same thing: a page declares its
// metadata once, in Arabic, and the English mirror inherits it. Listing a title in
// ENGLISH_TITLES fixes the instance; this walk is what stops the next page being shipped
// with an Arabic title, because a new /en route with an Arabic literal fails here.
// ---------------------------------------------------------------------------------------
const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const enDir = join(root, "src", "app", "en");
const arDir = join(root, "src", "app", "(ar)");
const ARABIC = /[\u0600-\u06FF]/;

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (entry.name === "page.tsx") out.push(full);
  }
  return out;
}

const englishRoutes = walk(enDir)
  .map((file) => relative(enDir, file).split(sep).join("/").replace(/\/?page\.tsx$/, ""))
  .filter((route) => !route.includes("["));

assert.ok(englishRoutes.length > 50, "expected the whole English route surface");

function arabicPageSource(route: string): string | null {
  const file = route ? join(arDir, route, "page.tsx") : join(arDir, "page.tsx");
  return existsSync(file) ? readFileSync(file, "utf8") : null;
}

/**
 * Literal titles a page declares in its metadata, which is what the mirror inherits.
 *
 * Scoped to the metadata declarations on purpose: a `title:` inside a content array (a puzzle
 * name, an adventure) is page data, not the document title, and treating it as one asks for an
 * English title for a page that already has one.
 */
function literalTitles(source: string): string[] {
  const regions: string[] = [];
  for (const match of source.matchAll(/pageMetadata\(\{([\s\S]*?)\n\}\)/g)) regions.push(match[1]);
  for (const match of source.matchAll(/(?:export const metadata|export const generateMetadata)[\s\S]*?\n\};/g)) {
    regions.push(match[0]);
  }
  const titles: string[] = [];
  for (const region of regions) {
    for (const match of region.matchAll(/title:\s*("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')/g)) {
      titles.push(match[1].slice(1, -1));
    }
  }
  return titles;
}

const missing: string[] = [];
for (const route of englishRoutes) {
  const source = arabicPageSource(route);
  if (!source) continue;
  const arabic = literalTitles(source).filter((title) => ARABIC.test(title));
  if (!arabic.length) continue;
  const path = route ? "/" + route : "/";
  const entry = ENGLISH_TITLES[path];
  if (!entry) {
    missing.push(`${path} (${arabic[0]})`);
    continue;
  }
  const resolved = englishTitleFor(path, { title: arabic[0], description: "" });
  assert.ok(
    !ARABIC.test(String(resolved.title)),
    `${path} still resolves to an Arabic title: ${String(resolved.title)}`,
  );
  assert.equal(resolved.title, entry.title, `${path} must resolve to its declared English title`);
}
assert.deepEqual(
  missing,
  [],
  `these English routes serve an Arabic <title>; declare an English one in src/lib/i18n/en-titles.ts:\n  ${missing.join("\n  ")}`,
);

// A title that is not Arabic can still be wrong. A route with no title of its own inherits the
// root metadata and calls itself "ZIKR | Islamic Platform": an Arabic detector passes that, and
// a reader with ten tabs open cannot tell them apart. Every English route has to name itself,
// either through a declared English title, a non-Arabic title of its own, or a title built from
// the message catalogue.
const unnamed: string[] = [];
for (const route of englishRoutes) {
  const path = route ? "/" + route : "/";
  if (ENGLISH_TITLES[path]) continue;
  const source = arabicPageSource(route);
  if (!source) continue;
  const ownsEnglishLiteral = literalTitles(source).some((title) => title && !ARABIC.test(title));
  // A title can come from the message catalogue or from a bilingual copy object in the page
  // itself; both name the page without a literal in the metadata call.
  const fromCatalogue = /\bt\(locale,\s*"/.test(source);
  const fromCopyObject = /metaTitle:/.test(source) || /title:\s*(copy\[|text\.|guide\[|faq\[)/.test(source);
  if (!ownsEnglishLiteral && !fromCatalogue && !fromCopyObject) unnamed.push(path);
}
assert.deepEqual(
  unnamed,
  [],
  `these English routes name no page of their own and fall back to the generic site title:\n  ${unnamed.join("\n  ")}`,
);

// Every declared title has to be usable: English, with a description, on a real route.
for (const [path, entry] of Object.entries(ENGLISH_TITLES)) {
  assert.ok(!ARABIC.test(entry.title), `${path} declares an Arabic title`);
  assert.ok(entry.title.trim().length > 2, `${path} declares an empty title`);
  assert.ok(entry.description?.trim(), `${path} declares no English description`);
  assert.ok(!ARABIC.test(entry.description ?? ""), `${path} declares an Arabic description`);
  assert.ok(
    existsSync(join(arDir, path, "page.tsx")),
    `${path} is declared in ENGLISH_TITLES but has no page`,
  );
  assert.ok(
    existsSync(join(enDir, path, "page.tsx")),
    `${path} is declared in ENGLISH_TITLES but has no English mirror`,
  );
}

console.log(`en-route-metadata: ${englishRoutes.length} English routes, ${Object.keys(ENGLISH_TITLES).length} English titles, every route names itself, none in Arabic`);

