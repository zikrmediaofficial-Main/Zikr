#!/usr/bin/env node
/**
 * What the deploy should do with this run's contrast verdict.
 *
 * Prints one JSON object: {"action":"skip"|"fail"|"pass","reason":"..."}. The workflow reads it and
 * decides whether to fail the step, because failing the step is what fires the rollback.
 *
 * Why this exists: on 2026-12-22 the deploy of 9fad6c9d rolled both Workers back at 18:41 because
 * the public contrast sweep judged 6 of 8 pages and failed on the two it could not read, while the
 * Supabase project answered 402 to every request and the pages were rendering their unavailable
 * state. The gate was right that the sweep failed; the deploy was punished for an outage it did not
 * cause. See scripts/lib/restriction-cause.mjs for the rule and its limits.
 */
import { readFileSync } from "node:fs";

import { decideContrastOutcome, probeRestriction } from "../lib/restriction-cause.mjs";

const path = process.argv[2] ?? "/tmp/deployed-contrast.json";

let report = null;
try {
  report = JSON.parse(readFileSync(path, "utf8"));
} catch {
  // No artifact is not a skip: a net that wrote nothing measured nothing.
  report = null;
}

const failures = Array.isArray(report?.pages)
  ? report.pages.reduce((sum, page) => sum + (Number(page?.below) || 0), 0)
  : 0;

const restriction = await probeRestriction({
  url: process.env.SWEEP_SUPABASE_URL ?? process.env.SMOKE_SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL,
  key: process.env.SWEEP_SUPABASE_ANON_KEY ?? process.env.SMOKE_SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
});

const decision = decideContrastOutcome({ report, failures, restriction });
if (!report) {
  process.stdout.write(
    JSON.stringify({ action: "fail", reason: `no contrast artifact at ${path}, so this run measured nothing: ${decision.reason}` }) + "\n",
  );
} else {
  process.stdout.write(JSON.stringify(decision) + "\n");
}
