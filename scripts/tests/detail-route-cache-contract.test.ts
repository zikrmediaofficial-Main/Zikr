// The Worker entry caches the public content routes, and it caches them carefully.
//
// Measured on 2026-12-12: 1,245 requests to /hadith/* in half an hour, `cacheStatus: none`
// on every one of them — no zone rule can cache a Worker response on this zone, because the
// request is routed to the Worker first — 36,370 hadith pages behind them, and a render that
// costs two or three database reads. The cache lives in the Worker entry for that reason.
//
// Two halves. The allowlist and the reader-identity test are exercised by calling them, in
// `src/lib/worker-cache-policy.ts`, because the question "which paths may be cached" is
// answered by the function and not by reading it. The storage rules around them — success
// only, a clone, a fire-and-forget put — cannot run without a Worker runtime, so those stay
// assertions about the entry's source.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { KIDS_PUBLIC_SLUGS } from "../../src/lib/kids-public-slugs";
import {
  CACHEABLE_DETAIL_ROOTS,
  CACHEABLE_HUBS,
  cacheTtlSeconds,
  cacheablePublicPath,
  carriesReaderIdentity,
} from "../../src/lib/worker-cache-policy";
import {
  RESERVED_CACHE_KEY_PARAMS,
  publicPageCacheKey,
} from "../../src/lib/worker-cache-store";

const source = readFileSync("worker.ts", "utf8");

// ── The admitted set, enumerated ─────────────────────────────────────────────
// A literal list on purpose: a new hub or root has to be added here as well, so widening
// the cache is a change someone reads rather than a one-word edit in the policy.

assert.deepEqual(
  [...CACHEABLE_HUBS].sort(),
  [
    "/access-unavailable", "/companions", "/competitions", "/contact", "/dua",
    "/en/access-unavailable", "/en/companions", "/en/competitions", "/en/contact", "/en/dua",
    "/en/faq", "/en/hadith", "/en/kids", "/en/kids/videos", "/en/library", "/en/occasions",
    "/en/prayer-times", "/en/prophets", "/en/qibla", "/en/quran", "/en/ramadan",
    "/en/reciters", "/en/search", "/en/sections", "/en/spiritual-ai", "/en/stories",
    "/en/tasbeeh", "/en/tawasheeh", "/en/tawasheeh/poetry", "/en/videos", "/faq", "/hadith",
    "/kids/videos", "/library", "/occasions", "/prayer-times", "/prophets", "/qibla", "/quran",
    "/ramadan", "/reciters", "/search", "/sections", "/spiritual-ai", "/stories", "/tasbeeh",
    "/tawasheeh", "/tawasheeh/poetry", "/videos"
  ],
  // Widened on 2026-12-29, from twenty-four to forty-eight. The additions are the hubs that die
  // under a 16-way burst - /qibla, /prayer-times, /tasbeeh, /reciters, /tawasheeh, /faq, /contact,
  // /ramadan, /spiritual-ai and their /en twins - because each one rendered on the
  // Worker for every visitor while a route the cache already held answered in 76 ms with no
  // invocation at all. The section directory joined on 2026-12-26 for the same reason.
  "the hub set must be exactly these forty-nine, in both trees",
);

// ── How long a stored entry lives ───────────────────────────────────────────
// A day is the default because a publish retires every entry through the version token, so
// the TTL is the backstop. Two hubs are stored for minutes instead, each for a reason that is
// about the page: /occasions counts down at render time, and /search renders a 200 "unavailable"
// page when the index cannot be read, which must not sit in the cache for a day.

assert.equal(cacheTtlSeconds("/occasions"), 900, "/occasions counts down, so it lives minutes");
assert.equal(cacheTtlSeconds("/en/occasions"), 900, "the English occasions hub counts down too");
assert.equal(cacheTtlSeconds("/occasions/"), 900, "a trailing slash is the same page");
assert.equal(cacheTtlSeconds("/search"), 900, "a search render depends on index state, so it lives minutes");
assert.equal(cacheTtlSeconds("/en/search"), 900, "the English search hub too");
assert.equal(cacheTtlSeconds("/competitions"), 86_400, "competitions render fixed dates and only change on publish");
assert.equal(cacheTtlSeconds("/hadith/bukhari/1"), 86_400, "a detail page keeps the day");
assert.equal(cacheTtlSeconds("/occasions/ramadan"), 86_400, "a single occasion is a fixed date, not a countdown page");

