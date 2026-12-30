// The القصص corpus entries must reach a reader, in order, with their citations.
//
// Twelve station-based entries sat under content/narrative-corpus/stories and nothing served
// them: there was no bundle branch for the section and no route that read one. The corpus
// checkers passed the whole time, which is what an unserved corpus looks like from inside.
//
// These assertions are about the load path, not the prose: the bundle is built from the same
// script the prebuild runs, the evidence files stay out of it, the stations arrive in reading
// order, and every station carries the page it was taken from.

import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

import { buildContentBundles } from "../../scripts/build-content-bundles.mjs";
import { orderEntries } from "../../src/features/qisas/services/entry-order.ts";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const read = (rel) => readFileSync(join(root, rel), "utf8");
const readJson = (rel) => JSON.parse(read(rel));

const STORIES_DIR = "content/narrative-corpus/stories";
const BUNDLE = "public/content-bundles/story-narratives.json";
const AR_PAGE = "src/app/(ar)/qisas/page.tsx";
const SLUG_PAGE = "src/app/(ar)/qisas/[slug]/page.tsx";
const EN_PAGE = "src/app/en/qisas/page.tsx";
const EN_SLUG_PAGE = "src/app/en/qisas/[slug]/page.tsx";

/** Arabic-Indic digits are what the corpus writes; a page reference is a volume and a page. */
const PAGE_REFERENCE = /ج\s*[٠-٩0-9]+\s*ص\s*[٠-٩0-9]/;

const entries = readdirSync(join(root, STORIES_DIR))
  .filter((name) => name.endsWith(".json"))
  .map((name) => readJson(`${STORIES_DIR}/${name}`));

test("the bundle carries every entry, and only the entries", async () => {
  const bundles = await buildContentBundles();
  const rows = bundles["story-narratives.json"];
  assert.ok(Array.isArray(rows), "the stories branch must write a bundle");
  assert.equal(rows.length, entries.length, "one row per entry");
  assert.equal(rows.length, 12, "the corpus has twelve entries");

  // The sources/ directory is the stored tafsir page text the entries were written on. It is
  // evidence, not copy: shipping it would put page scans in front of a reader as narrative.
  for (const row of rows) {
    assert.ok(row.slug, "every row is an entry with a slug");
    assert.ok(Array.isArray(row.stations) && row.stations.length > 0, `${row.slug} has stations`);
    assert.equal(row.pages, undefined, `${row.slug} is an entry, not a stored source file`);
  }

  // The committed bundle is what the prebuild writes, so a reader is served the tree as it is
  // rather than a copy that drifted.
  const committed = readJson(BUNDLE);
  assert.deepEqual(committed, JSON.parse(JSON.stringify(rows)), "the committed bundle is stale");
});

test("the index takes the corpus order when an entry carries one, and the slug when it does not", () => {
  // The corpus lane is adding a top-level `order` to the twelve entries. The index must read in
  // that order the moment an entry carries one, and must not depend on all twelve carrying it.
  const ordered = orderEntries([
    { slug: "z-last", order: 1 },
    { slug: "a-no-order" },
    { slug: "b-no-order" },
    { slug: "y-second", order: 2 },
  ]);
  assert.deepEqual(
    ordered.map((entry) => entry.slug),
    ["z-last", "y-second", "a-no-order", "b-no-order"],
    "ordered entries first, in their order; the rest by slug",
  );

  // An entry with no order is not order 0: a missing field must not jump the queue.
  assert.deepEqual(
    orderEntries([{ slug: "b" }, { slug: "a", order: 5 }]).map((entry) => entry.slug),
    ["a", "b"],
  );

  // Sorting a copy: the caller's array is the bundle's row order and stays as it was.
  const input = [{ slug: "b" }, { slug: "a" }];
  orderEntries(input);
  assert.deepEqual(input.map((entry) => entry.slug), ["b", "a"], "orderEntries must not mutate");

  // The corpus is either wholly ordered or wholly not, and this assertion has to hold in both
  // states: the field is being added by the corpus lane, so a test that goes red the moment it
  // lands would describe the day it was written instead of the rule.
  //
  // The real failure is the partial set. Half the entries carrying an order does not look like a
  // bug on the page: the ordered ones sort ahead of the rest and the section quietly reads in two
  // systems at once, which is why this is the state that must be caught rather than tolerated.
  const withOrder = entries.filter((entry) => typeof entry.order === "number");
  assert.ok(
    withOrder.length === 0 || withOrder.length === entries.length,
    `the order field is half applied: ${withOrder.length} of ${entries.length} entries carry one`,
  );

  // Either way the index carries every entry exactly once, and with no field at all it reads by
  // slug: the fallback is a fact, not a guess.
  const indexed = orderEntries(entries);
  assert.deepEqual(
    indexed.map((entry) => entry.slug).sort(),
    entries.map((entry) => entry.slug).sort(),
    "the index must carry every entry exactly once",
  );
  if (withOrder.length === 0) {
    assert.deepEqual(
      indexed.map((entry) => entry.slug),
      [...entries].sort((a, b) => a.slug.localeCompare(b.slug)).map((entry) => entry.slug),
      "with no order field the index reads by slug",
    );
  }
});

