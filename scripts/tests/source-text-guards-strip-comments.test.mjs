/**
 * A guard that matches source text must not be satisfiable by prose.
 *
 * This is the ratchet behind the class, not another instance of it. Three guards in this suite were
 * fooled in one day by the same trick - writing about the thing instead of doing it:
 *
 *   - github-user-agent-everywhere was satisfied by a comment reading "no User-Agent" on a file
 *     that sent no header;
 *   - app-timeouts-below-role-limits skipped nine real request timeouts because a comment sat
 *     between the call and its option;
 *   - admin-video-retry-step-up stayed green with the real `requireAdminApi('kids.manage')` call
 *     commented out, because the comment left behind still contained the permission name.
 *
 * Each was fixed by reading the file through `stripComments` (`scripts/lib/source-code.mjs`). There
 * are 186 test files that assert on source text and only a handful were fixed by hand, so this
 * file holds the rest: every test that asserts a token is present in source it read off disk is an
 * offender until it strips comments, and the list can only get shorter.
 *
 * WHAT COUNTS AS AN OFFENDER
 *   - a presence assertion over source text: `assert.ok(x.includes(...))`, `assert.match(x, /.../)`,
 *     `assert.ok(/.../.test(x))`. Presence, not absence: `assert.ok(!x.includes(...))` cannot be
 *     satisfied by prose, it can only be broken by it.
 *   - a read of a migration `.sql` file. The stripper understands `//` and `/* *\/`, not `--`, so a
 *     `--` comment in a migration can still satisfy a migration assertion. Those reads are counted
 *     so the number cannot look finished while they are still raw.
 *
 * WHAT DOES NOT COUNT, and why the exclusion is by rule rather than by list
 *   - a test that imports `stripComments` is assumed to strip. That is the only way to leave this
 *     baseline: adopt the stripper. There is no opt-out list, because an opt-out list is how a
 *     ratchet becomes decoration.
 *   - files with no presence assertion and no migration read are not offenders at all, so the
 *     baseline is the honest size of the class rather than the size of the suite.
 *
 * FAIL CLOSED IN BOTH DIRECTIONS, as `app-timeouts-baseline.json` does: a new offender is red, and
 * a recorded offender that has stopped offending is red too, because a baseline entry nobody removes
 * becomes a permanent exemption. The entry leaves in the change that fixed it.
 *
 * KEYED BY THE ASSERTION, NOT THE LINE. A keyed-by-line ratchet reds whenever unrelated lines are
 * added above an offender, which teaches everyone to rewrite the baseline without reading it. The
 * line stays in the failure message, where it is useful.
 */