// The two families added on 2026-12-22, with the numbers chosen for them rather than the default.
// A story page keeps the day, because its rows change only when something publishes and a publish
// retires the entry anyway. A verse page keeps six hours: its own text cannot drift, but the tafsir
// rendered beside it is edited in the database, and it must not sit here for a day while the edge
// copy of the same page has already expired.
assert.equal(cacheTtlSeconds("/stories/the-cave"), 86_400, "a story page keeps the day");
assert.equal(cacheTtlSeconds("/en/stories/the-cave"), 86_400, "the English story page too");
assert.equal(cacheTtlSeconds("/quran/1/1"), 21_600, "a verse page keeps six hours, the edge's own content TTL");
assert.equal(cacheTtlSeconds("/en/quran/2/255"), 21_600, "the English verse page too");
assert.equal(cacheTtlSeconds("/quran"), 86_400, "the Qur'an hub keeps the day: it is a catalogue, not a page with edited text on it");
assert.equal(cacheTtlSeconds("/stories"), 86_400, "the stories hub keeps the day");

assert.deepEqual(
  CACHEABLE_DETAIL_ROOTS.map((entry) => [entry.root, entry.maxDepth, entry.allowedSlugs ?? null]),
  [
    ["/hadith/", 2, null], ["/en/hadith/", 2, null],
    ["/dua/", 1, null], ["/en/dua/", 1, null],
    ["/videos/", 1, null], ["/en/videos/", 1, null],
    ["/companions/", 1, null], ["/en/companions/", 1, null],
    ["/prophets/", 1, null], ["/en/prophets/", 1, null],
    ["/library/", 2, null], ["/en/library/", 2, null],
    ["/mushaf/", 1, null], ["/en/mushaf/", 1, null],
    ["/kids/", 1, KIDS_PUBLIC_SLUGS], ["/en/kids/", 1, KIDS_PUBLIC_SLUGS],
    ["/quran/", 2, null], ["/en/quran/", 2, null],
    ["/stories/", 1, null], ["/en/stories/", 1, null],
    ["/reciters/", 1, null], ["/en/reciters/", 1, null],
  ],
  "the detail roots and their depths must be exactly these",
);

// The kids rule is an allowlist of named public slugs. The two mistakes are not comparable:
// refusing a public slug costs one uncached page, while admitting a private screen puts a child's
// page in a shared cache and serves it to a stranger. So the rule is exact matches only, an
// unrecognised slug is refused, and kids-public-slugs-match-content.test.ts fails when the bundled
// catalogue and this list drift apart in either direction.
assert.equal(KIDS_PUBLIC_SLUGS.length, 53, "the bundled kids catalogue is 53 public slugs");
assert.ok(KIDS_PUBLIC_SLUGS.includes("wudu-steps"), "the slug the old prefix list refused is listed");
assert.deepEqual([...KIDS_PUBLIC_SLUGS], [...new Set(KIDS_PUBLIC_SLUGS)], "the list carries no duplicate slugs");

// The Qur'an tree, and the depth that is deliberately refused: /mushaf/2 is a surah and is served
// (measured 200 on the live site), /mushaf/2/255 is not a route this app answers (measured 404).
assert.equal(cacheablePublicPath("/mushaf/2"), true, "a surah page is public content and is cached");
assert.equal(cacheablePublicPath("/en/mushaf/2"), true, "the English surah page is cached too");
assert.equal(cacheablePublicPath("/mushaf/2/255"), false, "a path this app does not serve stays out of the cache");
assert.equal(cacheablePublicPath("/mushaf/2/"), true, "a trailing slash normalises to the surah page");

// Every hub is admitted, and the trailing-slash form of it is admitted too.
for (const hub of CACHEABLE_HUBS) {
  assert.equal(cacheablePublicPath(hub), true, `${hub} is a public hub and must be cacheable`);
  assert.equal(cacheablePublicPath(`${hub}/`), true, `${hub}/ must normalise to the hub`);
}