test("every entry reads in order, with no gap and no repeat", () => {
  for (const entry of entries) {
    const orders = entry.stations.map((station) => station.order);
    assert.deepEqual(
      orders,
      [...Array(entry.stations.length)].map((_, index) => index + 1),
      `${entry.slug} stations are not ordered 1..${entry.stations.length}`,
    );
    for (const station of entry.stations) {
      assert.ok(station.title?.trim(), `${entry.slug} station ${station.order} needs a title`);
      assert.ok(station.body?.trim(), `${entry.slug} station ${station.order} needs a body`);
      assert.ok(station.section_type, `${entry.slug} station ${station.order} needs a type`);
    }
  }
});

test("every station carries the page it was taken from", () => {
  // The one exception the corpus schema allows is a `lessons` station: it is editorial, not
  // reported, and it says so at its end. Nothing else may go uncited.
  const uncited = [];
  for (const entry of entries) {
    for (const station of entry.stations) {
      if (PAGE_REFERENCE.test(station.body)) continue;
      if (station.section_type === "lessons") continue;
      uncited.push(`${entry.slug} #${station.order}`);
    }
  }
  assert.deepEqual(uncited, [], "stations without a citation");

  for (const entry of entries) {
    assert.ok(Array.isArray(entry.sources) && entry.sources.length > 0, `${entry.slug} needs a source`);
    for (const source of entry.sources) {
      assert.ok(source.work?.trim(), `${entry.slug} source needs a work`);
      assert.ok(source.locator?.trim(), `${entry.slug} source needs a locator`);
    }
  }
});

test("the entry page renders the stations in order and shows the body as written", () => {
  const source = read(SLUG_PAGE);
  assert.match(source, /story\.stations\.map\(/, "the page must render every station");
  assert.match(source, /whitespace-pre-line/, "the body is shown as written, not reflowed");
  assert.match(source, /station\.body/, "the page must print the station body");
  assert.match(source, /station\.order/, "the page must print the reading position");
  assert.match(source, /dir="rtl"/, "the Arabic body keeps its direction on both trees");
  // The citation is inside the body text, so the page must not strip or re-wrap it.
  assert.doesNotMatch(source, /station\.body\.replace\(/, "the body must not be rewritten");
});

test("the section type chip can never fall back to the raw key", () => {
  // The same file the build check reads, so a new section_type in the corpus is a red gate
  // rather than a chip reading "outcome" on an Arabic page.
  const labels = readJson("src/features/prophets/section-type-labels.json");
  const types = new Set(entries.flatMap((entry) => entry.stations.map((s) => s.section_type)));
  for (const type of types) {
    assert.ok(labels.ar[type], `no Arabic label for ${type}`);
    assert.ok(labels.en[type], `no English label for ${type}`);
  }
  assert.match(read(SLUG_PAGE), /section-type-labels\.json/, "the page reads the shared label file");
});

test("the route pair exists in both trees and is pre-rendered", () => {
  for (const file of [AR_PAGE, SLUG_PAGE, EN_PAGE, EN_SLUG_PAGE]) {
    const source = read(file);
    assert.match(source, /export const dynamic = "force-static"/, `${file} must be rendered at build`);
    assert.match(source, /resource-gate:\s*cost requests=\d+ bytes=\d+/, `${file} must declare its cost`);
  }
  // The English twins are generated mirrors, not hand-written pages: the generator rewrites
  // them and `--check` fails the prebuild when they drift.
  for (const file of [EN_PAGE, EN_SLUG_PAGE]) {
    assert.match(read(file), /Generated by scripts\/generate-en-routes\.mjs/, `${file} must be a mirror`);
  }
  assert.match(read(SLUG_PAGE), /generateStaticParams/, "every entry is a page before the first visitor");
});

test("the stories section links to the new section", () => {
  assert.match(read("src/app/(ar)/stories/page.tsx"), /href="\/qisas"/, "/stories must link to /qisas");
  assert.match(read("src/app/en/stories/page.tsx"), /href="\/qisas"/, "/en/stories must link to /qisas");
});

console.log("qisas stories reach a reader: ok");
