#!/usr/bin/env node
/**
 * Commit the verified recitation timing allowlist - but only when the thing that was measured is
 * still the thing on main.
 *
 * The nightly verifier measures for up to four hours on a checkout taken at the start. Two
 * different things can go wrong between that checkout and the push, and the first version of this
 * job only handled one of them:
 *
 *   1. main moved, so the push was a non-fast-forward. That is git's problem, and a rebase fixes
 *      it.
 *   2. main moved in a way that changes what the measurement means - the audio manifest, the
 *      mushaf pages, the tokeniser, the verifier's own rules. A rebase of those is clean in git
 *      terms and still lands an allowlist measured against something that no longer exists. A
 *      clean rebase is not evidence that the measurement is valid.
 *
 * So the inputs that govern the measurement are pinned by digest before anything is measured, and
 * compared against the rebased tip before anything is written. Drift in a pinned input is not a
 * conflict to resolve and not a retry to attempt: the run writes nothing and says which input
 * moved, because the answer is a new measurement.
 *
 * The measured allowlist is never pushed to main. It is rebased on the latest main, pushed to a
 * unique automation branch, and opened as a pull request for review. Branch protection is not
 * something a scheduled job gets to argue with.
 */
import { execFileSync } from "node:child_process";
import { appendFileSync, readFileSync } from "node:fs";

const args = process.argv.slice(2);
const arg = (name, fallback = null) => {
  const at = args.indexOf(`--${name}`);
  return at === -1 ? fallback : args[at + 1];
};
const inputs = args.reduce((all, value, index) => (value === "--input" ? [...all, args[index + 1]] : all), []);

const allowlist = arg("allowlist");
const message = arg("message") ?? "chore(quran): refresh the verified recitation timing allowlist";
const remote = arg("remote", "origin");
const branch = arg("branch", "main");
const pushBranch = arg("push-branch", `automation/quran-timing-allowlist-${process.env.GITHUB_RUN_ID ?? Date.now()}`);

function stop(code, text) {
  console.error(`commit-timing-allowlist: ${text}`);
  process.exit(code);
}

const git = (...argv) => execFileSync("git", argv, { encoding: "utf8" }).trim();

if (!allowlist) stop(1, "--allowlist is required");
if (inputs.length === 0) stop(1, "at least one --input is required; an unpinned measurement cannot be checked");

/** Digest of one pinned input at a revision: a blob hash for a file, a tree hash for a directory. */
function digestOf(input, revision = "HEAD") {
  try {
    return git("rev-parse", `${revision}:${input}`);
  } catch {
    return "missing";
  }
}

/** The measurement's inputs as they stood when the run started. */
const pinned = new Map(inputs.map((input) => [input, digestOf(input)]));

const changed = () => {
  try {
    git("diff", "--quiet", "--", allowlist);
    return false;
  } catch {
    return true;
  }
};

if (!changed()) {
  console.log("commit-timing-allowlist: the allowlist did not change; nothing to commit");
  process.exit(0);
}

git("add", "--", allowlist);
try {
  git("commit", "-m", message);
} catch (error) {
  stop(1, `could not commit ${allowlist}: ${String(error.stderr ?? error).trim().split("\n")[0]}`);
}

const drifted = () => inputs.filter((input) => digestOf(input) !== pinned.get(input));

let lastPushError = "";
for (let attempt = 1; attempt <= 3; attempt += 1) {
  try {
    git("fetch", "--quiet", remote, branch);
  } catch (error) {
    stop(1, `could not fetch ${remote} ${branch}: ${String(error.stderr ?? error).trim().split("\n")[0]}`);
  }
  try {
    git("rebase", "--quiet", `${remote}/${branch}`);
  } catch {
    try {
      git("rebase", "--abort");
    } catch {
      /* nothing to abort */
    }
    stop(1, `the allowlist conflicts with ${branch}; this needs a person, not a retry`);
  }
  const moved = drifted();
  if (moved.length > 0) {
    stop(
      2,
      `measured inputs changed while the run was measuring, so this allowlist describes a corpus that no longer exists. Not pushing; re-run the verifier. Moved: ${moved.join(", ")}`,
    );
  }
  try {
    git("push", "--quiet", remote, `HEAD:refs/heads/${pushBranch}`);
    const repository = process.env.GITHUB_REPOSITORY;
    const token = process.env.GH_TOKEN ?? process.env.GITHUB_TOKEN;
    if (!repository || !token) {
      stop(1, "the automation branch was pushed, but GITHUB_REPOSITORY/GH_TOKEN is missing so a pull request cannot be opened");
    }
    const existing = execFileSync(
      "gh",
      ["pr", "list", "--repo", repository, "--base", branch, "--head", pushBranch, "--state", "open", "--json", "number", "--jq", ".[0].number // empty"],
      { encoding: "utf8", env: { ...process.env, GH_TOKEN: token } },
    ).trim();
    if (!existing) {
      execFileSync(
        "gh",
        [
          "pr", "create", "--repo", repository, "--base", branch, "--head", pushBranch,
          "--title", "chore(quran): refresh the verified recitation timing allowlist",
          "--body",
          [
            "Automated timing allowlist generated from the current mushaf/audio inputs.",
            "",
            "The verifier pinned every measurement input by Git object digest and rechecked those digests after rebasing on the latest main.",
            "The schedule remains disabled pending a successful full verification run. Review the verdict artifact and diff before merging.",
            "",
            "This workflow never pushes directly to main.",
          ].join("\n"),
        ],
        { stdio: "inherit", env: { ...process.env, GH_TOKEN: token } },
      );
    } else {
      console.log(`commit-timing-allowlist: updated automation branch for existing PR #${existing}`);
    }
    const summary = `commit-timing-allowlist: pushed ${pushBranch} and opened/updated a PR against ${branch} on attempt ${attempt} (${inputs.length} pinned input(s) unchanged)`;
    console.log(summary);
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary + "\n");
    process.exit(0);
  } catch (error) {
    lastPushError = String(error.stderr ?? error);
    if (/protected branch|not authorized|permission|refusing to allow|403/i.test(lastPushError)) {
      stop(1, `could not push the reviewed automation branch ${pushBranch}: ${lastPushError.trim().split("\n")[0]}`);
    }
  }
}

stop(1, `could not push the allowlist after three attempts; ${branch} kept moving. Last error: ${lastPushError.trim().split("\n")[0]}`);
