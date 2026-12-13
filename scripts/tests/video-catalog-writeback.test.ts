import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

/**
 * A re-render of an already-published video must refresh the catalog row it is published under.
 *
 * This is the test the fix needed and the reason it exists: on 2026-12-13 the catalog registration
 * path returned early for an already-published row, which preserved the row by never refreshing it.
 * The catalog then described the previous render — its master, its approval fingerprint, its QA
 * snapshot — while the generation request described the new one. The publisher reads the catalog,
 * so a correct re-render failed its own approval gate with
 *
 *   "The catalog automated QA snapshot does not match the current generation request."
 *
 * and could never go out. The video was fine; the row that vouched for it was stale.
 *
 * The assertions are about behaviour the code must keep, not about the shape of the fix:
 *   1. the published branch does not return before it writes,
 *   2. the write is fenced on the published row and on its revision,
 *   3. the write carries the media and its approval, not only the URL,
 *   4. the write leaves everything the site shows alone.
 */

const source = readFileSync(
  path.join(process.cwd(), "scripts", "jobs", "template-video-automation.ts"),
  "utf8",
);

const branchStart = source.indexOf("const existingPublished = existingVideo?.published === true;");
assert.ok(branchStart > 0, "the published-record branch must exist");
const branchEnd = source.indexOf("if (options.recoverPurgedRecord === true", branchStart);
assert.ok(branchEnd > branchStart, "the published-record branch must end before the recovery path");
const branch = source.slice(branchStart, branchEnd);

// 1. It must not return before writing. A `return` that appears before the PATCH is the exact
//    shape of the bug: preserving the row by never touching it.
const patchAt = branch.indexOf('"/rest/v1/videos?id=eq."');
assert.ok(patchAt > 0, "a published re-render must PATCH the catalog row rather than return early");
const returnBeforePatch = branch.slice(0, patchAt).includes("return {");
assert.equal(
  returnBeforePatch,
  false,
  "the published branch must not return before it writes, or a re-render leaves the catalog stale",
);

// 2. Fenced on the published row and on the revision that was read.
assert.ok(
  branch.includes('"&published=eq.true"'),
  "the refresh must be fenced on published=eq.true so it cannot touch an unpublished record",
);
assert.ok(
  branch.includes("buildNextRowVersionUpdatedAt(existingVideo?.updated_at ?? null)"),
  "the refresh must be fenced on the row revision it read, or it overwrites a concurrent change",
);
assert.ok(
  branch.includes("changed during a re-render refresh"),
  "a refresh that matches no row must fail loudly rather than silently leave the catalog stale",
);

// 3. The media and its approval travel together. A write that moved the URL but not the snapshot
//    hash would pass the first gate and fail the second, which is how this was found.
for (const field of [
  "generatedVideoUrl",
  "videoUrl",
  "contentHash",
  "sourceHash",
  "approvalSnapshotHash",
  "automatedVideoQa",
]) {
  assert.ok(
    branch.includes(field),
    `the refresh must carry ${field}; a re-render that moves the master must move the approval with it`,
  );
}
assert.ok(
  branch.includes("...(existingVideo?.metadata ?? {})"),
  "the refresh must merge over the existing metadata rather than replacing the row's whole document",
);

// 4. What the site shows is not the renderer's to change. This is checked against the PATCH body
//    rather than the whole branch: `published: true` appears in the return value, which is a
//    statement about the row, not a write to it.
const bodyAt = branch.indexOf("body: JSON.stringify({");
assert.ok(bodyAt > 0, "the refresh must have an explicit request body");
const body = branch.slice(bodyAt, branch.indexOf("}),", bodyAt));
for (const field of ["published:", "slug:", "title:"]) {
  assert.equal(
    body.includes(field),
    false,
    `the refresh must not write ${field}; the guard was right to protect what the site shows`,
  );
}

console.log(
  "video catalog write-back: a published re-render refreshes master, snapshot and QA on the row the publisher reads",
);
