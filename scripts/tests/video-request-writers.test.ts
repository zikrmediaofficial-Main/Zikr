import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { stripComments } from "../lib/source-code.mjs";
import { join } from "node:path";

// Who can write a video_generation_requests row, by name.
//
// The studio's create route refuses a source-locked request that has no published
// source. That guard only covers requests submitted through it. On 18 December a
// failed row turned out to have been written straight into the table by a path
// outside the route (`provider: "claymation-manual"`, `automation_key: null`), so
// every guard the route has was irrelevant to it - and nobody knew it existed until
// the row failed three times.
//
// This is not a trigger and does not pretend to be one: a writer outside this repo
// cannot be caught here. What it does is make a NEW writer inside the repo fail a
// test instead of surfacing as a mystery row days later.

/** Every file that inserts into video_generation_requests, and why it is allowed to. */
const KNOWN_WRITERS: Array<{ file: string; sites: number; reason: string }> = [
  {
    file: "src/features/videos/services/video-automation.ts",
    sites: 1,
    reason: "createVideoGenerationRequest - the insert every studio submission ends in",
  },
  {
    file: "scripts/jobs/template-video-automation.ts",
    sites: 4,
    // Four until 19 Dec 2026: the fourth was the weekly promotional request seeded from the promo
    // concept set, which is removed. A promo is rendered from the library by tools/promo-renderer
    // and its row is written by the uploader below, not by this worker.
    // Four again from 19 Dec 2026, and the new one is deliberate: the weekly هادي seed writes a
    // REFUSAL row when the gate refuses a week, status `cancelled`, carrying the gate's own refusal
    // record under content.hadyReview. It is not a render request and must not go through
    // createVideoGenerationRequest - that path exists to produce something to render, and this row
    // exists so a refused Thursday leaves an artefact a person can read instead of nothing at all.
    // Cancelled is the status nothing downstream selects: the worker claims pending, retry_wait and
    // processing, and the publisher reads the publish queue. The automation key is suffixed
    // ":refused" so a refusal never blocks a later attempt at the same week.
    reason:
      "the worker creating requests for adhkar, quran, layl and prophet automation, and the refusal row it records when the هادي gate refuses a week",
  },
  {
    file: "scripts/jobs/film-clip-hook.ts",
    sites: 1,
    // The clip hook queues a cut of an already-built parent film. It cannot go through
    // createVideoGenerationRequest: that path exists to produce a render from a template,
    // and this row is a derivation of a finished film (source_hash/template_version copied
    // from the parent, on_conflict=automation_key so a re-run of the hook is a no-op). The
    // parent's own guards already ran when the parent was created and published.
    reason: "the film clip hook queuing a cut of a finished parent film, deduplicated by automation_key",
  },
  {
    file: "scripts/jobs/publish-slot-scheduler.ts",
    sites: 1,
    reason: "the scheduler creating the request for a slot it has just reserved",
  },
  {
    file: "scripts/seed-layl-episode.ts",
    sites: 1,
    reason: "seeding the Layl program episodes",
  },
  {
    file: "scripts/upload-promo-library.mjs",
    sites: 1,
    // A live door, recorded rather than blessed. This is an operator script run by hand - `node
    // scripts/upload-promo-library.mjs` - to put the promo films on Cloudinary and write the
    // completed request rows the promo manifest and the studio's "use as clip" button refer to. It
    // talks to the REST API with a service key and cannot import the TypeScript writer, and it
    // applies no source guard; the source trigger would not fire on it either, because promos are
    // not prophet stories. If the promo renderer grows a studio path that writes this row, this
    // script and this entry both go. The manual-episode path was routed through
    // createVideoGenerationRequest instead of being listed here.
    reason: "the promo library uploader: an operator script, run by hand, that puts promo films on Cloudinary and writes their completed request rows",
  },
];

// An insert is a POST to a URL naming the table: the method flag sits in the same
// request options, within a short window of the URL string.
const WINDOW = 500;
const METHOD = /method:\s*['"]POST['"]/;
function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    if (entry === "node_modules" || entry.startsWith(".")) continue;
    const full = join(dir, entry);
    const info = statSync(full);
    if (info.isDirectory()) walk(full, out);
    else if (/\.(ts|tsx|mjs|js)$/.test(entry)) out.push(full);
  }
  return out;
}
// Root-level scripts too: the ad-hoc builders that produce request objects live at the
// repository root (build-yunus-rows.ts and its siblings), which is exactly where a new
// writer would be least likely to be noticed.
const FILES = [
  ...walk("src"),
  ...walk("scripts"),
  ...readdirSync(".").filter((entry) => /\.(ts|mjs|js)$/.test(entry)),
];

const found = new Map<string, number>();
for (const file of FILES) {
  let source: string;
  try {
    source = readFileSync(file, "utf8");
  } catch {
    continue;
  }
  const needle = "video_generation_requests";
  let index = source.indexOf(needle);
  while (index !== -1) {
    if (METHOD.test(source.slice(index, index + WINDOW))) {
      found.set(file, (found.get(file) ?? 0) + 1);
    }
    index = source.indexOf(needle, index + needle.length);
  }
}

const allowed = new Map(KNOWN_WRITERS.map((entry) => [entry.file, entry]));

for (const [file, sites] of found) {
  const entry = allowed.get(file);
  assert.ok(
    entry,
    `a new writer of video_generation_requests appeared in ${file} (${sites} insert site${sites === 1 ? "" : "s"}). ` +
      "Route it through createVideoGenerationRequest, or add it to KNOWN_WRITERS with the source guard it applies - " +
      "a row written past the studio route skips every check that route makes.",
  );
  assert.equal(
    entry.sites,
    sites,
    `${file} now has ${sites} insert sites and KNOWN_WRITERS says ${entry.sites}: update the list and say what the new one is for`,
  );
}

for (const entry of KNOWN_WRITERS) {
  assert.ok(found.has(entry.file), `${entry.file} no longer inserts into video_generation_requests: drop it from KNOWN_WRITERS (${entry.reason})`);
}

// The shared insert must stay shared: the studio route must create through the
// service rather than posting to the table itself.
const studioRoute = stripComments(readFileSync("src/app/api/admin/videos/create/route.ts", "utf8"));
assert.ok(
  studioRoute.includes("await createVideoGenerationRequest({"),
  "the studio must create its request through the shared service, not with its own insert",
);
assert.ok(
  !METHOD.test(studioRoute.slice(studioRoute.indexOf("video_generation_requests"), studioRoute.indexOf("video_generation_requests") + WINDOW)),
  "the studio route must not post to video_generation_requests directly",
);

console.log(`Video request writers contracts passed (${[...found.values()].reduce((a, b) => a + b, 0)} insert sites in ${found.size} files).`);
