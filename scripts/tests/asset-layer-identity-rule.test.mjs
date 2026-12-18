import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

/**
 * The asset layer freezes what is the same for everyone.
 *
 * The extractor used to publish only timeless pages, and that rule is why 146 public routes render
 * at the Worker on every view - on a cold request some of them die at the CPU limit. The policy is
 * now that every public route gets a file and revalidate decides only when the refreshing deploy
 * runs. What must still keep a page off the layer is identity: a page that sets a cookie or is
 * marked private belongs to one visitor, and a file served to everyone would hand them the same one.
 *
 * This test builds a fake build with one of each and holds the extractor to it. It is the guard on
 * the rule that decides whether this change is safe, so it has to fail if the rule is loosened.
 */

const EXTRACTOR = "scripts/extract-prerendered-html.mjs";

// The extractor refuses a cache entry that does not carry a whole document, so the fixture carries
// enough of one: a short string would be counted as a failed entry and the test would prove nothing.
const html = (title) =>
  `<!DOCTYPE html><html lang="ar" dir="rtl"><head><title>${title}</title>` +
  `<meta name="description" content="${title} — صفحة اختبار للطبقة الثابتة"></head><body><main>` +
  `<h1>${title}</h1><p>نص كافٍ ليكون مستندًا كاملًا يحمله مدخل الذاكرة، لا سلسلة قصيرة يرفضها الاستخراج.</p>` +
  `</main></body></html>`;

const root = join(mkdtempSync(join(tmpdir(), "asset-layer-")), ".open-next");
mkdirSync(join(root, "server-functions/default/.next"), { recursive: true });
writeFileSync(
  join(root, "server-functions/default/.next/prerender-manifest.json"),
  JSON.stringify({
    version: 4,
    routes: {
      "/": { initialRevalidateSeconds: 300 },
      "/videos": { initialRevalidateSeconds: 300 },
      "/admin": { initialRevalidateSeconds: 300 },
      "/private-page": { initialRevalidateSeconds: 300 },
    },
    // A dynamic route is a pattern, never a key, so its concrete pages can only be recognised by
    // matching. /videos itself was missed on the first run of this policy for exactly that reason.
    dynamicRoutes: { "/videos/[slug]": { route: "/videos/[slug]", page: "/videos/[slug]" } },
  }),
);

const cacheDir = join(root, "cache/BUILDID/route-cache/APP_PAGE/hash/$");
mkdirSync(cacheDir, { recursive: true });
const entry = (name, body) => {
  const file = join(cacheDir, `${name}.cache`);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(body));
};
entry("videos", { html: html("فيديوهات"), meta: { headers: { "cache-control": "public" } } });
entry("admin", { html: html("إدارة"), meta: { headers: {} } });
entry("private-page", { html: html("خاصة"), meta: { headers: { "Set-Cookie": "sb-session=abc; Path=/" } } });
entry("videos/a-film", { html: html("فيلم"), meta: { headers: {} } });
// The homepage is stored as index.cache, not as an empty route path.
entry("index", { html: html("الرئيسية"), meta: { headers: {} } });

const result = spawnSync(process.execPath, [EXTRACTOR, "--root", root, "--guard", "report"], {
  encoding: "utf8",
});
assert.equal(result.status, 0, `extractor failed:\n${result.stdout}${result.stderr}`);
const report = JSON.parse(result.stdout.slice(result.stdout.indexOf("{")));

// 1. The policy change itself: a route that revalidates now gets a file, and the run says so.
assert.equal(
  report.written.some((path) => path.startsWith("videos")),
  true,
  `a revalidating public route was not frozen: ${JSON.stringify(report.written)}`,
);
assert.ok(report.frozenRevalidating >= 1, "the run must say how many revalidating routes it froze");

// 2. Identity, not freshness, keeps a page off the layer, and the run names the reason.
assert.equal(
  report.written.some((path) => path.startsWith("private-page")),
  false,
  "a page whose response sets a cookie was frozen and would be served to every visitor",
);
assert.ok(report.skippedIdentity >= 1, "the cookie-setting route has to be counted as skipped for identity");

// 3. A route family that is never public stays off the layer.
assert.equal(
  report.written.some((path) => path.startsWith("admin")),
  false,
  "an admin route was written to the asset layer",
);
assert.ok(report.skippedNotPublic >= 1, "the admin route has to be counted as skipped for not being public");

// 4. The rule is printed, so a reader does not have to infer it from the counts.
assert.match(report.identityRule ?? "", /no cookie/i, "the run must state the identity rule in words");

// 5. A concrete page of a dynamic route is frozen too. It is in no manifest route key, so an
//    exact-key rule leaves it on the Worker - which is how /videos was missed the first time.
assert.equal(
  report.written.some((path) => path.startsWith("videos/a-film")),
  true,
  `a page of a dynamic route was not frozen: ${JSON.stringify(report.written)}`,
);

// 6. The root page. It arrives from the cache as "index", and a file at index.html is the only thing
//    that answers a request for / - the first preview run had none, so the homepage 404'd.
assert.equal(
  report.written.includes("index.html"),
  true,
  `the homepage was not written as index.html: ${JSON.stringify(report.written)}`,
);

console.log(
  `asset-layer identity rule: ${report.written.length} frozen (${report.frozenRevalidating} revalidating), ` +
    `${report.skippedIdentity} skipped for identity, ${report.skippedNotPublic} skipped as not public`,
);
