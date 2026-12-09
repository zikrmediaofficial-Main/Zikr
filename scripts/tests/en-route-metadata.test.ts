import assert from "node:assert/strict";
import type { Metadata } from "next";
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

console.log("en-route-metadata: ok");
