/**
 * A redirect must reach the edge, not the browser - and a page whose whole body is a redirect
 * should not be a page at all.
 *
 * A statically prerendered page that calls redirect() does not answer with a 3xx. Next writes the
 * redirect into the HTML as a NEXT_REDIRECT payload, the asset layer serves that HTML with a 200,
 * and the browser follows it in JavaScript. A crawler sees a 200 page with no content and a
 * script: a soft redirect, which is indexable, and worse than the 308 it was meant to be. It also
 * passes every check we have - it answers 200, it has a title, a smoke test is happy.
 *
 * That is how /en/stories, /en/lessons and /youtube were found on 19 December 2026: 200, 26,419
 * bytes, no server-timing (the asset layer, not the Worker), the generic shell, and NEXT_REDIRECT
 * with "/stories;308;" inside the body. The same redirect code in /en/stories/<slug> answered a
 * real 308, because a [slug] route renders on demand.
 *
 * The rule this test enforces, in two halves:
 *
 *   1. A page that redirects UNCONDITIONALLY is the wrong shape. Its redirect belongs in
 *      next.config.ts, where the edge answers the 308 before anything renders - no Worker
 *      invocation, no CPU, no cache entry. A page file for it is a defect even when it is
 *      dynamic, because the Worker is doing work the edge can do for free.
 *   2. A page that redirects CONDITIONALLY - it has to look at the reader, the query or the path
 *      first - must render on demand. It reads request state (cookies, headers, params,
 *      searchParams), which makes it dynamic, or it declares force-dynamic. force-dynamic alone
 *      is accepted only in that case: a static page with force-dynamic bolted on is still a page
 *      that should have been a rule.
 */
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const appDir = join(root, "src", "app");
const nextConfigSource = readFileSync(join(root, "next.config.ts"), "utf8");

function walk(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (entry.name === "page.tsx") out.push(full);
  }
  return out;
}

const REDIRECT_CALL = /(?:^|[^a-zA-Z_.])(permanentRedirect|redirect)\s*\(/m;
const READS_REQUEST_STATE = /\bcookies\s*\(|\bheaders\s*\(|searchParams|params\s*[:,}]/;
// A page whose body is nothing but a redirect - no branch, no read, nothing that could change the
// answer - is a rule wearing a page's clothes. Anything with a decision in it is a page.
const HAS_A_DECISION = /\bif\s*\(|\?[^.?]|&&|\bawait\b|\bswitch\s*\(/;

// The admin tree is out of scope, and deliberately: its pages redirect after a permission check
// that reads the session, they sit behind middleware, and a crawler never sees them. The rule is
// about public URLs, which are the ones a search engine can index as a 200 with nothing in it.
const EXCLUDED_PREFIXES = ["src/app/(ar)/admin/", "src/app/admin/", "src/app/api/"];

function main() {
  const pages = walk(appDir);
  const unconditional = [];
  const notOnDemand = [];
  let redirecting = 0;

  for (const file of pages) {
    const source = readFileSync(file, "utf8");
    if (!REDIRECT_CALL.test(source)) continue;
    const rel = relative(root, file).split(sep).join("/");
    if (EXCLUDED_PREFIXES.some((prefix) => rel.startsWith(prefix))) continue;
    redirecting += 1;

    const readsRequest = READS_REQUEST_STATE.test(source);
    const declaresDynamic = /export\s+const\s+dynamic\s*=/.test(source);
    const dynamicSegment = /\[[^\]]+\]/.test(rel);

    if (!HAS_A_DECISION.test(source)) {
      unconditional.push(rel);
      continue;
    }
    if (!declaresDynamic && !dynamicSegment && !readsRequest) notOnDemand.push(rel);
  }

  assert.ok(redirecting > 0, "expected to find the pages that redirect");

  assert.deepEqual(
    unconditional,
    [],
    [
      "these pages redirect without looking at anything first, so the redirect belongs in",
      "next.config.ts as a static rule rather than in a page:",
      ...unconditional.map((rel) => `  - ${rel}`),
      "Add it to the edge redirects in scripts/generate-surah-redirects.mjs and run the generator,",
      "then delete the page file. A rule in next.config.ts is not free: it answers with one Worker",
      "invocation per redirect, which is what this file exists to stop.",
      "A page for a pure redirect costs a Worker invocation to emit a header the edge can emit",
      "for nothing, and if it is prerendered the 308 is baked into HTML and never reaches the wire.",
    ].join("\n"),
  );

  assert.deepEqual(
    notOnDemand,
    [],
    [
      "these pages redirect conditionally but nothing makes them render on demand, so the build",
      "would bake the redirect into static HTML:",
      ...notOnDemand.map((rel) => `  - ${rel}`),
    ].join("\n"),
  );

  // A config rule and a page file for the same URL cannot both be right: the page is either dead
  // code the rule shadows, or the rule never runs. Both are silent.
  const shadowed = [];
  for (const match of nextConfigSource.matchAll(/source:\s*'([^']+)'/g)) {
    const source = match[1];
    if (!source.startsWith("/en/") && !source.startsWith("/")) continue;
    const asPath = source.replace(/^\/+/, "").replace(/:([a-zA-Z]+)/g, "[$1]");
    for (const candidate of [`${asPath}/page.tsx`]) {
      if (existsSync(join(appDir, candidate))) shadowed.push(`/${asPath} (${source})`);
    }
  }
  assert.deepEqual(
    shadowed,
    [],
    `these next.config redirects are shadowed by a page file: ${shadowed.join(", ")}`,
  );

  console.log(
    `redirect-reaches-the-edge: ok (${redirecting} redirecting pages, all conditional and rendered on demand)`,
  );
}

main();