// Every root is admitted at every depth it declares, in both trees.
for (const { root, maxDepth, allowedSlugs } of CACHEABLE_DETAIL_ROOTS) {
  for (let depth = 1; depth <= maxDepth; depth += 1) {
    // A root with a slug allowlist only admits paths whose first segment matches one of the
    // prefixes, so the synthetic slug has to be a prefix match for the depth case to mean
    // anything.
    const first = allowedSlugs ? allowedSlugs[0]! : "seg1";
    const segments = [first, ...Array.from({ length: depth - 1 }, (_, i) => `seg${i + 2}`)];
    const path = root + segments.join("/");
    assert.equal(cacheablePublicPath(path), true, `${path} is within ${root} at depth ${depth}`);
  }
  // And the other direction, for every root: one segment deeper than the root declares is refused.
  // Asserting only the admitted depth is how a maxDepth of 3 gets written where 2 was meant and
  // nothing notices - the path that should be refused is never asked about.
  const tooDeepFirst = allowedSlugs ? allowedSlugs[0]! : "seg1";
  const tooDeep = root + [tooDeepFirst, ...Array.from({ length: maxDepth }, (_, i) => `seg${i + 2}`)].join("/");
  assert.equal(
    cacheablePublicPath(tooDeep),
    false,
    `${tooDeep} is one segment deeper than ${root} declares and must be refused`,
  );
}

// Named cases, so the shapes that matter are visible rather than implied.
for (const path of [
  "/hadith/bukhari",
  "/hadith/bukhari/1",
  "/en/hadith/muslim/42",
  "/dua/athkar-sabah",
  "/library/fiqh/zakat",
  "/videos/scene-one",
  "/prophets/nuh",
  // The routes that were dark on 2026-12-22 while their neighbours served: measured 200 and
  // cacheStatus none, because neither family was in this allowlist at all.
  "/stories/the-cave",
  "/en/stories/the-cave",
  "/quran/1/1",
  "/en/quran/2/255",
  // The kids content pages, one case per family, all measured at 100% 5xx in the error-rate
  // guard on 2026-12-17 before the cache covered them.
  // Real slugs from the bundled catalogue, one per content kind, plus the one the old prefix list
  // refused: /kids/wudu-steps was measured dark on 2026-12-22 while its neighbours served.
  "/kids/wudu-steps",
  "/kids/story-ibrahim",
  "/kids/quiz-prophets",
  "/kids/memorize-fatiha",
  "/kids/activity-family-shukr-journal",
  "/kids/zikr-runner",
  "/kids/alexandria-taxi",
  "/en/kids/wudu-steps",
]) {
  assert.equal(cacheablePublicPath(path), true, `${path} must be cacheable`);
}

// ── The kids siblings that must never be cached ──────────────────────────────
// /kids/<slug> is one wildcard route, so a depth alone would admit every sibling of the
// content pages. These render a child's own state; a shared cache holding one of them is a
// worse bug than the 1102 this cache exists to prevent.
for (const path of [
  "/kids/parent-dashboard",
  "/kids/progress",
  "/kids/achievements",
  // /kids/videos moved off this list on 2026-12-29. The reason it was here - "renders a child's own
  // state" - is no longer true: the page is a catalogue of published kids videos and reads no
  // cookie, no header and no per-child row (getRequestLocale is locale-stable by design). Its
  // siblings below still render a child's own progress and stay refused.
  "/kids/audio",
  "/kids/games",
  "/kids/adventures",
  "/kids/puzzle",
  // A slug nobody has written yet is refused rather than admitted by a rule that cannot know it:
  // this is the direction that fails safe, and it is the case the old prefix list got wrong for a
  // real item.
  "/kids/a-screen-nobody-has-written-yet",
  "/en/kids/parent-dashboard",
  "/en/kids/progress",
  "/en/kids/achievements",
  "/en/kids/a-screen-nobody-has-written-yet",
  // A deeper kids route is not a content page either.
  "/kids/videos/scene-one",
]) {
  assert.equal(cacheablePublicPath(path), false, `${path} renders per reader or is not a content page and must never be cached`);
}

// ── The refused set, one case per class ──────────────────────────────────────

