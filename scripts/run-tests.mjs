#!/usr/bin/env node
/**
 * The test chain, read from the directory instead of from a list.
 *
 * It used to be one long "test" line in package.json: 316 entries joined by &&. Every new test
 * meant editing that line, and because every open pull request edits the same line, every merge
 * to main conflicted with every open pull request. That cost a rebase, two workflow runs and a
 * round of messages per merge, and it hid a worse problem: 41 test files in scripts/tests were
 * never in the chain at all, so nothing ran them.
 *
 * So the suite is discovered:
 *
 *   scripts/tests/*.test.ts    -> tsx
 *   scripts/tests/*.test.mjs   -> node
 *   scripts/tests/*_test.py    -> python3
 *
 * Adding a test is adding a file. Nothing shared has to change. A file that needs a different
 * command goes in RUNNERS, and a file that must not run here goes in SKIP with the reason it
 * cannot, and scripts/tests/test-chain-coverage.test.mjs fails if either list is incomplete.
 */
import { spawn } from "node:child_process";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { availableParallelism } from "node:os";

const TESTS_DIR = "scripts/tests";

/**
 * A sweep that runs these files with the plain per-extension command produces false failures, because
 * they need the react-server condition or a different loader. If you are auditing the suite by hand
 * rather than through this runner, use the command here for these names, or you will spend the round
 * trip chasing an import guard instead of a defect. Five files cost one audit exactly that.
 */
/** Files that need a command other than the default for their extension. */
const RUNNERS = {
  // Imports the Kids content service to count the Supabase requests one detail read makes, and
  // that service carries the server-only guard: without the server condition the import throws
  // before a single request is counted and the failure is about the loader, not the cost.
  "kids-detail-read-cost.test.ts": ["node", "--conditions=react-server", "--import", "tsx"],
  "android-release-cache.test.ts": ["node", "--conditions=react-server", "--import", "tsx"],
  "youtube-oauth-credentials.test.ts": ["node", "--conditions=react-server", "--import", "tsx"],
  // Imports services that carry a server-only guard; the react-server condition resolves it to
  // the server variant instead of the module that throws outside a server render.
  "youtube-oauth-actor.test.ts": ["node", "--conditions=react-server", "--import", "tsx"],
  // Also imports through a server-only guard; it ran under the react-server condition in the
  // old chain, and discovery has to keep that command or it throws on import.
  "section-visibility-legacy.test.ts": ["node", "--conditions=react-server", "--import", "tsx"],
  // Imports verse-references, which carries a server-only guard; needs the server condition.
  "arabic-marks.test.ts": ["node", "--conditions=react-server", "--import", "tsx"],
  // Reads the baked occasions artefact through src/lib/server/public-asset, which carries the
  // server-only guard: without the server condition it throws on import instead of falling back.
  "ramadan-season-bake.test.ts": ["node", "--conditions=react-server", "--import", "tsx"],
  // Imports a service that reaches the database through server-only modules; the same dead-database
  // proof as the ramadan bake test, for the companions fallback.
  "companions-fallback-dead-database.test.ts": ["node", "--conditions=react-server", "--import", "tsx"],
  // Imports the companions service to compare its static category list with the exported label
  // map. That service carries the server-only guard, so without the server condition the import
  // throws before a single assertion runs and the test fails for a reason it is not about.
  "companions-category-vocabulary.test.ts": ["node", "--conditions=react-server", "--import", "tsx"],
  // Reads the baked audio artefact through src/lib/server/public-asset, which carries the
  // server-only guard: without the server condition it throws on import instead of falling back.
  "site-audio-bake.test.ts": ["node", "--conditions=react-server", "--import", "tsx"],
  // Reads the sitemap artefact through public-asset, which carries the server-only guard.
  "sitemap-lastmod.test.ts": ["node", "--conditions=react-server", "--import", "tsx"],
  // Imports the search service, which carries a server-only guard: without the server condition
  // the import throws before any assertion runs, so the breaker test would fail for the wrong reason.
  "search-index-breaker.test.ts": ["node", "--conditions=react-server", "--import", "tsx"],
  // The same guard, for the same reason: it imports the search service to prove that an unreadable
  // corpus is reported as unavailable rather than cached as an empty answer.
  "search-corpus-failure-not-cached.test.ts": ["node", "--conditions=react-server", "--import", "tsx"],
  "control-plane-contracts.test.mjs": ["node", "--test"],
  "mushaf-audio-preload.test.mjs": ["node"],
  "offline-export-parent-scope.test.mjs": ["node", "--test"],
  "offline-export-route-pruning.test.mjs": ["node", "--test"],
  // Reads the bundled editorial modules through getBundledLongformArticles to compare them with
  // the committed search index; the articles service carries a server-only guard.
  "article-search-index-parity.test.ts": ["node", "--conditions=react-server", "--import", "tsx"],
};

