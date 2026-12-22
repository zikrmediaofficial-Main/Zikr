import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import {
  contentTypesWithoutUrls,
  pageDeclaresNoindex,
  SITEMAP_CONTENT_TYPES,
} from "../../src/lib/seo/sitemap-content-types.ts";

// On 22 December 2026 /sitemap-content/0.xml carried zero /videos/ URLs while 120 films were
// published, and nothing failed: the builder had never emitted that type. These assertions are
// about the two ways that happens - a builder that stops emitting a declared type, and a detail
// page that becomes indexable while the sitemap keeps omitting it.

const urlsOf = (prefixes) => prefixes.map((prefix) => `https://zikrmediaofficial.dpdns.org${prefix}example`);

// Every declared type present: nothing to report.
assert.deepEqual(contentTypesWithoutUrls(urlsOf(SITEMAP_CONTENT_TYPES.map((entry) => entry.urlPrefix))), []);

// THE GUARD-PROOF. One declared type missing from a healthy-looking list of a thousand URLs must be
// named. A total cannot see this, which is why the check is per type and not a count.
const manyUrls = [
  ...Array.from({ length: 1000 }, (_, index) => `https://zikrmediaofficial.dpdns.org/hadith/bukhari/${index}`),
  ...urlsOf(SITEMAP_CONTENT_TYPES.filter((entry) => entry.type !== "duas").map((entry) => entry.urlPrefix)),
];
const missing = contentTypesWithoutUrls(manyUrls);
assert.equal(missing.length, 1);
assert.equal(missing[0].type, "duas");

// An empty list names every type, so a bake that produced nothing cannot pass as complete.
assert.equal(contentTypesWithoutUrls([]).length, SITEMAP_CONTENT_TYPES.length);

// The rule is read from the page, not from a list of route names: /videos/<slug> declares its own
// noindex, which is why films are not a declared type here.
const videosPage = readFileSync("src/app/(ar)/videos/[slug]/page.tsx", "utf8");
assert.equal(pageDeclaresNoindex(videosPage), true, "the videos detail page must still declare itself noindex");
assert.equal(
  SITEMAP_CONTENT_TYPES.some((entry) => entry.urlPrefix === "/videos/"),
  false,
  "while the film page is noindex, films must not be a declared sitemap type",
);

// If that page ever stops declaring noindex, the omission becomes a defect and this fails until
// either the builder emits film URLs or the page says why it is still out.
if (!pageDeclaresNoindex(videosPage)) {
  assert.fail("the videos detail page is indexable now, so the sitemap must emit film URLs - see SITEMAP_CONTENT_TYPES");
}

// The committed artefact must satisfy the same rule today, so a stale bake cannot hide a type that
// has quietly stopped producing URLs.
const artefact = "public/offline-content/v1/sitemap-entries.json";
if (existsSync(artefact)) {
  const baked = JSON.parse(readFileSync(artefact, "utf8"));
  const missingFromArtefact = contentTypesWithoutUrls((baked.entries ?? []).map((entry) => entry.url));
  assert.deepEqual(
    missingFromArtefact.map((entry) => entry.type),
    [],
    "the committed sitemap artefact carries no URL for a declared content type",
  );
}
