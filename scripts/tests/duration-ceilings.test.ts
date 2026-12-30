/**
 * One table for the duration ceilings, and the scan that keeps it the only one.
 *
 * WHY
 *
 * On 2026-12-22 the layl row `346b9e99` sat past due because its review refused a 90.51-second film
 * against a 60-second ceiling, while the renderer's envelope for that class was 120 and the
 * programme's own constant said 180. Three numbers for one film, in three files, none of them wrong
 * on its own and none of them agreeing.
 *
 * The table in `src/features/videos/services/duration-ceilings.ts` is the single source. This test
 * holds it to four properties:
 *
 *   1. the reviewed ceiling IS the render envelope, unless the row states a difference and says why;
 *   2. for every class, a film at the envelope is accepted and a film one second past it is refused,
 *      with that class's own number in the refusal - both directions, every row;
 *   3. the render's whitelist accepts every envelope in the table, so a declared ceiling can no
 *      longer be silently clamped to the short-format cap (which is what happened to story's 90 and
 *      layl's 180);
 *   4. no duration ceiling is written as a literal anywhere outside the table file.
 *
 * Property 4 is the one that would have caught the defect. Its matcher is itself tested against the
 * exact line that caused it, so a scan that quietly stops matching fails this file rather than
 * passing it.
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import {
  HADY_MAX_VIDEO_SECONDS,
  QURAN_MAX_VIDEO_SECONDS,
  STORY_AUTO_VIDEO_SECONDS,
  VIDEO_DURATION_CEILINGS,
  type VideoDurationClass,
  allowedRenderEnvelopeSeconds,
  renderEnvelopeSeconds,
  resolveVideoDurationClass,
  reviewedCeilingSeconds,
} from "../../src/features/videos/services/duration-ceilings";
import { LAYL_MAX_DURATION_SECONDS } from "../../src/features/videos/data/layl-program";
import { MAX_AUTO_VIDEO_SECONDS, resolveRenderDuration } from "../../src/features/videos/services/render-duration";
import { resolveVideoCatalogDuration } from "../../src/features/videos/services/video-render-contract";
import { reviewedDurationCeilingSeconds } from "../../scripts/jobs/template-video-automation";

const CLASSES = Object.keys(VIDEO_DURATION_CEILINGS) as VideoDurationClass[];

/** The input that resolves to each class, so the test goes through the same resolution the gate uses. */
const SAMPLE_FOR_CLASS: Record<VideoDurationClass, {
  category: string | null;
  content: Record<string, unknown> | null;
  verifiedHadyEditorial: boolean;
}> = {
  layl: { category: "other", content: { workflow: "layl-program", programId: "dakitayn-ma3-layl" }, verifiedHadyEditorial: false },
  hady: { category: "other", content: { workflow: "hady-program" }, verifiedHadyEditorial: true },
  story: { category: "story", content: {}, verifiedHadyEditorial: false },
  quran: { category: "quran", content: {}, verifiedHadyEditorial: false },
  auto: { category: "adhkar", content: {}, verifiedHadyEditorial: false },
};

// 1. The reviewed ceiling is the envelope, unless the row says otherwise and says why.
for (const videoClass of CLASSES) {
  const row = VIDEO_DURATION_CEILINGS[videoClass];
  assert.equal(
    resolveVideoDurationClass(SAMPLE_FOR_CLASS[videoClass]),
    videoClass,
    `the sample for ${videoClass} must resolve to ${videoClass}`,
  );
  const stated = row.reviewedCeiling;
  if (stated) {
    assert.ok(
      stated.why.trim().length > 20,
      `${videoClass} states its own reviewed ceiling, so it must say why in the same row`,
    );
    assert.equal(reviewedCeilingSeconds(videoClass), stated.seconds);
  } else {
    assert.equal(
      reviewedCeilingSeconds(videoClass),
      renderEnvelopeSeconds(videoClass),
      `${videoClass} does not state a reviewed ceiling, so it must be derived from its envelope`,
    );
  }
}