/**
 * Files that are in scripts/tests and are deliberately not run here, each with the reason.
 * An entry without a reason is not allowed: the point is that skipping is a decision someone
 * made, not a file everyone forgot.
 */
export const SKIP = {
  // This one needs the production database, and the suite must be able to run when the database is
  // not answering: on 2026-12-18 Supabase's origin stopped accepting connections and this file
  // turned every pull request red for a reason that was about Supabase rather than about the change,
  // which froze the merge of the fix for the build's own database dependency. It runs in
  // quality-gate.yml's "Live database" job instead: same file, same assertion, its own check, and
  // that check is not one of the two main requires, so a red there is visible without stopping a
  // merge. Moving it back into the suite is one line here.
  "english-body-mirrors.test.mjs":
    "needs the production database; runs in .github/workflows/quality-gate.yml (job live-database, check \"ZIKR / Live database\"), which reports without blocking merge",
};

/** Commands that are part of the suite but are not a test file. */
const CHECKS = [
  "node scripts/verify-no-committed-secrets.mjs",
  "node scripts/verify-migration-rls-coverage.mjs",
  "node scripts/verify-admin-action-guards.mjs",
  "node scripts/verify-backup-recovery-runbook.mjs",
  "node scripts/i18n/check-messages.mjs",
  "pnpm written-content:check",
  "pnpm video:providers:check",
  // A generated surface that nobody regenerates is a surface that drifts. Each of these has a
  // --check mode that compares the committed output against the file it is generated from, so a
  // stale copy fails here - on a plain `npm test`, before a merge - rather than being noticed later
  // by whoever reads CI. Add a generator to this list when you add one, not "remember to run it".
  "node scripts/generate-approved-sources.mjs --check",
  "node scripts/generate-clay-manifest-index.mjs --check",
  // The narrative corpus loader. Its --check compares the committed load migrations against the
  // corpus they are generated from and fails when none of them matches. On 2026-12-31 the loader in
  // the repository was two days stale while the database it feeds was older still, and nothing in the
  // suite looked: the corpus checkers verify the JSON, and nothing verified that the SQL carrying that
  // JSON to the reader still said the same thing. The check existed and was not run.
  "python3 scripts/generate-narrative-corpus-load.py --check",
  // The verse gate's own test. It existed beside the gate and nothing ran it - the same shape as the gate
  // itself, which the build never called until this change. Its manifest index is what ties a film to the
  // manifest it was built from, and that module is generated, so it is checked here too.
  "python3 scripts/clay-series/test_verse_gate.py",
  // Guards the recitation gate itself: an unapproved source, a missing sidecar, a hash that does not
  // match, and - since 2026-12-19 - a manifest that names no source at all, which the gate used to
  // fill in for itself. It runs here because it lived beside the gate and nothing ran it.
  "python3 scripts/clay-series/recitation/test_gate.py",
  // The English-body quote check. It existed and ran nowhere, which is the shape of guard this
  // repository keeps finding: a check that passes by not running. Its two ways to pass are the
  // entry's stored pages (compared by printed page, never page_id) and a cited hadith in the
  // stored corpus with the words matching; it fails on an entry with no stored range rather than
  // skipping it, and it carries no allowlist.
  "node scripts/verify-english-quotes.mjs",
  // The rest of the corpus gates. They were all run by hand until 2026-12-31, which is how a quote
  // checker blind to every English body stayed blind with every gate green. Each fails rather than
  // skipping: an entry with no stored range is a failure, and none of them carries an allowlist.
  "node scripts/verify-corpus-quotes.mjs",
  "node scripts/verify-corpus-citations.mjs",
  "node scripts/verify-lessons-quotations.mjs",
  "node scripts/validate-narrative-corpus.mjs",
];

