import assert from "node:assert/strict";
import { getCatalogItemKey } from "../../src/lib/navigation/catalog";

// Exercise the public read with a saved pre-move row. Intercept the database
// request before importing the service; no real account or network is used.
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://supabase.invalid";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "local-test-key";
const originalFetch = globalThis.fetch;
const saved = { visibility: { memorization: false, articles: true, library: false, conquests: false, plans: false, poetry: false }, order: ["articles", "memorization", "wird"] };
globalThis.fetch = async (input) => {
  const url = new URL(String(input));
  assert.equal(url.origin, "https://supabase.invalid");
  assert.equal(url.searchParams.get("key"), "eq.section_visibility");
  return Response.json([{ value: saved }]);
};
try {
  const { getSectionVisibility, getSectionDisplayOrder } = await import("../../src/features/site-content/services/site-content");
  const visibility = await getSectionVisibility();
  const guidedHrefs = ["/quran", "/adhkar", "/wird/memorization"];
  assert.deepEqual(guidedHrefs.filter((href) => visibility[getCatalogItemKey(href)] !== false), ["/quran", "/adhkar"]);
  assert.equal(visibility[getCatalogItemKey("/library")], true);
  for (const href of ["/library/knowledge", "/battles/conquests", "/wird/plan", "/tawasheeh/poetry"]) {
    assert.equal(visibility[getCatalogItemKey(href)], false, href);
  }
  assert.deepEqual((await getSectionDisplayOrder()).slice(0, 3), saved.order);
} finally {
  globalThis.fetch = originalFetch;
}