for (const path of ["/", "/admin", "/admin/video", "/api/health", "/auth/login", "/profile", "/wishlist", "/hadithx/1"]) {
  assert.equal(cacheablePublicPath(path), false, `${path} is outside every root and must never be cached`);
}

assert.equal(
  cacheablePublicPath("/library/a/b/c"),
  false,
  "a third segment under /library/ is not a route this app serves and must be refused",
);
assert.equal(
  cacheablePublicPath("/hadith/bukhari/1/extra"),
  false,
  "a third segment under /hadith/ must be refused",
);
assert.equal(
  cacheablePublicPath("/videos/a/b"),
  false,
  "/videos/ takes one slug, so a second segment must be refused",
);
assert.equal(
  cacheablePublicPath("/quran/1/1/1"),
  false,
  "a verse page is two segments; a third is not a route this app serves",
);
assert.equal(
  cacheablePublicPath("/stories/a/b"),
  false,
  "a story page is one slug, so a second segment must be refused",
);

// There is no "root with no slug is refused" case to assert, and pretending otherwise would
// be an assertion that passes for the wrong reason: every detail root's bare form is also a
// hub, and normalisePath trims the slash, so /hadith/ IS /hadith and is admitted on purpose.
// What must be refused is a bare root that is not a hub, and there are none; the equivalent
// negative is the depth cases above.
for (const root of ["/hadith/", "/dua/", "/videos/", "/library/", "/companions/"]) {
  assert.equal(
    cacheablePublicPath(root),
    true,
    `${root} normalises to the hub and must be admitted; if that ever stops being true, the hub list and the root list have drifted apart`,
  );
}

assert.equal(
  cacheablePublicPath("/en/library/a/b/c"),
  false,
  "the English tree gets the same depth limit as the Arabic one",
);

// ── The reader-identity test ─────────────────────────────────────────────────

const withHeaders = (headers: Record<string, string>) => new Request("https://zikr.test/hadith/bukhari/1", { headers });

assert.equal(carriesReaderIdentity(withHeaders({})), false, "a bare request carries no identity");
assert.equal(
  carriesReaderIdentity(withHeaders({ authorization: "Bearer token" })),
  true,
  "an authorization header means the request may render for a signed-in reader",
);
assert.equal(
  carriesReaderIdentity(withHeaders({ cookie: "sb-abc-auth-token=xyz" })),
  true,
  "a Supabase session cookie means the same",
);
assert.equal(
  carriesReaderIdentity(withHeaders({ cookie: "__session=xyz" })),
  true,
  "so does the legacy session cookie",
);
assert.equal(
  carriesReaderIdentity(withHeaders({ cookie: "theme=dark; lang=en" })),
  false,
  "a cookie that is not a session cookie does not make the request reader-specific",
);

// ── The storage rules, which need the entry's source ─────────────────────────

