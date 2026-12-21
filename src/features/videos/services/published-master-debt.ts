/**
 * The master debt of the published catalog, and the ratchet that may only shrink it.
 *
 * On 2026-12-21, 116 published films were checked by requesting their masters: 42 answered, 21
 * returned 404 (every one a Cloudinary copy from 13-18 December, all recoverable from the
 * media-archive release), and 53 published rows carried no master URL at all. Those 53 are not a
 * failure of any one run - they are a backlog that accumulated before a master was recorded at
 * publish time - and a check that simply fails on all 53 would be switched off within a week.
 *
 * So this is a ratchet, the same shape as the source-text baseline: the 53 are recorded, dated, in
 * published-master-baseline.json; a published row missing a master that is NOT in that list is new
 * debt and fails; the recorded debt may only shrink, and a row that comes back with a master is
 * reported as repaid so the baseline can be tightened.
 *
 * Nothing here reads the database or the network. It takes rows and a baseline and decides, so the
 * rule can be tested without either.
 */

/** The fields a catalog row may carry its master in, in the order the film page itself reads them. */
const MASTER_KEYS = ["generatedVideoUrl", "videoUrl", "video_url", "sourceVideoUrl"] as const;

export type CatalogRow = {
  slug: string;
  published: boolean;
  metadata: Record<string, unknown> | null | undefined;
};

/** The master a published row points at, or null when it points at nothing. */
export function masterUrlOf(metadata: CatalogRow["metadata"]): string | null {
  if (!metadata || typeof metadata !== "object") return null;
  for (const key of MASTER_KEYS) {
    const value = metadata[key];
    if (typeof value === "string" && value.trim().length > 0) return value.trim();
  }
  return null;
}

export type MasterBaseline = {
  /** When the debt was measured, so a reader knows how old the list is. */
  capturedAt: string;
  /** Why these rows are exempt, in a sentence. */
  note: string;
  /** The published slugs that carried no master when the debt was measured. */
  slugs: string[];
};

export type MasterDebtAssessment = {
  /** Published rows with no master right now. */
  missing: string[];
  /** Published rows with no master that the baseline does not excuse: new debt. */
  newDebt: string[];
  /** Baseline rows that now carry a master: the ratchet turning. */
  repaid: string[];
  /** Baseline rows still without a master. */
  outstanding: string[];
  /** Whether the catalog passes: no new debt, and the debt did not grow. */
  ok: boolean;
};

/**
 * Assess the published catalog against the baseline.
 *
 * The rule has two halves on purpose. `newDebt` catches a row that was published without a master
 * being recorded - the forward defect. `missing.length > baseline` catches the other direction: a
 * row that HAD a master and lost the field entirely, which would otherwise slip through as a row
 * that is merely "still in the baseline".
 */
export function assessPublishedMasterDebt(
  rows: CatalogRow[],
  baseline: MasterBaseline,
): MasterDebtAssessment {
  const excused = new Set(baseline.slugs);
  const published = rows.filter((row) => row.published === true);
  const missing = published.filter((row) => masterUrlOf(row.metadata) === null).map((row) => row.slug);
  const missingSet = new Set(missing);
  const newDebt = missing.filter((slug) => !excused.has(slug)).sort();
  const repaid = baseline.slugs.filter((slug) => !missingSet.has(slug)).sort();
  const outstanding = baseline.slugs.filter((slug) => missingSet.has(slug)).sort();
  return {
    missing: missing.sort(),
    newDebt,
    repaid,
    outstanding,
    ok: newDebt.length === 0 && missing.length <= baseline.slugs.length,
  };
}

/** The line a run prints. One sentence, and it names what to do about a failure. */
export function describeMasterDebt(assessment: MasterDebtAssessment, baseline: MasterBaseline): string {
  const head =
    `published masters: ${assessment.missing.length} row(s) with no master recorded, ` +
    `${assessment.outstanding.length} of them the recorded debt of ${baseline.slugs.length} ` +
    `(measured ${baseline.capturedAt})`;
  if (assessment.ok) {
    const repaid = assessment.repaid.length > 0 ? `; ${assessment.repaid.length} repaid (${assessment.repaid.slice(0, 5).join(", ")}${assessment.repaid.length > 5 ? ", …" : ""})` : "";
    return `${head}${repaid}. The ratchet holds.`;
  }
  if (assessment.newDebt.length > 0) {
    return (
      `${head}. NEW DEBT: ${assessment.newDebt.length} published row(s) carry no master and are not in the baseline: ` +
      `${assessment.newDebt.slice(0, 10).join(", ")}${assessment.newDebt.length > 10 ? ", …" : ""}. ` +
      "A film published without its master recorded cannot be re-cut, re-rendered or made into a Short from its own file."
    );
  }
  return `${head}. The debt grew past the baseline; a row that had a master lost it.`;
}