/** The plan: what this runner would execute, in order, as { label, command, args }. */
export function plan({ dir = TESTS_DIR } = {}) {
  const entries = [];
  for (const check of CHECKS) {
    const [command, ...args] = check.split(" ");
    entries.push({ label: check, command, args });
  }

  const files = readdirSync(dir)
    .filter((name) => !(name in SKIP))
    .filter((name) => /\.test\.(ts|mjs)$/.test(name) || /_test\.py$/.test(name))
    .sort();

  for (const name of files) {
    const path = join(dir, name);
    const special = RUNNERS[name];
    if (special) {
      const [command, ...args] = special;
      entries.push({ label: path, command, args: [...args, path] });
    } else if (name.endsWith(".test.ts")) {
      entries.push({ label: path, command: "tsx", args: [path] });
    } else if (name.endsWith(".test.mjs")) {
      entries.push({ label: path, command: "node", args: [path] });
    } else {
      entries.push({ label: path, command: "python3", args: [path] });
    }
  }
  return entries;
}

/**
 * The annotation grammar CI reads: a line starting with one of these prefixes becomes an error,
 * warning, notice or fold in the run's UI, whatever the exit code says.
 *
 * A test that prints one of them turns a PASSING check into a red-looking one. On 2026-12-20 a
 * fixture string in cache-purge-failure-visible.test.ts ("cache purge failed: HTTP 403 forbidden",
 * printed through the guard's own ::error:: line) was read as a live production failure twice, by
 * two different lanes, and both times sent the investigation to production instead of the test.
 * The suite therefore refuses to let any test write one: it captures each test's output, passes it
 * through unchanged, and fails on the file and the line that produced an annotation.
 */
const ANNOTATION_PREFIX = /^\s*::(error|warning|notice|group|endgroup|debug|add-mask|stop-commands)::/;

function annotationLines(output) {
  return String(output ?? "")
    .split("\n")
    .filter((line) => ANNOTATION_PREFIX.test(line));
}

/**
 * How long one entry may run. Fifteen minutes is generous for this suite and short enough that a
 * hang returns with its own output instead of holding the job open until CI kills it.
 */
const TEST_TIMEOUT_MS = Number(process.env.ZIKR_TEST_TIMEOUT_MS ?? 15 * 60 * 1000);
export const TEST_CONCURRENT_LIMIT = 8;

export function resolveTestConcurrency(raw, cpuCount = 1) {
  const requested = typeof raw === "string" && raw.trim() ? Number(raw) : 4;
  if (!Number.isFinite(requested)) return 4;
  const cpuBound = Math.max(1, Math.min(TEST_CONCURRENT_LIMIT, Math.trunc(cpuCount)));
  return Math.max(1, Math.min(cpuBound, Math.trunc(requested)));
}

/** The entry being run right now, so a signal can say which test's output was cut off. */
let inFlight = new Set();

/**
 * Everything already written, kept so an abnormal exit can put it on stderr before the process
 * goes down. The runner used to hand the child the terminal (stdio: "inherit"), which streamed
 * output live and lost nothing; capturing it to read the stream trades that for a buffer, and a
 * buffer dies with the process unless it is flushed on the way out. A segfault, an OOM or a
 * SIGTERM is exactly the case where the last line printed is the evidence.
 */
let pendingOutput = "";

function flushPending(reason) {
  if (pendingOutput) {
    process.stderr.write(`\n[run-tests] output not yet attributed (${reason}):\n${pendingOutput}`);
    pendingOutput = "";
  }
}

for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) {
  process.on(signal, () => {
    const labels = [...inFlight];
    process.stderr.write(`\n[run-tests] ${signal}${labels.length ? " while running " + labels.join(", ") : ""}\n`);
    flushPending(signal);
    process.exit(130);
  });
}

process.on("uncaughtException", (error) => {
  const labels = [...inFlight];
  process.stderr.write(`\n[run-tests] crashed${labels.length ? " while running " + labels.join(", ") : ""}: ${error?.message ?? error}\n`);
  flushPending("crash");
  process.exit(1);
});

