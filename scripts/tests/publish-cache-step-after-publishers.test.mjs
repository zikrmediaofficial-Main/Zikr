import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { stripComments, stripCommentsForFile } from "../lib/source-code.mjs";

/**
 * The cache step must run AFTER the publishers, and must not read a missing input as an empty one.
 *
 * On 2026-12-22 a YouTube upload published at 08:02:12Z and Supabase's cache version moved one second
 * later, while D1's stayed at 2026-12-20T01:27:47Z. The step that bumps both ran at 08:02:00.99Z,
 * before the social queue step, and only the site publisher wrote /tmp/published-items.json - so it
 * printed "[refresh] nothing published; cache left alone" on a run that published a film. Two days of
 * films sat behind a cache key that never changed, and the log line said the opposite.
 *
 * Two things are pinned here: the order, and the difference between "the input says nothing
 * published" and "there is no input". The second is the one that hid this.
 */

const workflow = stripCommentsForFile(".github/workflows/publish-social.yml", readFileSync(".github/workflows/publish-social.yml", "utf8"));
const worker = stripComments(readFileSync("scripts/jobs/social-publishing.ts", "utf8"));

const socialAt = workflow.indexOf("- name: Run automated-QA social queue");
const cacheAt = workflow.indexOf("- name: Retire the cache and warm the pages this run changed");
assert.notEqual(socialAt, -1, "publish-social.yml must still run the social queue");
assert.notEqual(cacheAt, -1, "publish-social.yml must still have the cache step");
assert.ok(
  socialAt < cacheAt,
  "the cache step must come AFTER the social queue step: run before it, the step bumps for a queue it has not drained yet, which is how D1's version stayed at 20 December while Supabase's moved after an 08:02 publish",
);

// The social step owes the worker the path, and the cache step owes the reader the same path.
const socialStep = workflow.slice(socialAt, cacheAt);
assert.ok(
  socialStep.includes("PUBLISHED_ITEMS: /tmp/published-items.json"),
  "the social queue step must set PUBLISHED_ITEMS, or the worker records what it published nowhere and the cache step sees an empty list",
);
assert.ok(
  worker.includes("recordPublishedItems(publishedRows)"),
  "social-publishing.ts must record the rows it published for the cache step; without that call a social publish is invisible to the bump",
);
assert.ok(
  worker.includes('table: "social_publish_queue"'),
  "the recorded item must name the table the refresh script looks up, or the row is recorded and never resolved",
);

// Behaviour: a missing input is a failure, an empty list is not.
const dir = mkdtempSync(join(tmpdir(), "refresh-input-"));
const absent = join(dir, "absent.json");
const empty = join(dir, "empty.json");
writeFileSync(empty, "[]\n");

const run = (path) =>
  spawnSync(process.execPath, ["scripts/ci/refresh-published-pages.mjs"], {
    env: { ...process.env, PUBLISHED_ITEMS: path, SITE_URL: "https://example.invalid" },
    encoding: "utf8",
    timeout: 30_000,
  });

const missing = run(absent);
assert.notEqual(
  missing.status,
  0,
  "an absent PUBLISHED_ITEMS file must fail the step: a step that cannot see its input must not report the same thing as a step that saw no work",
);
assert.match(
  `${missing.stdout}${missing.stderr}`,
  /does not exist/,
  "the failure must name the missing file, so the reader knows which input was absent",
);
assert.doesNotMatch(
  `${missing.stdout}${missing.stderr}`,
  /nothing published/,
  "the absent-input failure must not print 'nothing published': that sentence is what hid two days of films",
);

const nothing = run(empty);
assert.equal(nothing.status, 0, "an empty list is a real answer and must not fail the step");
assert.match(nothing.stdout, /nothing published; cache left alone/, "an empty list keeps its own sentence");

console.log("Publish cache step contract passed: it runs after the publishers, the worker records what it published, and an absent input fails instead of reading as an empty publish.");
