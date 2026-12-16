#!/usr/bin/env node
/**
 * Which deploy is the post-deploy check actually judging?
 *
 * The race this exists for: a load check for deploy A can finish after deploy B has gone live.
 * head_sha tells the workflow which run triggered it; it does not tell it what the checker was
 * hitting. An unpinned `wrangler rollback` then rolls back B - a deploy nobody judged - and can
 * split the public and admin Workers while doing it.
 *
 * So the check pins its target before it sweeps: the version ids and served commit recorded by
 * the deploy that triggered it, against what the site reports now. Three answers, and only one
 * of them permits a sweep:
 *
 *   pinned      the site is serving exactly the pair this check was started for
 *   superseded  the site has moved on; there is nothing here to judge, and nothing to roll back
 *   unknown     the live state could not be read, which is not evidence of either
 *
 * `unknown` never sweeps. A check that reports a conclusion it could not see is the failure this
 * repository keeps repeating.
 */

/** The three answers, as one value so callers cannot invent a fourth. */
export const PIN_STATES = Object.freeze(["pinned", "superseded", "unknown"]);

/**
 * @param {{sha: string, publicVersionId: string, adminVersionId: string} | null} expected
 *   What the triggering deploy recorded.
 * @param {{sha: string, publicVersionId: string, adminVersionId: string} | null} live
 *   What the site reports now.
 */
export function pinState(expected, live) {
  if (!expected || !live) return "unknown";
  if (!expected.sha || !expected.publicVersionId || !expected.adminVersionId) return "unknown";
  if (!live.sha || !live.publicVersionId || !live.adminVersionId) return "unknown";
  if (expected.sha !== live.sha) return "superseded";
  if (expected.publicVersionId !== live.publicVersionId) return "superseded";
  if (expected.adminVersionId !== live.adminVersionId) return "superseded";
  return "pinned";
}

/** A short sentence a human reads on the run summary. */
export function describePin(expected, live, state) {
  const want = expected ? `${expected.sha.slice(0, 8)} (${expected.publicVersionId} + ${expected.adminVersionId})` : "nothing recorded";
  const got = live ? `${live.sha.slice(0, 8)} (${live.publicVersionId} + ${live.adminVersionId})` : "unreadable";
  if (state === "pinned") return `Judging ${want}: the site serves that pair.`;
  if (state === "superseded") return `Superseded: this check was started for ${want}, the site now serves ${got}. Nothing is judged and nothing is rolled back.`;
  return `Cannot pin: expected ${want}, read ${got}. No sweep, because a check that cannot see its target must not report on it.`;
}

const isMain = import.meta.url === `file://${process.argv[1]}`;
if (isMain) {
  const args = process.argv.slice(2);
  const arg = (name, fallback) => {
    const index = args.indexOf(`--${name}`);
    return index >= 0 && args[index + 1] !== undefined ? args[index + 1] : fallback;
  };
  const readJson = (path) => {
    if (!path) return null;
    try { return JSON.parse(readFileSync(path, "utf8")); } catch { return null; }
  };
  const { readFileSync, appendFileSync } = await import("node:fs");
  const expected = readJson(arg("expected", ""));
  const live = readJson(arg("live", ""));
  const state = pinState(expected, live);
  const line = describePin(expected, live, state);
  if (state === "pinned") console.log(line);
  else if (state === "superseded") console.log(`::notice::${line}`);
  else console.error(`::error::${line}`);
  const out = arg("github-output", "");
  if (out) appendFileSync(out, `state=${state}\n`);
  if (state !== "pinned") process.exit(state === "superseded" ? 0 : 1);
}
