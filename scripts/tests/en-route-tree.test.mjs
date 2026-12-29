import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const appDir = join(root, "src", "app");
// Arabic-tree pages live in the (ar) route group; English mirrors stay under /en.
const arDir = join(appDir, "(ar)");

// The generated English tree must match its source routes exactly.
const check = spawnSync(process.execPath, ["scripts/generate-en-routes.mjs", "--check"], {
  cwd: root,
  encoding: "utf8",
});
assert.equal(
  check.status,
  0,
  [check.stdout, check.stderr].filter(Boolean).join("\n") ||
    "English route tree is out of date; run node scripts/generate-en-routes.mjs",
);

function walk(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (entry.name === "page.tsx") out.push(full);
  }
  return out;
}

const EXCLUDED = new Set(["admin", "api", "auth"]);
const publicPages = walk(arDir)
  .map((file) => relative(arDir, file).split(sep).join("/"))
  .filter((rel) => !EXCLUDED.has(rel.split("/")[0]));

assert.ok(publicPages.length > 50, "expected a substantial public route surface");

const nextConfigSource = readFileSync(join(root, "next.config.ts"), "utf8");
const edgeRedirectSource = readFileSync(join(root, "public", "_redirects"), "utf8");

// The rules the edge answers, as patterns. A source with a splat covers everything under it, which
// is how /en/lessons/* stands in for /en/lessons/:track/:slug.
const edgeRulePatterns = edgeRedirectSource
  .split("\n")
  .map((line) => line.trim())
  .filter((line) => line && !line.startsWith("#"))
  .map((line) => line.split(/\s+/)[0])
  .map((source) => new RegExp("^" + source.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\\\*/g, ".*") + "$"));

// An English URL served by a static redirect rule needs no page file: the edge answers the 308
// before any rendering happens, which is cheaper and correct where a page that only redirects is
// neither. The rule can live in next.config.ts or in the generated public/_redirects - since
// 2026-12-29 the second is preferred, because a next.config rule costs one Worker invocation per
// redirect and the edge file costs none. Either place counts; a page file plus a rule does not.
function declaredAsConfigRedirect(rel) {
  const englishPath = "/en/" + rel
    .replace(/\/page\.tsx$/, "")
    .replace(/\[([^\]]+)\]/g, ":$1");
  if (nextConfigSource.includes(`source: '${englishPath}'`)) return true;
  return edgeRulePatterns.some((pattern) => pattern.test(englishPath));
}

for (const rel of publicPages) {
  const mirror = join(appDir, "en", rel);
  if (declaredAsConfigRedirect(rel)) {
    assert.ok(!existsSync(mirror), `/${rel} is a config redirect, so an English page file must not also exist`);
    continue;
  }
  assert.ok(existsSync(mirror), `missing English mirror for /${rel}`);
  const source = readFileSync(mirror, "utf8");
  // A route with no English page sends the reader to the Arabic one instead of mirroring it,
  // because an English address answering in Arabic tells the reader the wrong thing.
  //
  // The exemption is granted on evidence rather than on the path: the file has to call
  // permanentRedirect and name the Arabic path it sends the reader to, and it must not render
  // the Arabic page component or declare English metadata. A page that quietly lost its
  // metadata export therefore cannot hide in here, which is the difference between relaxing
  // this test and sharpening it.
  // A hand-written English page: the content behind it is Arabic and a mirror of the Arabic
  // page would not be honest, so the English page is written by hand and declares its own
  // English metadata. The exemption is granted on evidence - the marker AND a metadata export -
  // so a page that quietly lost its metadata cannot hide here, and a page that merely deleted
  // its redirect without writing anything does not qualify either.
  if (source.includes("HAND-WRITTEN ENGLISH PAGE")) {
    assert.match(
      source,
      /export (const metadata|async function generateMetadata)/,
      `${rel} hand-written English page must declare its own English metadata`,
    );
    assert.doesNotMatch(source, /withEnglishLocale\(ArabicPage\)/, `${rel} hand-written English page must not render the Arabic page component`);
    assert.doesNotMatch(source, /permanentRedirect\(/, `${rel} hand-written English page must not redirect`);
    continue;
  }
  if (source.includes("permanentRedirect(")) {
    assert.match(
      source,
      /permanentRedirect\(\s*[`"']\/[^`"']*[`"']\s*\)/,
      `${rel} redirect must name the Arabic path it sends the reader to`,
    );
    assert.doesNotMatch(source, /withEnglishLocale\(ArabicPage\)/, `${rel} redirect must not render the Arabic page component`);
    assert.doesNotMatch(source, /englishRouteMetadata/, `${rel} redirect must not declare English metadata`);
    continue;
  }
  assert.match(source, /englishRouteMetadata/, `${rel} mirror must rebuild metadata for /en`);
  assert.match(source, /withEnglishLocale\(ArabicPage\)/, `${rel} mirror must render the Arabic page component in English`);
}

// No English mirror may exist for private or API routes.
//
// Auth is the one exception, and only for the sign-in page: /en/auth/login exists so an
// English reader signs in at an English URL with English chrome. The language switcher
// produced that URL by localising /auth/login, and it answered 404 until the route existed.
for (const excluded of EXCLUDED) {
  if (excluded === "en") continue;
  if (excluded === "auth") {
    assert.ok(
      existsSync(join(appDir, "en", "auth", "login", "page.tsx")),
      "the English tree must carry the sign-in page at /en/auth/login",
    );
    // /auth is Arabic-only in the generated mirror set, and the pages an English reader can reach
    // there are written by hand. The set is closed on purpose: the sign-up page, the sign-in page,
    // the password request page it links to, and the page the recovery link lands on. A fifth one
    // has to be added here deliberately rather than appear as a mirror nobody chose.
    // /en/auth/register joined the set because /auth/register answered 200 while its English
    // address answered 404, so a reader who had chosen English could not create an account.
    const englishAuth = readdirSync(join(appDir, "en", "auth")).sort();
    assert.deepEqual(
      englishAuth,
      ["forgot", "login", "register", "reset"],
      `English auth carries exactly the four pages a reader can reach, found ${englishAuth.join(", ")}`,
    );
    continue;
  }
  assert.equal(
    existsSync(join(appDir, "en", excluded)),
    false,
    `English tree must not mirror ${excluded}`,
  );
}

console.log(`en-route-tree: ok (${publicPages.length} mirrors)`);