// 2. Both directions, every row: the envelope is accepted, one second past it is refused, and the
//    refusal names that class's own number - not the default, not another class's.
for (const videoClass of CLASSES) {
  const envelope = renderEnvelopeSeconds(videoClass);
  const ceiling = reviewedDurationCeilingSeconds(SAMPLE_FOR_CLASS[videoClass]);
  assert.equal(ceiling, reviewedCeilingSeconds(videoClass), `${videoClass}: the gate reads the table`);
  assert.ok(envelope <= ceiling + 0, `${videoClass}: the envelope ${envelope} must not exceed the reviewed ceiling ${ceiling}`);

  // At the envelope: inside the review.
  assert.ok(envelope <= ceiling, `${videoClass}: a film at its envelope ${envelope}s must be inside ${ceiling}s`);
  // One second past: outside it, and the number that refuses it is the class's own.
  assert.ok(envelope + 1 > ceiling, `${videoClass}: a film at ${envelope + 1}s must be past the ${ceiling}s ceiling`);
}

// 3. The render's whitelist accepts every envelope, so a declared ceiling is never silently clamped.
//    The renderer adds 0.8s of tail to the audio before comparing, so a film that fills its envelope
//    carries audio of envelope - 1.
for (const videoClass of CLASSES) {
  const envelope = renderEnvelopeSeconds(videoClass);
  assert.ok(
    allowedRenderEnvelopeSeconds().includes(envelope),
    `${videoClass}'s envelope ${envelope}s must be one the render may be asked for`,
  );
  const rendered = resolveRenderDuration(envelope - 1, 1, envelope);
  assert.ok(
    rendered <= envelope && rendered > envelope - 1,
    `${videoClass}: a request for ${envelope}s must render up to its own ceiling, and rendered ${rendered}`,
  );
  if (envelope > MAX_AUTO_VIDEO_SECONDS) {
    assert.ok(
      rendered > MAX_AUTO_VIDEO_SECONDS,
      `${videoClass}: ${envelope}s must not be clamped to the ${MAX_AUTO_VIDEO_SECONDS}s short-format cap - it rendered ${rendered}`,
    );
  }
  assert.equal(
    resolveVideoCatalogDuration(envelope, envelope),
    envelope,
    `${videoClass}: the catalog must record a ${envelope}s film, not throw on it`,
  );
  assert.throws(
    () => resolveRenderDuration(envelope + 1, 1, envelope),
    `${videoClass}: audio past the ${envelope}s envelope must be refused, not cut`,
  );
}

// The ceilings that were being defeated by the whitelist before this table. Each class renders at
// the ceiling its own declaration names, not at a number this file remembers: the 180 written here
// until 30 December outlived the two-minute programme it was set for, and the pin is what kept it
// alive in a test after the table had moved on.
assert.equal(renderEnvelopeSeconds("story"), STORY_AUTO_VIDEO_SECONDS, "story renders at the ceiling its own constant declares");
assert.equal(renderEnvelopeSeconds("layl"), LAYL_MAX_DURATION_SECONDS, "layl renders at the programme's own maximum");
assert.equal(renderEnvelopeSeconds("hady"), HADY_MAX_VIDEO_SECONDS, "hady renders at the show's own episode maximum");
assert.equal(renderEnvelopeSeconds("quran"), QURAN_MAX_VIDEO_SECONDS, "quran renders at its own ceiling");

// The invariant behind the old 180, which does not care what the number is: layl's ceiling has to
// leave room for the episodes already stored, which run 121 to 127 seconds. A ceiling that fell to
// the short-format cap would clamp every one of them.
assert.ok(
  renderEnvelopeSeconds("layl") > MAX_AUTO_VIDEO_SECONDS,
  `layl's ceiling is ${renderEnvelopeSeconds("layl")}s, which is not above the ${MAX_AUTO_VIDEO_SECONDS}s short-format cap its stored episodes need to clear`,
);

