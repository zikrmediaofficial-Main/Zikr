/**
 * The published-master ratchet.
 *
 * Reads every published film in the catalog and asks one question: does its row record where its
 * master lives? The answer is compared with scripts/checks/published-master-baseline.json, which
 * names the debt that existed when the check was written (53 of 116 rows on 2026-12-21, all created
 * before a master was recorded at publish time).
 *
 * The rule, in both directions:
 *   - a published row with no master that is NOT in the baseline is new debt, and fails;
 *   - the number of rows with no master may never exceed the baseline, so a row that loses its
 *     master cannot hide as "still in the list";
 *   - a baseline row that now has a master is reported as repaid, so the baseline can be tightened.
 *
 * Read-only: it prints and exits, and writes nothing to the database.
 */
import { readFileSync } from "node:fs";

import {
  assessPublishedMasterDebt,
  describeMasterDebt,
  type CatalogRow,
  type MasterBaseline,
} from "../../src/features/videos/services/published-master-debt";
import { supabaseServerAdminRequest } from "../../src/lib/supabase/admin-rest";

const PAGE = 500;

async function publishedRows(): Promise<CatalogRow[]> {
  const rows: CatalogRow[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const page = await supabaseServerAdminRequest<CatalogRow[]>(
      `/rest/v1/videos?published=eq.true&select=slug,published,metadata&order=slug.asc&limit=${PAGE}&offset=${offset}`,
    );
    const batch = Array.isArray(page) ? page : [];
    rows.push(...batch);
    if (batch.length < PAGE) return rows;
  }
}

async function main() {
  const baseline = JSON.parse(
    readFileSync("scripts/checks/published-master-baseline.json", "utf8"),
  ) as MasterBaseline;
  const rows = await publishedRows();
  const assessment = assessPublishedMasterDebt(rows, baseline);
  const line = describeMasterDebt(assessment, baseline);

  if (assessment.ok) {
    console.log(`[published-master] ${line}`);
  } else {
    console.error(`::error::[published-master] ${line}`);
  }
  console.log(
    `[published-master] checked ${rows.length} published row(s); ` +
      `missing ${assessment.missing.length}, recorded debt ${baseline.slugs.length}, ` +
      `new ${assessment.newDebt.length}, repaid ${assessment.repaid.length}.`,
  );
  if (!assessment.ok) process.exitCode = 1;
}

main().catch((error) => {
  // A check that cannot read the catalog has not passed. Say so and fail, rather than printing a
  // clean line from an empty list.
  console.error(
    `::error::[published-master] could not read the catalog: ${error instanceof Error ? error.message : String(error)}`,
  );
  process.exitCode = 1;
});
