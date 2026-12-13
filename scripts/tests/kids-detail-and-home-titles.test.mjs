// Every kids detail page names itself, and the home route has a title.
//
// /kids/[slug] is a client component, so it cannot export generateMetadata, and every game and
// story under it inherited the root title: one tag for all of them. The home route declared a
// canonical and nothing else, which is the tag every visitor sees first.
//
// A title that comes from a shared default is indistinguishable from a missing one in the rendered
// HTML, so this checks the mechanism rather than a page.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const read = (rel) => readFileSync(join(root, rel), "utf8");

const AR_LAYOUT = "src/app/(ar)/kids/[slug]/layout.tsx";
const EN_LAYOUT = "src/app/en/kids/[slug]/layout.tsx";
const HOME = "src/app/(ar)/page.tsx";

test("the kids detail tree has a title mechanism in both languages", () => {
  for (const file of [AR_LAYOUT, EN_LAYOUT]) {
    const source = read(file);
    assert.match(source, /export async function generateMetadata/, `${file} must export generateMetadata`);
    assert.match(source, /kidsDetailMetadata\(/, `${file} must take its title from the shared builder`);
  }
});

test("the shared builder names a page from the registry or the published record, never a guess", () => {
  const source = read("src/features/kids/services/kids-detail-metadata.ts");
  assert.match(source, /GAME_REGISTRY/, "a game slug must take its name from the registry");
  assert.match(source, /getKidsContentBySlug/, "anything else must take the published title");
  assert.match(source, /أنشطة الأطفال/, "a slug that is neither must fall back to the section name");
});

test("the home route declares a title, not only a canonical", () => {
  const source = read(HOME);
  const metadata = source.match(/export const metadata[^=]*=\s*\{[\s\S]*?\n\};/);
  assert.ok(metadata, "the home route must export metadata");
  assert.match(metadata[0], /title:/, "the home route must declare a title");
  assert.match(metadata[0], /canonical/, "the canonical must stay");
});

test("no title here carries the brand, because the template appends it", () => {
  const home = read(HOME).match(/export const metadata[^=]*=\s*\{[\s\S]*?\n\};/)[0];
  assert.doesNotMatch(home, /ZIKR|ذِكر/, "the home title must name the page, not the site");
  // Descriptions may carry the brand: they are prose and the template does not wrap them. A
  // title may not.
  const builder = read("src/features/kids/services/kids-detail-metadata.ts");
  const titleLines = builder.split("\n").filter((line) => /title/i.test(line) && !/description/i.test(line));
  for (const line of titleLines) {
    assert.doesNotMatch(line, /ZIKR|ذِكر/, `a kids title must not carry the brand: ${line.trim()}`);
  }
});
