#!/usr/bin/env node
/**
 * The prerendered-content guard's assertions are proved here, on every pull request, instead of
 * being taken on trust.
 *
 * The guard decides whether a deploy may publish a page that baked its empty state. Two halves
 * carry that verdict, and each needs a case that shows it failing and a case that shows it is not
 * a step that fails everything:
 *
 *   1. a build whose database came back empty is refused, and the refusal names the route, the
 *      collection, and both counts - the number the previous build is serving and the zero this
 *      one baked;
 *   2. a build with the same counts as the previous build passes;
 *   3. a route that is NOT declared in the config, and bakes an empty collection, is still
 *      refused. This is the case the marker list alone cannot cover, and the reason the count
 *      comparison is the primary check: the defect that started this was a route nobody declared;
 *   4. a previous build that cannot be read is reported as no comparison, and the closing line
 *      does not claim one. A guard that reads silence as a pass is the false green it exists to
 *      stop;
 *   5. a declared marker that no longer appears in the file that renders it is refused, because a
 *      guard matching text that cannot appear protects nothing.
 *
 * The fixtures are built from the real config, so changing a marker or a count pattern changes
 * what is proved here. It fails closed: if the guard cannot be found or the config declares
 * nothing, this exits non-zero rather than passing on an empty test.
 */
import { spawnSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const GUARD =
  process.env.PRERENDERED_CONTENT_GUARD ??
  "scripts/verify-prerendered-content.mjs";
const CONFIG =
  process.env.PRERENDERED_CONTENT_CONFIG ??
  "config/prerendered-content-markers.json";

const failures = [];
function expect(label, condition, detail) {
  if (condition) {
    console.log(`  ok   ${label}`);
  } else {
    failures.push(detail ? `${label}: ${detail}` : label);
    console.log(`  FAIL ${label}${detail ? ` - ${detail}` : ""}`);
  }
}

const config = JSON.parse(readFileSync(CONFIG, "utf8"));
const pages = Array.isArray(config.pages) ? config.pages : [];
const counts = Array.isArray(config.counts) ? config.counts : [];
if (pages.length === 0 && counts.length === 0) {
  console.error(
    "[prerendered-content-proof] the config declares no pages and no counts, so there is nothing to prove"
  );
  process.exit(1);
}

const markerFor = route => {
  const page = pages.find(entry => entry.route === route);
  return page?.markers?.[0]?.marker ?? null;
};

const libraryMarker = markerFor("/library");
const videosMarker = markerFor("/videos");
if (!libraryMarker || !videosMarker) {
  console.error(
    "[prerendered-content-proof] the config no longer declares /library and /videos; the proof's fixtures name them"
  );
  process.exit(1);
}

// The count patterns are read from the config so the fixtures print the same shapes the guard
// looks for. A pattern with a route list is used only where it applies.
const articlePattern = counts.find(
  entry => entry.collection === "articles" && !entry.routes
);
const videoPattern = counts.find(
  entry => entry.collection === "videos" && /ذِكر/.test(entry.pattern)
);
if (!articlePattern || !videoPattern) {
  console.error(
    "[prerendered-content-proof] the config no longer declares the article and video counts this proof prints"
  );
  process.exit(1);
}
// Both patterns put the number in group 1. The fixture prints the pattern's text with the number
// filled in, and with the regex escapes turned back into the characters they stand for: a pattern
// written as `\s*` matches a space on the page, so a fixture carrying a literal backslash-s would
// be testing a page that does not exist.
const plain = (pattern, count) =>
  pattern
    .replace(/\\s\*/g, " ")
    .replace("([0-9]+)", String(count))
    .replace(/\\(.)/g, "$1");
const renderArticle = count => `<p>${plain(articlePattern.pattern, count)}</p>`;
const renderVideo = count => `<p>${plain(videoPattern.pattern, count)}</p>`;

const root = mkdtempSync(join(tmpdir(), "prerendered-content-proof-"));

function write(dir, files) {
  for (const [relative, body] of Object.entries(files)) {
    const target = join(dir, relative);
    mkdirSync(join(target, ".."), { recursive: true });
    writeFileSync(target, `<html><body>${body}</body></html>`, "utf8");
  }
}

function runGuard(args) {
  const result = spawnSync(process.execPath, [GUARD, ...args], {
    encoding: "utf8",
  });
  return {
    code: result.status,
    output: `${result.stdout ?? ""}${result.stderr ?? ""}`,
  };
}

try {
  const emptyBuild = join(root, "empty", "assets");
  const previousBuild = join(root, "previous");
  const healthyBuild = join(root, "healthy", "assets");
  const undeclaredBuild = join(root, "undeclared", "assets");

  write(previousBuild, {
    "library.html": renderArticle(160),
    "videos.html": renderVideo(59),
    "shelf.html": renderArticle(12),
  });

  // 1. The database came back empty: the page prints zero and renders its empty state.
  write(emptyBuild, {
    "library.html": `${renderArticle(0)}${libraryMarker}`,
    "videos.html": `${renderVideo(0)}${videosMarker}`,
  });
  const empty = runGuard([
    "--root",
    join(root, "empty"),
    "--previous-dir",
    previousBuild,
  ]);
  expect(
    "an empty build is refused",
    empty.code !== 0,
    `guard exited ${empty.code}`
  );
  expect(
    "the refusal names the route",
    empty.output.includes("/library"),
    "no /library in the output"
  );
  expect(
    "the refusal names both counts",
    empty.output.includes("went from 160") && empty.output.includes("to 0"),
    "the previous count and the current one are not both in the refusal"
  );
  expect(
    "the refusal names the collection",
    /articles/.test(empty.output),
    "no collection name in the refusal"
  );

  // 2. The same build with content in it passes: the guard is not a step that fails everything.
  write(healthyBuild, {
    "library.html": renderArticle(160),
    "videos.html": renderVideo(59),
  });
  const healthy = runGuard([
    "--root",
    join(root, "healthy"),
    "--previous-dir",
    previousBuild,
  ]);
  expect(
    "a populated build passes",
    healthy.code === 0,
    `guard exited ${healthy.code}: ${healthy.output}`
  );
  expect(
    "the pass reports the comparisons it made",
    /2 count comparison\(s\)/.test(healthy.output),
    "the pass does not say how many comparisons ran"
  );

  // 3. A route nobody declared, baking an empty collection, is still refused.
  write(undeclaredBuild, {
    "library.html": renderArticle(160),
    "shelf.html": renderArticle(0),
  });
  const undeclared = runGuard([
    "--root",
    join(root, "undeclared"),
    "--previous-dir",
    previousBuild,
  ]);
  expect(
    "an undeclared route that bakes empty is refused",
    undeclared.code !== 0,
    `guard exited ${undeclared.code}`
  );
  expect(
    "the refusal names the undeclared route",
    undeclared.output.includes("/shelf"),
    "no /shelf in the output"
  );
  expect(
    "the undeclared route is refused on its count, not on a marker",
    /\/shelf: published articles went from 12/.test(undeclared.output),
    "the refusal does not read as a count regression"
  );

  // 4. A previous build that cannot be read is not a pass, and the closing line says so.
  const unreadable = runGuard([
    "--root",
    join(root, "healthy"),
    "--previous-url",
    "https://zikrmediaofficial.invalid",
    "--previous-timeout-ms",
    "2000",
  ]);
  expect(
    "an unreadable previous build does not fail the deploy",
    unreadable.code === 0,
    `guard exited ${unreadable.code}`
  );
  expect(
    "an unreadable previous build is reported as no comparison",
    /no count comparison was made/.test(unreadable.output),
    "the output does not say the comparison was not made"
  );
  expect(
    "the closing line does not claim a comparison it did not make",
    !/found no collection that went from content to empty/.test(
      unreadable.output
    ),
    "the pass claims a comparison over a previous build that could not be read"
  );

  // 6. A page that lost most of itself between builds, with nothing printed to notice it. This is
  // the case the count comparison cannot see: /hadith prints no total, so only its shape shows it.
  const bigPage = (links, filler = 120000) =>
    "<html><body>" +
    Array.from(
      { length: links },
      (_, i) => `<a href="/hadith/bukhari/${i}">h${i}</a>`
    ).join("") +
    "x".repeat(filler) +
    "</body></html>";
  write(previousBuild, { "hadith.html": bigPage(84) });
  write(join(root, "shrunk", "assets"), { "hadith.html": bigPage(30, 30000) });
  const shrunk = runGuard([
    "--root",
    join(root, "shrunk"),
    "--previous-dir",
    previousBuild,
  ]);
  expect(
    "a page that lost most of itself is refused",
    shrunk.code !== 0,
    `guard exited ${shrunk.code}`
  );
  expect(
    "the refusal names both sizes and both link counts",
    /shrank from \d+ bytes/.test(shrunk.output) &&
      /links from 84 to 30/.test(shrunk.output),
    "the refusal does not carry the before and after numbers"
  );

  // 7. The release valve works, and the pass says the verdict was a human's rather than the guard's.
  const allowed = runGuard([
    "--root",
    join(root, "shrunk"),
    "--previous-dir",
    previousBuild,
    "--allow-shrink",
    "/hadith",
  ]);
  expect(
    "a shrink a human allowed passes",
    allowed.code === 0,
    `guard exited ${allowed.code}`
  );
  expect(
    "the allowed pass does not claim the guard judged it",
    /allowed by --allow-shrink/.test(allowed.output),
    "the pass does not say the shrink was allowed rather than measured clean"
  );

  // 8. A page that shrank a little is not a failure: the threshold has to be a loss, not a change.
  write(join(root, "slightly", "assets"), {
    "hadith.html": bigPage(84, 110000),
  });
  const slightly = runGuard([
    "--root",
    join(root, "slightly"),
    "--previous-dir",
    previousBuild,
  ]);
  expect(
    "a page that shrank a little passes",
    slightly.code === 0,
    `guard exited ${slightly.code}`
  );

  // 5. A declared marker that has drifted out of the file that renders it is refused.
  const driftedSource = join(root, "drifted-source.tsx");
  writeFileSync(
    driftedSource,
    'export const copy = { empty: "nothing to see" };\n',
    "utf8"
  );
  const driftedConfig = join(root, "drifted-config.json");
  writeFileSync(
    driftedConfig,
    JSON.stringify({
      pages: [
        {
          route: "/library",
          source: driftedSource,
          markers: [{ label: "empty library", marker: libraryMarker }],
        },
      ],
    }),
    "utf8"
  );
  const drifted = runGuard([
    "--root",
    join(root, "healthy"),
    "--config",
    driftedConfig,
    "--no-previous",
  ]);
  expect(
    "a marker that left its source is refused",
    drifted.code !== 0,
    `guard exited ${drifted.code}`
  );
  expect(
    "the refusal says the marker drifted",
    /no longer appears in/.test(drifted.output),
    "the drift is not named"
  );
} finally {
  rmSync(root, { recursive: true, force: true });
}

if (failures.length > 0) {
  console.error(
    `[prerendered-content-proof] ${failures.length} case(s) failed:`
  );
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exit(1);
}
console.log(
  "[prerendered-content-proof] ok: the guard refuses an empty build, an undeclared route, a page that lost most of itself, and a drifted marker, and passes a populated one"
);
