// The home route names itself.
//
// It declared `alternates: { canonical: "/" }` and nothing else, so the one tag every visitor and
// every crawler sees first came from the root default. The English mirror inherits the Arabic
// title, so a title here also needs an entry in the English map; en-route-metadata.test.ts is the
// walk that enforces that, and this test says why the home route must have one to begin with.
//
// The kids detail layout is NOT covered here: src/app/(ar)/kids/[slug]/layout.tsx already exports
// generateMetadata through getKidsContentBySlug, with noindex for a hidden slug and notFound() for
// a missing one, and scripts/tests/kids-content-visibility.test.ts holds all of that.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const read = (rel) => readFileSync(join(root, rel), "utf8");

test("the home route declares a title, not only a canonical", () => {
  const source = read("src/app/(ar)/page.tsx");
  const metadata = source.match(/export const metadata[^=]*=\s*\{[\s\S]*?\n\};/);
  assert.ok(metadata, "the home route must export metadata");
  assert.match(metadata[0], /title:/, "the home route must declare a title");
  assert.match(metadata[0], /canonical/, "the canonical must stay");
});

test("the home title names the page, because the template names the site", () => {
  const metadata = read("src/app/(ar)/page.tsx").match(/export const metadata[^=]*=\s*\{[\s\S]*?\n\};/)[0];
  assert.doesNotMatch(metadata, /ZIKR|ذِكر/, "the home title must not carry the brand the template appends");
});

test("the English mirror has a home title of its own", () => {
  const titles = read("src/lib/i18n/en-titles.ts");
  assert.match(titles, /^\s*"\/":\s*\{/m, "the English title map must carry the home route");
});