function evaluateResult(result) {
  if (result.timedOut) {
    return {
      exitCode: 137,
      message: `\n✗ killed after ${TEST_TIMEOUT_MS} ms: ${result.entry.label}`,
    };
  }
  if (result.signal) {
    return {
      exitCode: 137,
      message: `\n✗ killed by ${result.signal}: ${result.entry.label}`,
    };
  }
  if (result.spawnError) {
    return {
      exitCode: 1,
      message: `\n✗ could not start: ${result.entry.label}\n  ${result.spawnError.message}`,
    };
  }
  const leaked = [...annotationLines(result.stdout), ...annotationLines(result.stderr)];
  if (leaked.length > 0) {
    let message = `\n✗ printed a CI annotation: ${result.entry.label}\n`;
    message += "  A test must not write ::error::, ::warning::, ::notice:: or ::group:: — CI turns the line into a red annotation on a passing check.\n";
    message += "  Capture the stream and assert on what was written instead. Lines:\n";
    for (const line of leaked.slice(0, 5)) message += `    ${line.trim().slice(0, 200)}\n`;
    message += `  ${result.index - 1} entries before this one`;
    return { exitCode: 1, message };
  }
  if (result.status !== 0) {
    return {
      exitCode: result.status ?? 1,
      message:
        `\n✗ failed: ${result.entry.label}\n` +
        `  ${result.entry.command} ${result.entry.args.join(" ")}\n` +
        `  ${result.index - 1} entries before this one`,
    };
  }
  return null;
}

function main() {
  const only = process.argv.find((arg) => arg.startsWith("--filter="))?.slice("--filter=".length);
  const entries = plan().filter((entry) => !only || entry.label.includes(only));
  const started = Date.now();
  let ran = 0;
  const runOne = (entry, index) => new Promise((resolve) => {
    const label = entry.label;
    ran = Math.max(ran, index);
    process.stdout.write(`\n▶ [${index}/${entries.length}] ${label}\n`);
    inFlight.add(label);
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    let spawnError = null;
    let child;
    try {
      child = spawn(entry.command, entry.args, { stdio: ["ignore", "pipe", "pipe"] });
    } catch (error) {
      spawnError = error;
    }
    if (!child) {
      inFlight.delete(label);
      resolve({ entry, index, stdout, stderr, status: 1, spawnError });
      return;
    }
    child.stdout.on("data", (chunk) => { stdout += String(chunk); });
    child.stderr.on("data", (chunk) => { stderr += String(chunk); });
    child.on("error", (error) => { spawnError = error; });
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGKILL");
    }, TEST_TIMEOUT_MS);
    child.on("close", (status, signal) => {
      clearTimeout(timer);
      inFlight.delete(label);
      resolve({ entry, index, stdout, stderr, status, signal, timedOut, spawnError });
    });
  });

  const runChecksSequentially = async (items) => {
    for (let position = 0; position < items.length; position += 1) {
      const item = items[position];
      const result = await runOne(item.entry, item.index);
      process.stdout.write(result.stdout);
      process.stderr.write(result.stderr);
      const failure = evaluateResult(result);
      if (failure) {
        console.error(failure);
        process.exit(failure.exitCode);
      }
    }
  };

  const runParallel = async (items) => {
    const concurrency = resolveTestConcurrency(
      process.env.ZIKR_TEST_CONCURRENCY,
      Number(process.env.ZIKR_TEST_CPU_COUNT ?? availableParallelism()),
    );
    let next = 0;
    let failure = null;
    const worker = async () => {
      while (!failure && next < items.length) {
        const position = next++;
        const item = items[position];
        const result = await runOne(item.entry, item.index);
        process.stdout.write(result.stdout);
        process.stderr.write(result.stderr);
        const found = evaluateResult(result);
        if (found) failure = found;
      }
    };
    await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, worker));
    if (failure) {
      console.error(failure.message);
      process.exit(failure.exitCode);
    }
  };

  const checks = [];
  const tests = [];
  entries.forEach((entry, offset) => {
    const item = { entry, index: offset + 1 };
    if (entry.label.startsWith("scripts/tests/")) tests.push(item);
    else checks.push(item);
  });

  runChecksSequentially(checks)
    .then(() => runParallel(tests))
    .then(() => {
      const seconds = ((Date.now() - started) / 1000).toFixed(1);
      console.log(`\n✓ ${ran} entries passed in ${seconds}s`);
    })
    .catch((error) => {
      console.error(`\n✗ test runner crashed: ${error?.message ?? error}`);
      process.exit(1);
    });
}

if (import.meta.url === `file://${process.argv[1]}`) main();