import assert from "node:assert/strict";
import { appendFileSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const TESTS_DIR = "scripts/tests";
const BASELINE_PATH = "scripts/source-text-guards-baseline.json";

/** A presence assertion over a variable: the subject can be a string read from disk. */
const PRESENCE = /assert\.(ok|match)\(/;
const SUBJECT_TEST = /\.includes\(|\.test\(/;
const NEGATED = /assert\.ok\(\s*!/;
/**
 * A read of a migration file, whose `--` comments `stripComments` does not remove.
 *
 * Wrapped in `stripSqlComments` it is compliant; that is the whole condition, so the check looks at
 * the text before the path rather than at the line the path happens to sit on - the read is
 * routinely written across four lines, and a line-keyed rule would miss or misjudge it.
 */
const MIGRATION_PATH = /readFileSync\(\s*(["'`])([^"'`]*migrations\/[^"'`]*\.sql)\1/g;
const SQL_WRAPPER = "stripSqlComments(";

/**
 * Whether a file's `stripComments(` really strips.
 *
 * The check above finds `stripComments(` before a read, and that was only a naming
 * convention: a wrapper may shadow the stripper's name and do something else, and the
 * guard would take it at its word. A file that imports the stripper and calls it plainly
 * is honest. A file that defines its own `stripComments` must have that definition call
 * one of the names it imported from the shared module - which, if it shadows the name,
 * it can only do under an alias.
 *
 * One level is enough for this class: the failure the ratchet exists for is prose standing
 * in for a call, and a wrapper that never reaches the stripper is the same failure one
 * step removed.
 */
function stripperIsHonest(source) {
  const imported = source.match(/import\s*\{([^}]*)\}\s*from\s*["'][^"']*source-code\.mjs["']/);
  const importedNames = imported
    ? imported[1]
        .split(",")
        .map((name) => name.trim().split(/\s+as\s+/).pop().trim())
        .filter(Boolean)
    : [];
  const definition =
    source.match(/(?:const|let|var)\s+stripComments\s*=\s*([\s\S]{0,300}?);\s*\n/) ??
    source.match(/function\s+stripComments\s*\([^)]*\)\s*\{([\s\S]{0,300}?)\}/);
  if (!definition) return true; // no local wrapper: the call goes to the import
  // The wrapper's own body only. A window of a few hundred characters ran past the end of
  // the definition and found the next honest read in the file, which made a wrapper that
  // returns its input unchanged look honest.
  const body = definition[1];
  return importedNames.some((name) => new RegExp(`\\b${name}\\s*\\(`).test(body));
}

const offenders = [];

// The rule is only worth having if it can fail. Proved on two sources here rather than
// trusted, the same way every other guard in this suite was proved against the code it
// was written for.
assert.equal(
  stripperIsHonest('import { stripComments } from "../lib/source-code.mjs";\nstripComments(readFileSync(p, "utf8"));'),
  true,
  "a plain call to the imported stripper must count as stripping",
);
assert.equal(
  stripperIsHonest(
    'import { stripComments as stripJsComments } from "../lib/source-code.mjs";\nconst stripComments = (source) => normalize(source);\nstripComments(readFileSync(p, "utf8"));',
  ),
  false,
  "a wrapper that shadows the name without calling the import must not count as stripping",
);
assert.equal(
  stripperIsHonest(
    'import { stripComments as stripJsComments } from "../lib/source-code.mjs";\nconst stripComments = (source) => normalize(stripJsComments(source));\nstripComments(readFileSync(p, "utf8"));',
  ),
  true,
  "a wrapper that calls the import under an alias must count as stripping",
);for (const name of readdirSync(TESTS_DIR).sort()) {
  if (!/\.(mjs|ts)$/.test(name) || name.includes(".integration")) continue;
  const path = join(TESTS_DIR, name);
  const source = readFileSync(path, "utf8");
  // A file is asked whether it reads source it did not strip, rather than whether it mentions the
  // stripper. A file that only reads workflows or JSON has nothing to strip, and counting its
  // assertions would put an entry in the baseline that no fix could ever remove.
  // The argument itself must name a source, or the read must be inside a `read`/`readSource`
  // helper (whose callers pass source paths). A window around the call was too loose: a file that
  // only reads workflows was being counted because a path appeared in an assertion string nearby.
  const rawSourceReads = [...source.matchAll(/readFileSync\(([^)]*)\)/g)].filter((match) => {
    const arg = match[1];
    const before = source.slice(Math.max(0, match.index - 200), match.index);
    if (before.includes("stripComments(") && stripperIsHonest(source)) return false;
    if (/(?:src|scripts)\/[^"'`]*\.(?:ts|tsx|mjs)/.test(arg)) return true;
    return /const (?:read|readSource) = \([^)]*\) =>\s*$/.test(before) && !before.includes("stripComments(");
  }).length;
  const strips = rawSourceReads === 0;
  const lines = source.split("\n");
  for (const match of source.matchAll(MIGRATION_PATH)) {
    const before = source.slice(Math.max(0, match.index - 200), match.index);
    if (before.includes(SQL_WRAPPER)) continue;
    const line = source.slice(0, match.index).split("\n").length;
    offenders.push({
      key: `${path}  migration read: ${match[2]}`,
      message: `${path}:${line}  reads ${match[2]} without stripSqlComments, so a -- comment can stand in for the statement`,
    });
  }
  lines.forEach((line, index) => {
    const trimmed = line.trim();
    if (strips) return;
    if (!PRESENCE.test(line) || NEGATED.test(line) || !SUBJECT_TEST.test(line)) return;
    offenders.push({
      key: `${path}  ${trimmed}`,
      message: `${path}:${index + 1}  asserts a token is present in source text and does not strip comments: ${trimmed.slice(0, 120)}`,
    });
  });
}

if (process.argv.includes("--write-baseline")) {
  writeFileSync(BASELINE_PATH, JSON.stringify([...new Set(offenders.map((o) => o.key))].sort(), null, 2) + "\n");
  console.log(`recorded ${offenders.length} offender(s) in ${BASELINE_PATH}`);
  process.exit(0);
}

let baseline = [];
try {
  baseline = JSON.parse(readFileSync(BASELINE_PATH, "utf8"));
} catch {
  baseline = [];
}
const known = new Set(baseline);
const offenderKeys = new Set(offenders.map((o) => o.key));
const added = offenders.filter((o) => !known.has(o.key));
const fixed = baseline.filter((key) => !offenderKeys.has(key));

const summary = `source-text guards ratchet: ${offenders.length} recorded of ${new Set(offenders.map((o) => o.key.split("  ")[0])).size} file(s), ${fixed.length} fixed since the baseline`;
console.log(summary);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary + "\n");

assert.deepEqual(
  added,
  [],
  `a guard that matches source text without stripping comments can be satisfied by writing about the thing instead of doing it:\n${added.map((o) => o.message).join("\n")}`,
);
assert.equal(
  fixed.length,
  0,
  `${fixed.length} recorded offender(s) no longer offend. Remove them from ${BASELINE_PATH} in the change that fixed them, not on their own to make this pass:\n${fixed.join("\n")}`,
);
