#!/usr/bin/env node
/**
 * A production measurement that lost its pages is not a reference.
 *
 * The preview contrast gate compares the branch against production as measured in the same run.
 * On 2026-12-13 the production sweep answered "16 of 16 pages could not be read" in under two
 * seconds, because the canonical host challenges a scripted client unless the request carries
 * the zone's skip header, and the workflow reported that as a warning and carried on. The gate
 * then printed "no page is worse than production" and posted a green check for a comparison
 * that had compared nothing.
 *
 * The sweep already decides when the silence is too large to serve as a reference
 * (sweepVerdict.fail). This turns that verdict into a failed step instead of a warning, and
 * names the pages so the next person does not have to open the artifact to find out which.
 *
 * A tolerated flake is not a failure: one lost page out of sixteen leaves a measurement that
 * still stands, and the sweep says so. The page is printed either way.
 *
 * Usage: node scripts/assert-production-measured.mjs /tmp/contrast-prod.json
 */
import { readFileSync } from "node:fs";

export const productionMeasurement = (report) => {
  const pages = Array.isArray(report?.pages) ? report.pages : [];
  const unread = Array.isArray(report?.unmeasured) ? report.unmeasured : [];
  const verdict = report?.verdict ?? {};
  const reasons = Array.isArray(verdict.reasons) ? verdict.reasons : [];
  const asked = pages.length;
  return {
    // Usable means: the sweep did not call the silence fatal, and there was something to read.
    // A report with no pages at all is not a measurement of production, whatever it says.
    usable: verdict.fail !== true && asked > 0,
    asked,
    measured: asked - unread.length,
    unread,
    reasons,
  };
};

if (process.argv[1]?.endsWith("assert-production-measured.mjs")) {
  const path = process.argv[2] ?? process.env.SWEEP_PROD_JSON ?? "/tmp/contrast-prod.json";
  let report;
  try {
    report = JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    console.error(`[production-measured] could not read ${path}: ${error.message}`);
    process.exit(1);
  }
  const result = productionMeasurement(report);
  for (const item of result.unread) {
    const status = item.status ? ` (HTTP ${item.status})` : "";
    console.error(`[production-measured] unread: ${item.path}${status}: ${item.error ?? "no reason recorded"}`);
  }
  if (!result.usable) {
    // A reference that could not be measured is not a reference that got worse. The two are
    // reported with different words and different exit codes so a reader of this log can tell
    // them apart without opening the artifact, and so the workflow can label the step.
    const kind = report?.verdict?.kind ?? null;
    const label = kind === "unmeasured" ? "UNMEASURED" : "FAILED";
    console.error(`[production-measured] ${label}: production lost too many pages to serve as a reference, so the comparison would be against nothing.`);
    for (const reason of result.reasons) console.error(`[production-measured]   ${reason}`);
    console.error("[production-measured] a 403 or 429 here usually means the host refused the sweep (the zone's skip header is SWEEP_HEADERS=x-zikr-ci-smoke:$ZIKR_CI_SMOKE_TOKEN); that is a measurement failure, not a contrast regression.");
    process.exit(kind === "unmeasured" ? 2 : 1);
  }
  const tolerated = result.unread.length > 0 ? `, ${result.unread.length} lost to a flake and named above` : "";
  console.log(`[production-measured] ok: ${result.measured} of ${result.asked} production page(s) readable${tolerated}`);
}
