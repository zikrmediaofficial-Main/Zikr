// What the Worker is allowed to cache, and what it must never be.
//
// The list is the safety boundary: a path on it is served from one shared cache to every reader, so
// a page that varies by reader on it is a worse bug than the cold render it fixes. On 2026-12-19
// nine public hub roots were added because they carried 1,260 reader requests and 118 misses in the
// thirty-three minutes after a purge, and two were deliberately left out.
//
// Every assertion below carries its REASON in the failure message, not only in this comment. The
// next person to see /ramadan at a high miss rate will add it to the list, watch this go red, and
// the easiest way to green is to edit the test. The message is what has to stop them.
import assert from "node:assert/strict";

import { CACHEABLE_DETAIL_ROOTS, CACHEABLE_HUBS, cacheablePublicPath } from "../../src/lib/worker-cache-policy";

// The roots added on 2026-12-19. The reason is the whole entry: a root without one is a root nobody
// checked.
const ADDED: ReadonlyArray<{ root: string; why: string }> = [
  { root: "/", why: "force-static with revalidate false, so every reader gets the same bytes" },
  { root: "/en", why: "same page as /, English tree" },
  { root: "/sections", why: "the catalogue and its ordering come from site settings, not from the reader" },
  { root: "/en/sections", why: "same page as /sections, English tree" },
  {
    root: "/en/contact",
    why: "a client form: the served HTML is the empty form and the state lives after hydration, so it is safe ONLY while the server render carries no reader state - if this page ever renders a signed-in reader's details, take it off the list",
  },
  {
    root: "/en/tawasheeh",
    why: "a client player, same reasoning as /en/contact: the initial HTML carries no reader state - if it starts to, take it off the list",
  },
  { root: "/en/adhkar", why: "the adhkar set is identical for everyone and the counts are client-side" },
  { root: "/en/faq", why: "static questions and answers" },
  { root: "/en/knowledge", why: "static index of where to look things up" },
];

for (const { root, why } of ADDED) {
  assert.ok(
    CACHEABLE_HUBS.includes(root),
    `${root} is declared a cacheable hub because ${why}. If that is no longer true, remove it here and from CACHEABLE_HUBS together.`,
  );
  assert.equal(
    cacheablePublicPath(root),
    true,
    `${root} is on CACHEABLE_HUBS but cacheablePublicPath refuses it, so the declaration is dead weight that reads like coverage. Fix whichever of the two is wrong.`,
  );
}

// /ramadan is the reader's own month: their governorate's timings, their khatmah progress, the
// station playing while they read. force-dynamic on purpose.
for (const root of ["/ramadan", "/en/ramadan"]) {
  assert.equal(
    cacheablePublicPath(root),
    false,
    `${root} must NEVER be cached: the page renders the reader's own governorate timings, khatmah progress and station, so a cached copy is another reader's month. A high miss rate here is the cost of not serving one reader's month to another - do not add it, and do not edit this test to add it.`,
  );
  assert.ok(
    !CACHEABLE_HUBS.includes(root),
    `${root} must not be declared a hub: it varies by reader. See the refusal above for why this is not a performance decision.`,
  );
}

// Per-reader pages, at any depth: a shared cache holding one of these is a session leak.
const PRIVATE = ["/auth/login", "/profile", "/en/profile", "/admin", "/settings", "/en/settings", "/api/user/settings"];
for (const path of PRIVATE) {
  assert.equal(
    cacheablePublicPath(path),
    false,
    `${path} belongs to one reader. If a miss rate tempts you here, the answer is a cheaper render or a client fetch, never a shared cache entry.`,
  );
}

// Every declared hub has to be a path the function actually admits.
for (const hub of CACHEABLE_HUBS) {
  assert.equal(
    cacheablePublicPath(hub),
    true,
    `declared hub ${hub} is not admitted by cacheablePublicPath, so nothing is ever cached for it and the entry only looks like coverage.`,
  );
}

// The detail roots still work, including the depth limit that keeps a deeper path out.
assert.equal(cacheablePublicPath("/hadith/bukhari/1"), true);
assert.equal(cacheablePublicPath("/hadith/bukhari/1/extra"), false, "deeper than any route this app serves");
assert.equal(
  cacheablePublicPath("/kids/parent-dashboard"),
  false,
  "a per-child page sits at the same depth as the kids stories, which is why the kids root carries a slug allowlist instead of a depth alone",
);
assert.equal(cacheablePublicPath("/kids/story-honest-mistake"), true);
assert.ok(CACHEABLE_DETAIL_ROOTS.length > 0);

console.log("worker-cache-allowlist: ok - the hub roots are admitted, ramadan and per-reader pages never are");
