// A value the panel did not read must never become a zero.
//
// The panel's own formatter states the rule: stat-card's formatMetric renders a number the source
// did not return as غير متاح, never as zero. The defect this test exists for is the narrower one:
// a source that is deliberately nullable - it carries null when its read fails - and a caller that
// coerces that null to 0 on the way to the screen. The panel then reports a measurement nobody took,
// and reports it as an all-clear.
//
// The sources are named, not pattern-matched. A test over every "?? 0" would fail on the arithmetic
// that legitimately uses it and would say nothing about which source lost its null. Each entry names
// the expression and the place that proves the null path still exists, so if a source stops being
// nullable this test fails and has to be updated rather than quietly guarding nothing.
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const SOURCES = [
  {
    // The command centre's fallback snapshot, built when the read throws, sets the queue counts to
    // null. That null is the truth and the cleanup section depends on it.
    expression: /snapshot\.queues\.video(?:Failed|Pending|Processing|RetryWait)\s*\?\?\s*0/,
    nullPath: {
      file: "src/features/admin/components/admin-platform-command-center.tsx",
      pattern: /videoFailed:\s*null/,
      says: "the fallback snapshot still sets videoFailed to null",
    },
    why: "an unread queue count is not a queue with nothing in it",
  },
  {
    // getAdminSnapshot sets the drafts metric to null when the content library could not be read.
    expression: /metrics\.find\([^\n]*\)\?\.value\s*\?\?\s*0/,
    nullPath: {
      file: "src/features/admin/services/platform.ts",
      pattern: /value:\s*drafts/,
      says: "the drafts metric still travels as a value that can be null",
    },
    why: "an unread library is not a library with nothing waiting for review",
  },
  {
    // The worker report carries null when it arrived without a timestamp.
    expression: /flags\.ageMinutes\s*\?\?\s*0/,
    nullPath: {
      file: "src/features/videos/providers/worker-reported-flags.ts",
      pattern: /ageMinutes:\s*number\s*\|\s*null/,
      says: "ageMinutes is still declared nullable",
    },
    why: "a report with no timestamp is not a report from this second",
  },
  {
    // The purge receipt's counts are null when the server did not report them.
    expression: /(?:removedQueueRows|removedCatalogRows|cloudinaryAssetsDeleted|cloudinaryBytesDeleted|storageObjectsDeleted|generationRowsRedacted|automationRunsRedacted|generationMediaPointersCleared)\s*\?\?\s*0/,
    nullPath: {
      file: "src/features/admin/components/purge-generated-videos-control.tsx",
      pattern: /cloudinaryAssetsDeleted:\s*number\s*\|\s*null/,
      says: "the purge result still types its counts as nullable",
    },
    why: "a receipt that says zero rows removed when the server said nothing is a claim nobody made",
  },
];

// Admin surfaces only. src/features/videos carries one instance of the same defect that is fixed in
// its own patch; that patch adds the root here, so the scan grows with the fix instead of starting
// red on a tree that has not had it yet.
const ROOTS = ["src/app/(ar)/admin", "src/features/admin"];
const files = [];
function walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (/\.(tsx?|mjs)$/.test(entry.name)) files.push(full);
  }
}
for (const root of ROOTS) walk(root);

// The null paths have to still exist, or this test is guarding something that is no longer there.
for (const source of SOURCES) {
  const text = readFileSync(source.nullPath.file, "utf8");
  assert.ok(
    source.nullPath.pattern.test(text),
    `${source.nullPath.file} no longer shows that ${source.nullPath.says}; update this test instead of leaving it guarding a source that changed shape`,
  );
}

const offenders = [];
for (const file of files) {
  const lines = readFileSync(file, "utf8").split("\n");
  lines.forEach((line, index) => {
    if (line.trimStart().startsWith("//")) return;
    for (const source of SOURCES) {
      if (source.expression.test(line)) {
        offenders.push(`${file}:${index + 1}  ${source.why}\n    ${line.trim()}`);
      }
    }
  });
}

assert.deepEqual(
  offenders,
  [],
  `a nullable source is coerced to zero again:\n  ${offenders.join("\n  ")}`,
);

console.log(`admin-nullable-sources: ${SOURCES.length} nullable sources, ${files.length} files, no coercion to zero.`);
