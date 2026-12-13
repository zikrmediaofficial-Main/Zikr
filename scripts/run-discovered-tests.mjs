#!/usr/bin/env node
/**
 * The discovered test suite.
 *
 * The test chain in package.json is a single line of three hundred commands, and a file that is not
 * in it never runs: 28 of the 355 test files were referenced by nothing at all, including two that
 * guard the contrast net. A line can be forgotten; a directory listing cannot.
 *
 * So this runner walks scripts/tests, decides how to run each file, and reports what passed. A file
 * that needs a particular runner says so in the manifest beside it rather than in every caller's
 * command line, and a file whose runner is unknown fails the run instead of being skipped: silence
 * is the failure mode this exists to remove.
 */
import { spawn } from "node:child_process";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

const TESTS_DIR = "scripts/tests";
const MANIFEST_PATH = "scripts/tests/runner-manifest.json";
const DEFAULT_TIMEOUT_MS = 180_000;
const CONCURRENCY = 4;

/** Runners by file extension, and the named runners a manifest entry may ask for. */
const RUNNERS = {
  "node": { command: "node", args: [] },
  "tsx": { command: "npx", args: ["tsx"] },
  "tsx-react-server": { command: "node", args: ["--conditions=react-server", "--import", "tsx"] },
  "python": { command: "python3", args: [] },
};

function loadManifest() {
  try {
    const parsed = JSON.parse(readFileSync(MANIFEST_PATH, "utf8"));
    const files = parsed.files && typeof parsed.files === "object" ? parsed.files : {};
    for (const [file, entry] of Object.entries(files)) {
      const runner = entry?.runner;
      if (!runner || !RUNNERS[runner]) {
        throw new Error(`runner-manifest.json names an unknown runner "${String(runner)}" for ${file}`);
      }
    }
    return files;
  } catch (error) {
    if (error?.code === "ENOENT") return {};
    throw error;
  }
}

function runnerFor(file, manifest) {
  const override = manifest[path.basename(file)]?.runner;
  if (override) return { name: override, ...RUNNERS[override] };
  if (file.endsWith(".test.mjs")) return { name: "node", ...RUNNERS.node };
  if (file.endsWith(".test.ts")) return { name: "tsx", ...RUNNERS.tsx };
  if (file.endsWith(".py")) return { name: "python", ...RUNNERS.python };
  return null;
}

export function discoverTests(directory = TESTS_DIR) {
  return readdirSync(directory)
    .filter((name) => /\.test\.(mjs|ts)$/.test(name) || name.endsWith(".py"))
    .map((name) => path.join(directory, name))
    .filter((file) => statSync(file).isFile())
    .sort();
}

/**
 * Files already named by a package.json script are skipped, so this runner adds the files the chain
 * forgot instead of running three hundred of them a second time. A file that leaves the chain is
 * picked up here on the next run without anyone maintaining a list.
 */
function filesTheChainAlreadyRuns() {
  const scripts = JSON.parse(readFileSync("package.json", "utf8")).scripts ?? {};
  const haystack = Object.values(scripts).join(" ");
  return (file) => haystack.includes(path.basename(file));
}

function runOne(file, manifest) {
  const runner = runnerFor(file, manifest);
  if (!runner) return Promise.resolve({ file, ok: false, output: "no runner is defined for this file" });
  return new Promise((resolve) => {
    const child = spawn(runner.command, [...runner.args, file], {
      stdio: ["ignore", "pipe", "pipe"],
      timeout: DEFAULT_TIMEOUT_MS,
    });
    let output = "";
    child.stdout.on("data", (chunk) => { output += chunk; });
    child.stderr.on("data", (chunk) => { output += chunk; });
    child.on("error", (error) => resolve({ file, ok: false, output: String(error?.message ?? error) }));
    child.on("close", (code, signal) => {
      const ok = code === 0 && !signal;
      resolve({ file, ok, output: output.trim(), signal: signal ?? null, code });
    });
  });
}

/** Last meaningful line of a failed test, for a report a reader can act on. */
function failureLine(result) {
  const lines = result.output.split("\n").map((line) => line.trim()).filter(Boolean);
  // The assertion's own message is the useful part: "expected: 1" alone does not say what broke.
  const assertion = lines.find((line) => /^AssertionError/.test(line));
  const message = lines.find((line) => /^message:/.test(line));
  const informative = lines.filter((line) => /AssertionError|Error:|expected|not ok|✖|Traceback/.test(line));
  const line = assertion ?? message ?? informative[informative.length - 1] ?? lines[lines.length - 1] ?? "(no output)";
  return line.slice(0, 200);
}

async function main() {
  const manifest = loadManifest();
  const only = process.argv.slice(2).filter((arg) => !arg.startsWith("-"));
  const tests = discoverTests();
  const runEverything = process.argv.includes("--all");
  const alreadyRun = filesTheChainAlreadyRuns();
  const selected = only.length > 0
    ? tests.filter((file) => only.some((name) => file.endsWith(name)))
    : tests.filter((file) => runEverything || !alreadyRun(file));
  if (selected.length === 0) {
    console.error("test-suite: nothing to run; the discovery found no test files" + (only.length ? " matching " + only.join(", ") : "") + ".");
    process.exitCode = 1;
    return;
  }

  const results = [];
  let cursor = 0;
  const workers = Array.from({ length: Math.min(CONCURRENCY, selected.length) }, async () => {
    while (cursor < selected.length) {
      const index = cursor;
      cursor += 1;
      results[index] = await runOne(selected[index], manifest);
    }
  });
  await Promise.all(workers);

  const failed = results.filter((result) => !result.ok);
  const byRunner = new Map();
  for (const result of results) {
    const runner = runnerFor(result.file, manifest)?.name ?? "unknown";
    byRunner.set(runner, (byRunner.get(runner) ?? 0) + 1);
  }

  for (const result of results) {
    if (result.ok) continue;
    console.error("FAIL " + result.file + (result.signal ? " (" + result.signal + ")" : "") + ": " + failureLine(result));
  }
  const runners = [...byRunner.entries()].map(([name, count]) => name + "=" + count).join(" ");
  const skipped = tests.length - selected.length;
  console.log(
    "test-suite: " + tests.length + " files discovered, " + results.length + " not in the chain, " +
    (results.length - failed.length) + " passed, " + failed.length + " failed (" + runners + ")" +
    (skipped > 0 ? ", " + skipped + " already run by the chain" : ""),
  );
  if (failed.length > 0) process.exitCode = 1;
}

if (process.argv[1]?.endsWith("run-discovered-tests.mjs")) {
  main().catch((error) => {
    console.error("test-suite: " + (error instanceof Error ? error.message : String(error)));
    process.exitCode = 1;
  });
}
