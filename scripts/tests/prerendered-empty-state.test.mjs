import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// A published page is frozen until the next deploy. This test holds the guard that stops a page
// from being published with its empty state baked in, and it holds the guard to a broken build
// rather than to a green one: the failure it exists for only appears when the data read fails.

const CONFIG_PATH = "config/prerendered-content-markers.json";
const config = JSON.parse(readFileSync(CONFIG_PATH, "utf8"));
const GUARD = "scripts/verify-prerendered-content.mjs";
const EXTRACTOR = "scripts/extract-prerendered-html.mjs";

// The config names the component that renders each marker. If the component's empty state is
// reworded, the guard would match text that can no longer appear and pass everything, so the
// config has to keep pointing at real text.
for (const page of config.pages) {
  const source = readFileSync(page.source, "utf8");
  for (const entry of page.markers) {
    assert.ok(
      source.includes(entry.marker),
      `${page.route}: marker "${entry.label}" is not in ${page.source}; update the config or the guard checks nothing`,
    );
  }
}

const firstPage = config.pages[0];

function buildBuild({ html }) {
  const root = join(mkdtempSync(join(tmpdir(), "prerender-empty-")), ".open-next");
  mkdirSync(join(root, "server-functions/default/.next"), { recursive: true });
  writeFileSync(
    join(root, "server-functions/default/.next/prerender-manifest.json"),
    JSON.stringify({
      version: 4,
      routes: { [firstPage.route]: { initialRevalidateSeconds: false } },
      dynamicRoutes: {},
    }),
  );
  const cacheDir = join(root, "cache/BUILDID/route-cache/APP_PAGE/hash/$");
  mkdirSync(cacheDir, { recursive: true });
  writeFileSync(join(cacheDir, "quran.cache"), JSON.stringify({ html, revalidate: false, meta: { headers: {} } }));
  return root;
}

function extract(root) {
  const result = spawnSync(process.execPath, [EXTRACTOR, "--root", root, "--guard", "report"], {
    encoding: "utf8",
  });
  assert.equal(result.status, 0, `extractor failed: ${result.stdout}${result.stderr}`);
  return result;
}

function guard(root, extraArgs = []) {
  return spawnSync(process.execPath, [GUARD, "--root", root, ...extraArgs], { encoding: "utf8" });
}

const marker = firstPage.markers[0].marker;

// 1. The build that failed: the corpus read did not produce the catalog and the page rendered
// its empty state. The extractor publishes it as a file, and the guard must refuse the deploy.
const brokenRoot = buildBuild({
  html:
    `<!DOCTYPE html><html lang="ar" dir="rtl"><head><title>القرآن الكريم</title></head><body>` +
    `<main><h1>القرآن الكريم</h1><div class="card"><p>${marker}</p><p>يرجى المحاولة لاحقًا</p></div></main>` +
    `<!-- the bundled corpus read failed at build, so this page baked its empty state -->` +
    `</body></html>`,
});
extract(brokenRoot);
const broken = guard(brokenRoot);
assert.equal(broken.status, 1, `guard passed a page that baked its empty state:\n${broken.stdout}`);
assert.match(broken.stdout, /quran\.html/, "the refusal has to name the file it found");
assert.match(broken.stdout, new RegExp(firstPage.markers[0].label), "the refusal has to name the marker");

// 2. The build that worked: the catalog rendered, the guard passes and says what it checked.
const healthyRoot = buildBuild({
  html:
    `<!DOCTYPE html><html lang="ar" dir="rtl"><head><title>القرآن الكريم</title></head><body><main>` +
    `<ul><li><a href="/quran/1">سورة الفاتحة</a></li><li><a href="/quran/2">سورة البقرة</a></li></ul>` +
    `</main></body></html>`,
});
extract(healthyRoot);
const healthy = guard(healthyRoot);
assert.equal(healthy.status, 0, `guard refused a healthy page:\n${healthy.stdout}`);
assert.match(healthy.stdout, /1 of 1 declared pages are on the asset layer|declared pages are on the asset layer/);

// 3. A config whose source no longer renders the marker: the guard would be disarmed, so it
// must fail rather than pass quietly.
const staleDir = mkdtempSync(join(tmpdir(), "prerender-stale-"));
const staleSource = join(staleDir, "component.tsx");
writeFileSync(staleSource, "export const Nothing = () => null;");
const staleConfig = join(staleDir, "markers.json");
writeFileSync(
  staleConfig,
  JSON.stringify({ pages: [{ ...firstPage, source: staleSource }] }),
);
const stale = guard(healthyRoot, ["--config", staleConfig]);
assert.equal(stale.status, 1, `guard passed with a marker it can no longer match:\n${stale.stdout}`);
assert.match(stale.stdout, /no longer appears/);

// 4. The deploy runs it: after the extraction that writes the files and before the upload.
const workflow = readFileSync(".github/workflows/deploy-cloudflare.yml", "utf8");
const extractAt = workflow.indexOf("extract-prerendered-html.mjs --root .open-next");
const guardAt = workflow.indexOf("verify-prerendered-content.mjs");
const deployAt = workflow.indexOf("name: Deploy\n");
assert.ok(extractAt > 0, "the extraction step is missing from the deploy workflow");
assert.ok(guardAt > extractAt, "the guard must run after the pages are extracted");
assert.ok(deployAt > guardAt, "the guard must run before the upload, or a bad page ships anyway");

console.log("prerendered empty-state guard: broken build refused, healthy build passes, stale config fails, wired before Deploy");