assert.ok(
  source.includes("caches.default"),
  "the cache must be the Worker Cache API: a zone cache rule cannot see a request that is already routed to the Worker",
);
assert.ok(
  source.includes("response.status !== 200"),
  "only a success may be stored: the 503 on these routes carries private, no-store and must never be served to the next reader",
);
assert.ok(
  source.includes("set-cookie"),
  "a response that sets a cookie belongs to one reader and must not be stored",
);
assert.ok(
  source.includes('=== "cookie"') && source.includes("vary"),
  "a Vary that names Cookie ties the response to one reader and must not be stored",
);
assert.ok(
  !source.includes("no-store") || !source.includes('control.includes("no-store")'),
  "the storage test must not read the app's own cache-control: Next writes private, no-store on every dynamic route, so testing it makes the cache inert while looking careful",
);
assert.ok(
  source.includes("cacheablePublicPath(url.pathname)"),
  "the allowlist must stay the outer gate: a page that is never considered cannot be stored whatever the identity test says",
);
assert.ok(
  source.includes("carriesReaderIdentity(request)"),
  "the identity test must be consulted on the request, before the cache is read",
);
assert.ok(
  source.includes("storable("),
  "the identity test must be a separate gate after the allowlist, not folded into it",
);
assert.ok(
  source.includes("waitUntil") && source.includes(".catch("),
  "the store must be fire-and-forget and failure-tolerant: a refused put must not turn a working render into an error",
);
// This asserted the literal "response.clone()", which is a variable name: renaming the binding to
// `sourced` - a change with no behaviour in it - turned the guard red, and a file that cloned one
// response and returned another would still have passed. What the rule is about is that the object
// stored is a clone and the object returned to the reader is the original. So the cloned binding
// and the returned binding are read out of the source and required to be the same original.
const cloned = /const\s+(\w+)\s*=\s*(\w+)\.clone\(\)/.exec(source);
assert.ok(cloned, "the stored copy must be a clone of the response, or the reader gets an empty page");
const [, copyName, originalName] = cloned;
assert.notEqual(copyName, originalName, "the clone and the original must be different bindings");
// The store now goes through storePageUnlessUnavailable, which reads a second clone to decide
// whether the render reports a failure. The invariant is unchanged and this is where it is
// enforced: the object handed to the store is the copy, and the store prepares that copy rather
// than building a response of its own.
assert.match(
  source,
  new RegExp(`storePageUnlessUnavailable\\(\\s*cache\\s*,\\s*key\\s*,\\s*${copyName}\\b`),
  "the clone must be the object handed to the cache",
);
assert.match(
  source,
  /forStorage\(\s*stored\b/,
  "the store must prepare the copy it was given, not a fresh response",
);
assert.ok(
  source.includes("storePageUnlessUnavailable"),
  "a render that reports a failure must not be stored for the page TTL, so the store cannot be a bare cache.put",
);
// Since 22 December a marked body is stored for a minute rather than never: refusing it outright
// meant a dark page cost a Worker invocation per visitor, which is the shape that produced the
// 1102s. The entry must still hand the store a way to shorten the TTL, or the minute is a number
// nothing reads.
assert.match(
  source,
  /storePageUnlessUnavailable\([^)]*ttlSeconds\)\s*=>\s*forStorage\(\s*stored\s*,\s*url\.pathname\s*,\s*ttlSeconds\s*\)/,
  "the store's TTL override must reach forStorage, so a card is stored for its own short TTL",
);
assert.match(
  source,
  new RegExp(`return\\s+withCacheHeader\\(\\s*${originalName}\\s*,`),
  "the reader must receive the original response, not the copy that was stored",
);
assert.ok(
  source.includes("x-zikr-cache"),
  "a cache hit and a miss must be distinguishable in the response, so the next measurement can prove the cache works rather than assume it",
);
// This was `source.includes("url.toString()")` until 23 December. That grep went red when the
// URL-to-key step moved out of worker.ts into publicPageCacheKey - a change that kept every
// property the message claims - and it would have stayed green for a rename or a call that passed
// the wrong URL through. The question is what the key contains, so it is asked of the builder.
{
  const version = "9.gate";
  const keyFor = (url: URL) => publicPageCacheKey(url, version).url;
  const english = new URL("https://zikrmediaofficial.dpdns.org/en/videos?tag=one");
  const arabic = new URL("https://zikrmediaofficial.dpdns.org/videos?tag=one");

  assert.notEqual(
    keyFor(arabic),
    keyFor(english),
    "the key must carry the locale and the query string: the English tree and a filtered render are different pages",
  );

  const filtered = new URL(english);
  filtered.searchParams.set("tag", "two");
  assert.notEqual(
    keyFor(filtered),
    keyFor(english),
    "an ordinary query parameter must vary the key: a filtered render is a different page from the unfiltered one",
  );

  const reserved = new URL(english);
  for (const name of Object.values(RESERVED_CACHE_KEY_PARAMS)) {
    reserved.searchParams.append(name, "1");
    reserved.searchParams.append(name, "1.gate");
  }
  assert.equal(
    keyFor(reserved),
    keyFor(english),
    "a reserved parameter must not vary the key: it belongs to the cache, not to the page",
  );

  assert.equal(
    new URL(keyFor(english)).searchParams.get(RESERVED_CACHE_KEY_PARAMS.version),
    version,
    "every key carries the version, so a deploy retires the whole set at once",
  );
}

console.log("detail-route-cache-contract: the allowlist admits exactly the public routes, refuses the rest, and no reader-specific request is cached");
