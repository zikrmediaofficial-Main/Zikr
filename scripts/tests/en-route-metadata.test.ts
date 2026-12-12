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
// Coverage: no English route may serve a title that is not in the reader's language.
//
// This started as three reported instances and a rule that was too kind. It accepted any
// `t(locale, "...")` call anywhere in the file as proof that the page names itself, it
// skipped a route whose Arabic page it could not find, and it read titles only inside
// literal metadata blocks. A page could therefore carry the generic site title and pass.
//
// Two shapes exist and they need different assertions:
//
//   A static page declares one title, so the title can be checked as a value, and an English
//   route is cleared by an ENGLISH_TITLES entry or by a non-Arabic title of its own.
//
//   A dynamic mirror cannot be cleared that way at all. englishTitleFor looks up a literal
//   Arabic-tree path, and /kids/[slug] has no such key, so it returns the inherited metadata
//   untouched, forever. For those routes the assertion is that the Arabic page builds a title
//   from the record: generateMetadata must exist.
//
// A guard must fail closed. A route it cannot read is a route it cannot clear, so a missing
// source file is a failure here rather than a `continue`.
//
// Known gaps are enumerated in scripts/en-title-mechanism-baseline.json rather than in a
// comment, and the list is a ratchet: adding a route to it fails, and leaving a route in it
// after it gains a mechanism fails too, so it can only shrink.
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
  for (const match of source.matchAll(/pageMetadata\(\{([\s\S]*?)\n\s*\}\)/g)) regions.push(match[1]);
  for (const match of source.matchAll(/(?:export const metadata|export const generateMetadata)[\s\S]*?\n\s*\};/g)) {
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

/** The message keys the catalogue actually defines, so a `t(locale, "key")` can be checked. */
const MESSAGE_KEYS = new Set(
  [...readFileSync(join(root, "src/lib/i18n/messages.ts"), "utf8").matchAll(/^\s*"([^"]+)":\s*\{\s*ar:/gm)].map(
    (match) => match[1],
  ),
);

/**
 * Titles a page builds rather than writes: `t(locale, "key")` or a copy object.
 *
 * Read inside the metadata declarations only. The old rule accepted a `t(...)` anywhere in
 * the file, so a page could call the catalogue for its body copy and still inherit the root
 * title; this reads the title itself.
 */
function builtTitles(source: string): { keys: string[]; expressions: number } {
  const regions: string[] = [];
  for (const match of source.matchAll(/pageMetadata\(\{([\s\S]*?)\n\s*\}\)/g)) regions.push(match[1]);
  for (const match of source.matchAll(/(?:export const metadata|export const generateMetadata)[\s\S]*?\n\s*\};/g)) {
    regions.push(match[0]);
  }
  const keys: string[] = [];
  let expressions = 0;
  for (const region of regions) {
    for (const match of region.matchAll(/title:\s*([^,\n]+)/g)) {
      const value = match[1].trim();
      if (/^["']/.test(value)) continue; // a literal, already handled
      expressions += 1;
      const key = /\bt\(locale,\s*"([^"]+)"\)/.exec(value);
      if (key) keys.push(key[1]);
    }
  }
  return { keys, expressions };
}

const baseline = JSON.parse(readFileSync(join(root, "scripts/en-title-mechanism-baseline.json"), "utf8")) as {
  routes: string[];
};
const knownGaps = new Set(baseline.routes);

const unreadable: string[] = [];
const missing: string[] = [];
for (const route of englishRoutes) {
  const source = arabicPageSource(route);
  const path = route ? "/" + route : "/";
  if (!source) {
    // Fail closed: an English route whose Arabic page we cannot read is not cleared.
    unreadable.push(path);
    continue;
  }
  const arabic = literalTitles(source).filter((title) => ARABIC.test(title));
  const entry = ENGLISH_TITLES[path];
  const ownEnglish = literalTitles(source).some((title) => title && !ARABIC.test(title));
  const built = builtTitles(source);
  const fromCatalogue = built.keys.filter((key) => MESSAGE_KEYS.has(key));
  // An ENGLISH_TITLES entry is itself a title mechanism: englishTitleFor supplies the title
  // even when the Arabic page declares nothing, so a listed route is cleared without one.
  if (entry) {
    const resolved = englishTitleFor(path, { title: arabic[0] ?? "", description: "" });
    assert.ok(
      !ARABIC.test(String(resolved.title)),
      `${path} still resolves to an Arabic title: ${String(resolved.title)}`,
    );
    assert.equal(resolved.title, entry.title, `${path} must resolve to its declared English title`);
    continue;
  }
  if (arabic.length === 0 && !ownEnglish && fromCatalogue.length === 0 && built.expressions === 0) {
    // Nothing anywhere names this page in English: it inherits the root metadata. A route in
    // the baseline is a known gap; anything else is a failure.
    if (!knownGaps.has(path)) missing.push(path + " (no title of its own)");
    continue;
  }
  if (arabic.length === 0) continue;
  {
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
assert.deepEqual(unreadable, [], `these English routes have no readable Arabic page to inherit from:\n  ${unreadable.join("\n  ")}`);
assert.deepEqual(
  missing,
  [],
  `these English routes serve an Arabic or generic <title>; declare an English one in src/lib/i18n/en-titles.ts:\n  ${missing.join("\n  ")}`,
);

// Dynamic mirrors: a path key can never cover them, so the page itself must build the title.
const dynamicRoutes = walk(enDir)
  .map((file) => relative(enDir, file).split(sep).join("/").replace(/\/?page\.tsx$/, ""))
  .filter((route) => route.includes("["));

const known = knownGaps;
const buildsItsOwnTitle: string[] = [];
const stillBlind: string[] = [];
for (const route of dynamicRoutes) {
  const source = arabicPageSource(route);
  const hasGenerator = Boolean(
    source && /export (async )?function generateMetadata|export const generateMetadata/.test(source),
  );
  const path = "/" + route;
  if (hasGenerator) buildsItsOwnTitle.push(path);
  else if (!known.has(path)) stillBlind.push(path);
}
assert.deepEqual(
  stillBlind,
  [],
  "a dynamic English mirror has no way to declare a title of its own; give the Arabic page a generateMetadata that builds it from the record:\n  " +
    stillBlind.join("\n  "),
);
// The ratchet: a route that gains a mechanism must leave the baseline, or the baseline stops
// meaning anything.
const stale = [...known].filter((path) => buildsItsOwnTitle.includes(path));
assert.deepEqual(
  stale,
  [],
  "these routes now declare their own title but are still listed as known gaps; remove them from scripts/en-title-mechanism-baseline.json:\n  " +
    stale.join("\n  "),
);
