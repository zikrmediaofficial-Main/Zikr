// A build reads each prerendered detail row about ten times: the layout reads the title, the page
// reads the row, metadata resolves before the page does, and each locale renders the route on its
// own. React `cache()` only dedupes inside one render, so on 2026-12-17 a heavy build issued ~1,051
// single-row reads against 104 published videos.
//
// `src/lib/build-scoped-cache.ts` memoises those reads for the life of the build and nothing more.
// These assertions are about the three properties that make that safe: it does nothing outside a
// build, it collapses concurrent reads into one, and a failure is not remembered as an answer.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import {
  buildScopedCacheReport,
  buildScopedFetch,
  isPerItemRead,
  resetBuildScopedCacheForTests,
} from "../../src/lib/build-scoped-cache";

function withPhase<T>(phase: string | undefined, run: () => Promise<T>): Promise<T> {
  const previous = process.env.NEXT_PHASE;
  if (phase === undefined) delete process.env.NEXT_PHASE;
  else process.env.NEXT_PHASE = phase;
  return run().finally(() => {
    if (previous === undefined) delete process.env.NEXT_PHASE;
    else process.env.NEXT_PHASE = previous;
  });
}

// ── Outside a build it must not exist ────────────────────────────────────────
await withPhase(undefined, async () => {
  resetBuildScopedCacheForTests();
  let loads = 0;
  const read = () => buildScopedFetch("anon /rest/v1/videos?slug=eq.x&limit=1", async () => {
    loads += 1;
    return "row";
  });
  await read();
  await read();
  assert.equal(loads, 2, "outside a production build every read must reach the database");
});

// ── Simultaneous reads share one in-flight request during build ───────────────
await withPhase("phase-production-build", async () => {
  resetBuildScopedCacheForTests();
  let loads = 0;
  const read = () => buildScopedFetch("public-content public-service /rest/v1/site_settings?select=key,value", async () => {
    loads += 1;
    await new Promise(resolve => setTimeout(resolve, 10));
    return { seo: { title: "ZIKR" } };
  });

  const results = await Promise.all(Array.from({ length: 32 }, () => read()));
  assert.equal(loads, 1, "simultaneous prerender reads for the same public query share one origin request");
  assert.equal(results.length, 32);
  assert.ok(results.every(result => result.seo?.title === "ZIKR"));
});

// ── Inside a build, one row is read once ─────────────────────────────────────
await withPhase("phase-production-build", async () => {
  resetBuildScopedCacheForTests();
  let loads = 0;
  const path = "/rest/v1/videos?select=title,description&slug=eq.x&published=eq.true&limit=1";
  const read = () => buildScopedFetch(`anon ${path}`, async () => {
    loads += 1;
    return "row";
  });

  const first = await read();
  const second = await read();
  await read();
  assert.equal(loads, 1, "repeated reads of the same row must share one fetch");
  assert.equal(first, "row");
  assert.equal(second, "row");

  // A different slug is a different row and must still be read.
  await buildScopedFetch("anon /rest/v1/videos?slug=eq.y&limit=1", async () => {
    loads += 1;
    return "other";
  });
  assert.equal(loads, 2, "the memo is per item, not per table");
});

// ── A failure is not an answer ───────────────────────────────────────────────
await withPhase("phase-production-build", async () => {
  resetBuildScopedCacheForTests();
  let attempts = 0;
  const read = () => buildScopedFetch("anon /rest/v1/duas?slug=eq.z&limit=1", async () => {
    attempts += 1;
    if (attempts === 1) throw new Error("database said nothing");
    return "row";
  });

  await assert.rejects(read, /database said nothing/);
  assert.equal(await read(), "row", "a rejected read must be retried, not remembered");
  assert.equal(attempts, 2);
});

// ── Shared public datasets are read once across prerendered pages ─────────────
// The four chrome settings are identical on every route. A production build used to
// read that same site_settings query again for each static page because the D1 cache
// is Worker-only and React cache is render-scoped. The request wrapper now routes
// allowlisted public reads through this build-only memo.
await withPhase("phase-production-build", async () => {
  resetBuildScopedCacheForTests();
  let loads = 0;
  const settingsPath = '/rest/v1/site_settings?select=key,value&key=in.("seo","social","site_experience","section_visibility")';
  const serviceKey = `public-content public-service ${settingsPath}`;
  const readSettings = () => buildScopedFetch(serviceKey, async () => {
    loads += 1;
    return { seo: { title: "ZIKR" }, social: null, site_experience: null, section_visibility: null };
  });

  for (let page = 0; page < 40; page += 1) {
    const settings = await readSettings();
    assert.equal(settings.seo?.title, "ZIKR", "each prerendered page receives the same public settings");
  }
  assert.equal(loads, 1, "the shared site_settings query is read once for the build process");

  // Roles remain isolated even when the URL is identical.
  const anonKey = `public-content public-anon ${settingsPath}`;
  await buildScopedFetch(anonKey, async () => {
    loads += 1;
    return { seo: { title: "anon" } };
  });
  assert.equal(loads, 2, "an anon read never receives the service-scoped cached body");
});

// The request wrapper must apply the build memo only to explicitly opted-in
// public GET reads, after determining the real role and before reaching the origin.
const supabaseServerSource = readFileSync("src/lib/supabase/server.ts", "utf8");
assert.ok(
  supabaseServerSource.includes('init?.contentCache === "public"') &&
    supabaseServerSource.includes("public-content ${roleScope} ${path}") &&
    supabaseServerSource.includes("return buildScopedFetch("),
  "only opted-in public GET reads must pass through the build-scoped memo",
);

