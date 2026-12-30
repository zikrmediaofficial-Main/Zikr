/**
 * A library change must invalidate every prerendered page it can move, and must say so.
 *
 * The shelf pages are force-static with dynamicParams = false and their own generateStaticParams.
 * The admin library action revalidated /library, /content/[slug] and the sitemaps and NOT
 * /library/shelf/[shelf], so an article that changed shelf left the old page standing - and the
 * panel reported success, because it had done everything it knew to do. The list was written by
 * hand and never checked against the routes, which is why this test exists rather than a comment.
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import test from "node:test";

const ADMIN_LIBRARY = "src/features/admin/components/content-library-panel.tsx";
const APP_DIR = "src/app";

/**
 * Prerendered routes a library mutation cannot move, with the reason each is not in the list.
 * Adding a route here is a decision; forgetting one is what this test catches.
 */
const NOT_LIBRARY_CONTENT = {
  "companions/[slug]": "companions are their own corpus, not library articles",
  "seerah/[slug]": "the seerah is its own corpus",
  "tafsir/[juz]": "tafsir is its own corpus",
  "mushaf/[page]": "the mushaf is generated from the corpus, not from library rows",
  "sections/[group]": "section groups are a fixed taxonomy",
  "videos/[slug]": "a video is its own corpus, and a publish retires its own pages through the cache version bump - a library edit cannot move one",
  "dua/[slug]": "a dua is its own corpus, not a library article - a library edit cannot move one",
  "qisas/[slug]": "a qisas entry is written from the committed narrative corpus at build time, not from a\n    library row - a library edit cannot move one",
};

function walk(dir) {
  return readdirSync(dir).flatMap((entry) => {
    const full = path.join(dir, entry);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}

/** Every prerendered page route under src/app, as the path Next would revalidate. */
function prerenderedRoutes() {
  const routes = new Set();
  for (const file of walk(APP_DIR)) {
    if (!file.endsWith(`${path.sep}page.tsx`)) continue;
    const source = readFileSync(file, "utf8");
    if (!source.includes("generateStaticParams")) continue;
    if (!source.includes("force-static")) continue;
    // dynamicParams = true means the route renders on demand for a path the build did not know, so
    // there is nothing prerendered to invalidate.
    if (/dynamicParams\s*=\s*true/.test(source)) continue;
    const route = file
      .replace(`${APP_DIR}${path.sep}`, "")
      .replace(`${path.sep}page.tsx`, "")
      .replace(/^\([^)]+\)[\\/]/, "")
      .replace(/^en[\\/]/, "");
    routes.add(route);
  }
  return [...routes].sort();
}

const adminSource = readFileSync(ADMIN_LIBRARY, "utf8");

test("every prerendered route a library change can move is revalidated", () => {
  const revalidated = new Set([...adminSource.matchAll(/revalidatePath\('([^']+)'/g)].map((match) => match[1]));
  const missing = prerenderedRoutes().filter(
    (route) => !revalidated.has(`/${route}`) && !(route in NOT_LIBRARY_CONTENT),
  );
  assert.deepEqual(
    missing,
    [],
    `these prerendered routes are neither revalidated by the library action nor listed as out of scope: ${missing.join(", ")}`,
  );
});

test("the shelf pages are revalidated as a page, not as a layout", () => {
  assert.match(
    adminSource,
    /revalidatePath\('\/library\/shelf\/\[shelf\]', 'page'\)/,
    "a shelf change must invalidate the shelf route itself",
  );
});

test("the panel tells the person that shelf pages are rebuilt rather than live", () => {
  // The half that would have prevented the defect: the action now does the right thing, and the
  // person who changed the shelf can see that their change is queued rather than lost.
  assert.match(adminSource, /صفحات الرفوف/, "the success line must mention the shelf pages");
  assert.match(adminSource, /إعادة البناء|البناء القادم/, "and must say the update waits for a rebuild");
});
