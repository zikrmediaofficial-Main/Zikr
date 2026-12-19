/**
 * A page whose only answer is a redirect must render on the request, not at build.
 *
 * The rule comes from four pages measured broken on production on 19 December 2026, serving
 * d9222563. Each was a page whose render threw a redirect, each was prerendered because it
 * had no parameters, and each answered with status 200 and `<html id="__next_error__">`
 * instead of a redirect:
 *
 *   /en/stories   payload NEXT_REDIRECT;replace;/stories;308;
 *   /en/lessons   the same shape
 *   /en/youtube   the same shape
 *   /duas         the same shape
 *
 * A prerendered document is a file. A file has no status to lose, so the redirect throw is
 * rendered into the document as an error and the asset layer serves that document with 200.
 * The redirect was computed correctly and then discarded with the status, which is why this
 * cannot be caught by asking a URL whether it answers: it answered.
 *
 * So the rule is narrow and it is about the shape that broke: a page file that renders no UI
 * and only redirects. A page that renders something and redirects conditionally - the
 * sign-in guards, the canonical-slug pages - is not this shape, and is request-rendered for
 * its own reasons.
 *
 * The exemption is a dynamic segment (the route is rendered per parameter at request time) or
 * an explicit `export const dynamic = "force-dynamic"`. Both are visible in the file, so the
 * next person can see which one applies rather than inferring it from a passing test.
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";

const APP = "src/app";

/**
 * Admin routes are outside this rule, and the reason is a measurement rather than a judgement:
 * the auth middleware answers them with a 307 to /auth/login before any page renders, so their
 * documents never reach a reader. Probed on production 19 December 2026: /admin/kids/analytics
 * and /admin/omnis/growth both answered 307 to /auth/login with an empty body, and both are
 * pure redirect pages in this tree. If that middleware is ever removed, the two of them become
 * the defect this file is about and this exemption has to go with it.
 */
const EXEMPT_TOP_LEVEL = new Set(["admin"]);

function walk(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (entry.name === "page.tsx") out.push(full);
  }
  return out;
}

const REDIRECT_CALL = /(?:^|[^.\w])(?:permanentRedirect|redirect)\s*\(/m;
const RENDERS_UI = /\breturn\s*\(/;
const FORCE_DYNAMIC = /export\s+const\s+dynamic\s*=\s*["']force-dynamic["']/;

const violations = [];
const redirects = [];

for (const file of walk(APP)) {
  const source = readFileSync(file, "utf8");
  if (!REDIRECT_CALL.test(source)) continue;
  const rel = relative(APP, file).split(sep).join("/");
  // The route path, with the (ar) group folded away, so an exemption names a URL segment
  // rather than a directory in this repository.
  const segments = rel.split("/").filter((segment) => !segment.startsWith("("));
  if (EXEMPT_TOP_LEVEL.has(segments[0])) continue;
  const pureRedirect = !RENDERS_UI.test(source);
  const dynamicSegment = segments.some((segment) => segment.startsWith("["));
  const requestRendered = dynamicSegment || FORCE_DYNAMIC.test(source);
  redirects.push({ rel, pureRedirect, requestRendered });
  if (!pureRedirect || requestRendered) continue;
  violations.push(
    `${rel} answers only with a redirect and is prerendered: it will be served as a 200 error ` +
      `shell instead of the redirect. Add \`export const dynamic = "force-dynamic";\` to the file.`,
  );
}

assert.deepEqual(
  violations,
  [],
  ["A prerendered redirect page is not a redirect.", ...violations].join("\n  "),
);

// A test that cannot fail proves nothing, so state what this one did look at. A file that
// stops calling redirect entirely would leave the loop above with nothing to judge and this
// suite green for the wrong reason.
assert.ok(
  redirects.length >= 3,
  `expected the tree to carry redirect pages to judge, found ${redirects.length}: ${redirects
    .map((r) => r.rel)
    .join(", ")}`,
);

const judged = redirects.filter((r) => r.pureRedirect).map((r) => r.rel);
console.log(
  `redirect-pages-are-request-rendered: ok (${redirects.length} pages call redirect, ${judged.length} answer only with one: ${judged.join(", ") || "none"})`,
);
