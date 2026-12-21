/**
 * A blocked verdict carries the version of the gate that wrote it.
 *
 * The publication gate refuses a row and records its sentence on the row. Until now that sentence
 * was treated as a fact about the row for as long as the row lived, and the only thing that
 * re-judged it was the file changing: the video factory clears the verdict when it re-queues a row
 * with a new film. On 2026-12-21 the gate changed - one film on two approved hosts became one
 * master - and the verdicts it had already written did not, so three finished films sat queued with
 * a verdict from a gate that no longer existed. Nothing reported it, because the flag stops the
 * claim, and nothing tries what the flag stops.
 *
 * So a verdict now records which gate produced it. A row whose recorded version is not the current
 * one is re-judged rather than skipped: the gate runs, and whatever it says today replaces what it
 * said then. A decision that changes should not leave its old conclusion standing.
 *
 * BUMP THIS whenever the gate's rules change - a new check, a changed threshold, a widened host list.
 * A bump releases every row the old gate blocked to one fresh judgement, which is the point.
 */
export const VIDEO_CATALOG_PUBLICATION_GATE_VERSION = "2026-12-21-identity";

/**
 * True when a row carries a blocked verdict that this gate version did not write.
 *
 * A row with no recorded version is stale: every verdict written before this field existed came
 * from a gate whose rules are no longer the ones running, so the honest treatment is to re-judge it
 * once rather than to trust it forever.
 */
export function videoCatalogVerdictIsStale(metadata: unknown): boolean {
  const record = metadata && typeof metadata === "object" ? metadata as Record<string, unknown> : null;
  if (record?.videoCatalogApprovalBlocked !== true) return false;
  const recorded = typeof record.videoCatalogApprovalGateVersion === "string"
    ? record.videoCatalogApprovalGateVersion.trim()
    : "";
  return recorded !== VIDEO_CATALOG_PUBLICATION_GATE_VERSION;
}
