/**
 * Which branches on the remote are lanes, and which are stores.
 *
 * The census that produced this file was run by hand on 2026-12-20 and found 62 branches, 50 open
 * pull requests and 10 branches carrying no PR at all. Ten branches of finished work that nobody
 * had offered as a pull request is not a tidiness problem, it is work that was written and then
 * lost track of - `fix/search-timeout-20s` and `fix/pack-prune-declaration` were both real fixes to
 * live defects sitting on a branch with no reader.
 *
 * The count itself is easy. The part that needed thinking is that not every branch without a PR is
 * a mistake, and the two exceptions are different from each other:
 *
 *   plan/2027-01-07  the plan branch. Not a lane, not work in flight, and not ours to delete.
 *   ops/heartbeat    a STORE. `scripts/heartbeat.mjs` writes and reads it through the contents API
 *                    on purpose: a heartbeat commit on main would trigger the workflows it watches,
 *                    and a heartbeat that lives only in a run's own log cannot be read by anything
 *                    that has stopped running. It was deleted once during the 2026-12-20 cleanup
 *                    because 61 machine-written commits looked like accumulated state; it was not.
 *                    `staleness()` treats a missing record as stale, so deleting it makes a healthy
 *                    workflow look stopped. Stores stay, and they are named here rather than
 *                    quietly skipped by a pattern match.
 *
 * So the census reports "0 open branches without a PR, plus 2 by design", and anything that appears
 * outside that list is a branch somebody has to give a verdict on within a day. The list is
 * explicit rather than a regex on purpose: an exception you cannot read in the output is how a
 * census starts lying.
 */

/** Branches that are allowed to exist without a pull request, each with the reason it is allowed. */
export const BY_DESIGN = [
  {
    branch: "plan/2027-01-07",
    reason: "the plan branch: not a lane, and not ours to delete",
  },
  {
    branch: "ops/heartbeat",
    reason:
      "the watchdog's store: written and read through the contents API so a stopped workflow can be caught, and a heartbeat on main would trigger the workflows it watches",
  },
];

/**
 * @param {{branches: string[], openPrHeads: string[]}} input
 * @returns {{openWithoutPr: string[], byDesign: {branch: string, reason: string}[], unlisted: string[], counts: {branches: number, openPrs: number, openWithoutPr: number}}}
 */
export function census({ branches, openPrHeads }) {
  const heads = new Set(openPrHeads);
  const ignored = new Set(["main", "integration"]);
  const byDesignSet = new Set(BY_DESIGN.map((entry) => entry.branch));

  const openWithoutPr = [...new Set(branches)]
    .filter((branch) => !ignored.has(branch) && !heads.has(branch))
    .sort();

  return {
    openWithoutPr,
    byDesign: BY_DESIGN.filter((entry) => openWithoutPr.includes(entry.branch)),
    unlisted: openWithoutPr.filter((branch) => !byDesignSet.has(branch)),
    counts: {
      branches: new Set(branches).size,
      openPrs: heads.size,
      openWithoutPr: openWithoutPr.length,
    },
  };
}

/** The report as lines a person reads in a run summary, not as a JSON blob. */
export function report(result) {
  const lines = [
    `branches: ${result.counts.branches}`,
    `open pull requests: ${result.counts.openPrs}`,
    `open branches without a PR: ${result.unlisted.length}, plus ${result.byDesign.length} by design`,
  ];
  for (const entry of result.byDesign) lines.push(`  by design: ${entry.branch} - ${entry.reason}`);
  for (const branch of result.unlisted) {
    lines.push(`  NEEDS A VERDICT WITHIN A DAY: ${branch} - open a PR, delete it, or add it to BY_DESIGN with a reason`);
  }
  return lines;
}