// ── A Supabase quota refusal is not retried for every prerendered route ────────
// A 402 is a stable plan/quota denial for this build. Repeating the same request
// cannot recover it and only adds more traffic and log volume. Ordinary transient
// failures remain retryable (the test above covers that contract).
await withPhase("phase-production-build", async () => {
  resetBuildScopedCacheForTests();
  let attempts = 0;
  const read = () => buildScopedFetch("public-service /rest/v1/site_settings?select=key,value", async () => {
    attempts += 1;
    throw new Error('Supabase REST 402: {"message":"project quota exceeded"}');
  });

  await assert.rejects(read, /Supabase REST 402/);
  await assert.rejects(read, /Supabase REST 402/);
  await assert.rejects(read, /Supabase REST 402/);
  assert.equal(attempts, 1, "a repeated quota refusal must not hit Supabase again during this build");
});

// ── The public-content opt-in is the build memo boundary ──────────────────────
// The wrapper is explicit: only public corpus reads carry contentCache=public.
// It covers public tables outside the Worker's persistent D1 allowlist without
// widening that D1 cache or touching user/admin reads.
const publicContentMarkerSource = readFileSync("src/lib/supabase/server.ts", "utf8");
assert.ok(
  publicContentMarkerSource.includes('init?.contentCache === "public"') &&
    publicContentMarkerSource.includes("public-content ${roleScope} ${path}"),
  "only explicitly marked public GET reads must enter the build-scoped memo",
);
assert.ok(
  publicContentMarkerSource.includes("const roleScope = serviceKey && apiKey === serviceKey ? \"service\" : \"anon\""),
  "the build memo must separate anon and service-role reads by exact key identity",
);

// ── The shape it is allowed to touch ─────────────────────────────────────────
assert.equal(
  isPerItemRead("/rest/v1/videos?select=title,description&slug=eq.x&published=eq.true&limit=1"),
  true,
  "the videos layout's own read is the shape this exists for",
);
assert.equal(
  isPerItemRead("/rest/v1/videos?select=*&slug=eq.x&published=eq.true&or=(metadata->>audience.is.null)&limit=1"),
  true,
  "getVideoBySlug is the same shape",
);
assert.equal(
  isPerItemRead("/rest/v1/hadiths?select=id&published=eq.true&order=created_at.desc&limit=150&offset=0"),
  false,
  "a paged list read must never be memoised",
);
assert.equal(
  isPerItemRead("/rest/v1/videos?select=id&published=eq.true&limit=60"),
  false,
  "a capped list read is not a per-item read",
);
assert.equal(
  isPerItemRead("/rest/v1/videos?slug=eq.x"),
  false,
  "without limit=1 this is a filtered list, not one row",
);

// ── The coverage report groups by shape, not by item ────────────────────────
await withPhase("phase-production-build", async () => {
  resetBuildScopedCacheForTests();
  const shape = (slug: string) =>
    `anon /rest/v1/videos?select=*&slug=eq.${slug}&published=eq.true&limit=1`;

  for (const slug of ["a", "b", "c"]) {
    await buildScopedFetch(shape(slug), async () => slug);
    await buildScopedFetch(shape(slug), async () => slug);
  }

  const report = buildScopedCacheReport();
  assert.equal(report.length, 1, "three videos are one shape, so the report must be one line");
  assert.equal(report[0].reads, 6, "every read is counted");
  assert.equal(report[0].stored, 3, "one fetch per item");
  assert.equal(report[0].hits, 3, "the second read of each item is a hit");
  assert.match(report[0].shape, /slug=eq\.\*/, "the shape masks the slug so items group together");
});

// ── Nothing a per-item read touches can differ between two renders ──────────
// The trade the memo makes is that the first read of a row is what the rest of the build sees.
// That is only safe while a per-item read is a pure function of the row: no clock in the filter,
// no reader identity in the request. This scans the source so the claim is enforced rather than
// asserted - if someone adds a per-item read that depends on `now()`, this fails and the matcher
// gets revisited before the memo quietly serves a stale row.
// ripgrep is a deliberate dependency of this scan: a hand-rolled walker over 5,000 files would be
// slower and would silently scan less. When it is missing the failure has to say so - the runner on
// 2026-12-17 failed here with `spawnSync rg ENOENT`, which reads like a code defect and is not one.
function requireRipgrep(): void {
  try {
    execFileSync("rg", ["--version"], { encoding: "utf8" });
  } catch {
    throw new Error("ripgrep is required for this test (rg was not found on PATH); install it in the step that runs the suite");
  }
}
requireRipgrep();

const perItemSources = execFileSync("rg", ["-l", "slug=eq\\.", "src", "--glob", "*.ts", "--glob", "*.tsx"], {
  encoding: "utf8",
})
  .split("\n")
  .filter(Boolean);

assert.ok(perItemSources.length > 5, "the scan must actually find the detail reads");

for (const file of perItemSources) {
  const source = readFileSync(file, "utf8");
  for (const line of source.split("\n")) {
    if (!line.includes("slug=eq.")) continue;
    assert.doesNotMatch(
      line,
      /now\(\)|gt\.now|lt\.now|expires_at=gt|expires_at=lt/,
      `${file}: a per-item read filtered by the clock would make the build memo unsafe`,
    );
  }
}

console.log("Build-scoped cache contract passed.");
