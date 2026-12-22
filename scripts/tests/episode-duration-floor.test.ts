import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";

import {
  MIN_EPISODE_DURATION_SECONDS,
  NARRATION_WORDS_PER_MINUTE,
  checkEpisodeDuration,
  countNarrationWords,
  describeDurationProblems,
  narrationSeconds,
} from "../../src/features/videos/services/episode-duration-contract";
import { LAYL_EPISODES, LAYL_MAX_DURATION_SECONDS } from "../../src/features/videos/data/layl-program";

/**
 * An episode has a floor as well as a ceiling.
 *
 * Every duration contract in this repository bounded only the maximum, so an episode of any length
 * passed as long as it was short enough. Measured on 22 December 2026, every script in the Layl
 * programme runs 85 to 107 seconds at the programme's own 90 words a minute - a programme called
 * "دقيقتين مع ليل", on a series the owner's rule says is at least two minutes. Nothing failed,
 * because nothing was asking. This is the asking.
 *
 * Three directions are asserted, because a floor that cannot fail is decoration:
 *   1. the guard itself fails a short episode and passes a full one - proved on fixtures, not on the
 *      corpus, so a broken corpus cannot hide a broken guard;
 *   2. every Layl programme episode meets the floor and its ceiling;
 *   3. every episode file in content/studio/series meets the floor, and a file that declares a
 *      duration the script cannot fill is called out rather than believed.
 */

// 1. The guard fails both ways. A guard that cannot fail is the defect this file exists to prevent.
{
  const short = checkEpisodeDuration({ label: "fixture-short", narrationWords: 150, ceilingSeconds: 180 });
  assert.equal(short.length, 1, "a 150-word episode is under the floor at the programme rate");
  assert.equal(short[0]?.kind, "under-floor");
  assert.match(describeDurationProblems(short), /100s/, "the failure names the measurement");
  assert.match(describeDurationProblems(short), /120s floor/, "and the floor it missed");

  const full = checkEpisodeDuration({ label: "fixture-full", narrationWords: 200, ceilingSeconds: 180 });
  assert.deepEqual(full, [], "a 200-word episode at the same rate is inside both ends");

  const long = checkEpisodeDuration({ label: "fixture-long", narrationWords: 400, ceilingSeconds: 180 });
  assert.equal(long[0]?.kind, "over-ceiling", "the ceiling is still asserted: this did not replace it");

  const lying = checkEpisodeDuration({
    label: "fixture-declared",
    narrationWords: 150,
    ceilingSeconds: 180,
    declaredSeconds: 170,
  });
  assert.ok(
    lying.some((problem) => problem.kind === "declared-mismatch"),
    "a file that declares 170s over a script measuring 100s is caught rather than believed",
  );

  assert.equal(narrationSeconds(NARRATION_WORDS_PER_MINUTE), 60, "the rate is the unit: 90 words is one minute");
  assert.equal(countNarrationWords("كلمة كلمة 2 3"), 4, "counting is by word, and digits count as words");
}

// 2. Every Layl programme episode, against both ends of its own contract.
const laylProblems = LAYL_EPISODES.flatMap((episode) =>
  checkEpisodeDuration({
    label: `layl ep${episode.number}`,
    narrationWords: countNarrationWords(episode.script),
    ceilingSeconds: LAYL_MAX_DURATION_SECONDS,
  }),
);
assert.deepEqual(
  laylProblems,
  [],
  `every Layl episode must meet the ${MIN_EPISODE_DURATION_SECONDS}s floor as well as the ceiling:\n  ${describeDurationProblems(laylProblems)}`,
);

// 3. Every series episode file: the target it declares cannot be under the floor.
//
// The narration itself is only measurable where the file separates it from its own header and source
// notes - the seeder stores the whole body as the script, header included, so counting that body would
// count the title, the "2:30. Documentary" line and the SOURCE NOTE and report every file as longer
// than it is. So the file-level check asserts what a file can be held to: a declared target under the
// floor is a defect on its face, and where a file does mark its script, the narration is measured too.
const SERIES_DIR = "content/studio/series";
const episodeFiles = readdirSync(SERIES_DIR).filter((name) => name.endsWith(".md"));
assert.ok(episodeFiles.length > 0, "the series library must hold episode files, or this measures nothing");

const fileProblems: string[] = [];
let measuredScripts = 0;
for (const name of episodeFiles) {
  const raw = readFileSync(`${SERIES_DIR}/${name}`, "utf8");
  const declared = /^duration_target_seconds:\s*(\d+)\s*$/m.exec(raw);
  const declaredSeconds = declared ? Number(declared[1]) : null;
  const problems: string[] = [];
  if (declaredSeconds !== null && declaredSeconds < MIN_EPISODE_DURATION_SECONDS) {
    problems.push(`${name}: declares a ${declaredSeconds}s target, under the ${MIN_EPISODE_DURATION_SECONDS}s floor`);
  }
  const marked = raw.split(/^SCRIPT$/m)[1];
  if (marked) {
    measuredScripts += 1;
    problems.push(
      ...checkEpisodeDuration({
        label: name,
        narrationWords: countNarrationWords(marked),
        ceilingSeconds: Math.max(declaredSeconds ?? 180, MIN_EPISODE_DURATION_SECONDS),
        declaredSeconds,
      }).map(describeDurationProblems),
    );
  }
  if (problems.length > 0) fileProblems.push(...problems);
}
assert.deepEqual(
  fileProblems,
  [],
  `every episode file must clear the ${MIN_EPISODE_DURATION_SECONDS}s floor:\n  ${fileProblems.join("\n  ")}`,
);

console.log(
  `episode duration: a floor of ${MIN_EPISODE_DURATION_SECONDS}s at ${NARRATION_WORDS_PER_MINUTE} words a minute, asserted on ${LAYL_EPISODES.length} programme episodes, ${episodeFiles.length} episode files and ${measuredScripts} measured scripts`,
);