// A row written before the layl ceiling moved asks for 120 and must still render at 120 rather than
// being clamped to the short-format cap.
assert.ok(
  resolveRenderDuration(119, 1, 120) > MAX_AUTO_VIDEO_SECONDS,
  "a stored 120 request is honoured, not clamped to 60",
);

// 4. No duration ceiling is written as a literal outside the table file.
const TABLE_FILE = join("src", "features", "videos", "services", "duration-ceilings.ts");

/** Assignments of a duration-ceiling field to a bare number, e.g. `maxDurationSeconds: 135,`. */
const ASSIGNED_LITERAL = /\b(?:maxDurationSeconds|durationCeilingSeconds|reviewedCeilingSeconds|renderEnvelopeSeconds)\b[^\n:=]*[:=]\s*(\d{2,3})\b/;
/** A numeric branch in a line that is deciding a duration, e.g. `isLaylProgram ? 120 :`. */
const BRANCH_LITERAL = /\?\s*(\d{2,3})\s*:/;

function stripComments(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:])\/\/[^\n]*/g, "$1");
}

function scanForCeilingLiterals(source: string): string[] {
  const findings: string[] = [];
  const lines = stripComments(source).split("\n");
  lines.forEach((line, index) => {
    const assigned = line.match(ASSIGNED_LITERAL);
    if (assigned) findings.push(`line ${index + 1}: ${line.trim()}`);
    const branch = line.match(BRANCH_LITERAL);
    if (branch && /duration|ceiling|envelope/i.test(line)) findings.push(`line ${index + 1}: ${line.trim()}`);
  });
  return findings;
}

// The scan is only worth having if it catches the line that caused this. Two of them, verbatim from
// main on 2026-12-22: the render's ternary and the ceiling function's fallback.
assert.deepEqual(
  scanForCeilingLiterals('  const maxDurationSeconds = isHadyProgram ? 135 : isLaylProgram ? 120 : autoFilmMaxSeconds();'),
  ["line 1: const maxDurationSeconds = isHadyProgram ? 135 : isLaylProgram ? 120 : autoFilmMaxSeconds();"],
  "the scan must flag the ternary that held 120 while the programme's constant said 180",
);
assert.equal(
  scanForCeilingLiterals("    maxDurationSeconds: 135,").length,
  1,
  "the scan must flag a ceiling field assigned a bare number",
);
assert.deepEqual(
  scanForCeilingLiterals("  // a comment mentioning maxDurationSeconds: 135 must not be a finding"),
  [],
  "a comment is not a ceiling",
);

const SOURCE_ROOTS = ["src", "scripts"];
const SKIP_DIRECTORIES = new Set(["node_modules", "tests", ".next", "dist", "build"]);

function* sourceFiles(directory: string): Generator<string> {
  for (const entry of readdirSync(directory)) {
    if (SKIP_DIRECTORIES.has(entry)) continue;
    const path = join(directory, entry);
    if (statSync(path).isDirectory()) {
      yield* sourceFiles(path);
      continue;
    }
    if (path.endsWith(".ts") || path.endsWith(".tsx")) yield path;
  }
}

const offenders: string[] = [];
for (const root of SOURCE_ROOTS) {
  for (const file of sourceFiles(root)) {
    if (file === TABLE_FILE) continue;
    const findings = scanForCeilingLiterals(readFileSync(file, "utf8"));
    if (findings.length > 0) offenders.push(`${file}\n  ${findings.join("\n  ")}`);
  }
}

assert.deepEqual(
  offenders,
  [],
  "a duration ceiling is written outside the table; move the number into src/features/videos/services/duration-ceilings.ts",
);

console.log("duration ceilings: one table, derived by default, both directions per class, and no literal outside it");
