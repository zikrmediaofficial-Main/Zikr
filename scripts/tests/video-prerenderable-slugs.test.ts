import assert from "node:assert/strict";
import { selectRenderableVideoSlugs } from "../../src/features/videos/services/prerenderable-video-slugs";

// On 2026-12-20 the build prerendered seven published slugs whose detail read refuses them, the
// render called notFound(), and Next wrote the refusal into the asset layer: 21 documents that
// would have served a 404 from a file until the next deploy. The guard before the upload caught it.
// The rule under test is the one that keeps it from happening again: prerender what resolves.

const entries = [{ slug: "renders" }, { slug: "refused" }, { slug: "renders-too" }];
const resolvable = new Set(["renders", "renders-too"]);
const asked: string[] = [];

const result = await selectRenderableVideoSlugs(entries, async (slug) => {
  asked.push(slug);
  return resolvable.has(slug) ? { slug } : null;
});

assert.deepEqual(result.slugs, [{ slug: "renders" }, { slug: "renders-too" }], "only the slugs that resolve are prerendered");
assert.deepEqual(result.refused, ["refused"], "the refused slug is named, so the build says which page it dropped");
assert.deepEqual(asked, ["renders", "refused", "renders-too"], "every published slug is asked, so a new row is not silently skipped");

// A resolver that throws is the caller's problem, not something this turns into a refusal: a read
// that failed must never read as "this page does not exist". The page takes a failure mark before
// the list and drops the whole route when a read failed, so this function is not asked to guess.
await assert.rejects(
  selectRenderableVideoSlugs([{ slug: "boom" }], async () => {
    throw new Error("read failed");
  }),
  /read failed/,
  "a failed read must not be swallowed into a refusal",
);

// The empty list is a real answer: a route with no params prerenders nothing and renders on demand.
assert.deepEqual(await selectRenderableVideoSlugs([], async () => ({})), { slugs: [], refused: [] });

console.log("video-prerenderable-slugs: ok (resolves only what renders, names what it drops)");
